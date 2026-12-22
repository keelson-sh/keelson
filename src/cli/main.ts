// keelson's command-line entry point: checks Node, parses the global options
// and dispatches to a command of the command table.

import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { CommandError, type Command, type CommandIo } from "./command.ts";
import { COMMANDS } from "./commands.ts";
import { NPX_NOTE, watchForCommands } from "./npx-note.ts";
import { CLI_VERSION } from "./version.ts";

const MIN_NODE_MAJOR = 24;

const GLOBAL_OPTIONS: readonly (readonly [string, string])[] = [
  ["yes", "Accept the plan without asking."],
  ["json", "Print the command's report as data."],
];

function columns(rows: readonly (readonly [string, string])[]): string[] {
  const width = Math.max(15, ...rows.map(([label]) => label.length)) + 3;
  return rows.map(([label, text]) => `  ${label.padEnd(width)}${text}`);
}

/** The usage text, listing exactly the commands in the table. */
export function usage(commands: readonly Command[]): string {
  const lines = [
    "Usage: keelson <command> [options]",
    "",
    "Commands:",
    ...columns(
      commands.map((command) => [
        `${command.name} ${command.args}`.trim(),
        command.summary,
      ]),
    ),
  ];
  for (const command of commands) {
    const options: [string, string][] = [
      ...Object.entries(command.options ?? {}).map(
        ([name, text]): [string, string] => [`--${name}`, text],
      ),
      ...Object.entries(command.valueOptions ?? {}).map(
        ([name, { value, description }]): [string, string] => [
          `--${name} ${value}`,
          description,
        ],
      ),
    ];
    if (options.length === 0) continue;
    lines.push("", `Options for ${command.name}:`, ...columns(options));
  }
  lines.push(
    "",
    "Global options:",
    ...columns([
      ...GLOBAL_OPTIONS.map(([name, text]): [string, string] => [
        `--${name}`,
        text,
      ]),
      ["--version", "Print keelson's version."],
    ]),
  );
  return `${lines.join("\n")}\n`;
}

function optionConfig(command: Command | undefined): ParseArgsOptionsConfig {
  const config: ParseArgsOptionsConfig = {
    help: { type: "boolean", short: "h", default: false },
    version: { type: "boolean", default: false },
  };
  for (const [name] of GLOBAL_OPTIONS) {
    config[name] = { type: "boolean", default: false };
  }
  for (const name of Object.keys(command?.options ?? {})) {
    config[name] = { type: "boolean", default: false };
  }
  for (const name of Object.keys(command?.valueOptions ?? {})) {
    config[name] = { type: "string" };
  }
  return config;
}

/**
 * The command whose name's words begin the positional arguments, such as
 * `validate`, or `source add` for a command with subcommands; the one with
 * the most words when several do, so `agents add` wins over `agents`.
 */
function findCommand(
  commands: readonly Command[],
  words: readonly string[],
): Command | undefined {
  const nameWords = (entry: Command): string[] => entry.name.split(" ");
  return commands
    .filter((entry) => nameWords(entry).every((word, i) => words[i] === word))
    .sort((a, b) => nameWords(b).length - nameWords(a).length)[0];
}

/** Runs keelson with the given arguments and returns the exit code. */
export async function main(
  argv: readonly string[],
  io: CommandIo,
  nodeVersion = process.versions.node,
  commands: readonly Command[] = COMMANDS,
): Promise<number> {
  const major = Number(nodeVersion.split(".")[0]);
  if (major < MIN_NODE_MAJOR) {
    io.err(
      `keelson needs Node ${MIN_NODE_MAJOR} or later; this is Node ${nodeVersion}.\n`,
    );
    return 2;
  }
  const text = usage(commands);
  // The command name decides which options are allowed, so find it first.
  const words = parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: false,
  }).positionals;
  const command = findCommand(commands, words);
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: optionConfig(command),
    });
  } catch (error) {
    io.err(`keelson: ${(error as Error).message}\n\n${text}`);
    return 2;
  }
  const { help, version, yes, json, ...own } = parsed.values;
  if (help === true) {
    io.out(text);
    return 0;
  }
  if (version === true) {
    io.out(`${CLI_VERSION}\n`);
    return 0;
  }
  const [first] = words;
  if (first === undefined) {
    io.err(text);
    return 2;
  }
  if (command === undefined) {
    const group = commands.some((entry) => entry.name.startsWith(`${first} `));
    const typed = group ? words.slice(0, 2).join(" ") : first;
    io.err(`keelson: unknown command "${typed}".\n\n${text}`);
    return 2;
  }
  const options: Record<string, boolean> = {};
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(own)) {
    if (typeof value === "string") values[key] = value;
    else options[key] = value === true;
  }
  // A run through npx without an install ends with a note when its output
  // named a keelson command, which that person cannot run as it is printed
  // (ADR 0104). With --json the output is data, and nothing is added.
  const watched =
    io.fromNpxCache === true && json !== true
      ? watchForCommands(io, commands)
      : undefined;
  const commandIo = watched?.io ?? io;
  let code: number;
  try {
    code = await command.run(
      {
        args: parsed.positionals.slice(command.name.split(" ").length),
        options,
        values,
        globals: { yes: yes === true, json: json === true },
        usage: text,
      },
      commandIo,
    );
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    const lines = [`keelson ${command.name}: ${error.message}`];
    lines.push(...error.details, error.fix);
    commandIo.err(`${lines.join("\n")}\n`);
    code = 1;
  }
  if (watched?.named() === true) io.err(NPX_NOTE);
  return code;
}
