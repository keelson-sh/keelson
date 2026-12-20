// The agents commands: `keelson agents`, `agents known`, `agents add <id>`
// and `agents remove <id>` (docs/spec/cli.md#agents). The list shows the
// project's agents with each row's state and the agent report; a change to
// the list writes the keelson file and runs sync in the same plan, all or
// nothing.

import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import { KNOWN_AGENTS_COMMAND, unknownAgent } from "../runner/agent-ids.ts";
import { formatReport, reportData } from "./agent-report.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { currentReport, generatedFiles, SHIPPED_TABLE } from "./generated.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting, loadKeelsonFiles } from "./repository.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** Each agent table row's name, by id (ADR 0084). */
const AGENT_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  SHIPPED_TABLE.agents.flatMap(({ id, name }) =>
    name === undefined ? [] : [[id, name]],
  ),
);

/**
 * Prints the agents of the keelson file with each row's state and name
 * and the agent report for the repository as it is, or says that it lists
 * none. With `--json`, prints the report as data, each agent with its
 * name. Writes nothing.
 */
function listAgents(json: boolean, io: CommandIo): number {
  const { config, lockfile } = loadKeelsonFiles(io.cwd);
  const report = currentReport(io.cwd, config, lockfile);
  if (json) {
    const agents = report.agents.map(({ id, state, ...cells }) => ({
      id,
      state,
      name: AGENT_NAMES[id],
      ...cells,
    }));
    io.out(
      `${JSON.stringify({ ...reportData(report), agents, notes: report.notes }, null, 2)}\n`,
    );
    return 0;
  }
  if (report.agents.length === 0) {
    io.out(
      "This repository lists no agents. Run keelson agents add <id> to add one.\n",
    );
    return 0;
  }
  const lines = [
    ...formatReport(report, { state: true, names: AGENT_NAMES }),
    ...report.notes.map((note) => `Note: ${note}`),
  ];
  io.out(`${lines.join("\n")}\n`);
  return 0;
}

/**
 * Adds the agent `id` to the keelson file's `agents`, or removes it, and
 * writes keelson's generated files for the new list, as sync does, in one
 * plan applied through runPlan. Refuses a repository without a keelson
 * file, and an id the agent table does not have, unless it is listed and
 * is being removed; adding a listed agent or removing an unlisted one is
 * nothing to change.
 */
async function changeAgents(
  id: string,
  adding: boolean,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const table = SHIPPED_TABLE;
  const { config, lockfile } = loadForWriting(io.cwd);
  if (config === undefined) {
    throw new CommandError(
      "This repository has no keelson file, which holds the project's agents.",
      "Create the keelson file with keelson source add, then run the command again.",
    );
  }
  const listed = config.agents.includes(id);
  const known = table.agents.some((row) => row.id === id);
  if (!known && !(listed && !adding)) {
    throw new CommandError(
      unknownAgent(
        id,
        table.agents.map((row) => row.id),
      ),
      `Give a known agent id; ${KNOWN_AGENTS_COMMAND} lists them all.`,
    );
  }
  if (adding === listed) {
    const note = adding
      ? `${id} is already one of the project's agents.`
      : `${id} is not one of the project's agents.`;
    return (
      await runPlan({ changes: [], notes: [note], warnings: [] }, globals, io)
    ).exitCode;
  }
  const next: KeelsonConfig = {
    ...config,
    agents: adding
      ? [...config.agents, id]
      : config.agents.filter((agent) => agent !== id),
  };
  const configChange = writeChange(
    io.cwd,
    CONFIG_PATH,
    renderConfig(next),
  ) as FileChange;
  const generated = generatedFiles({
    root: io.cwd,
    lockfile,
    config: next,
    packs: lockfile?.packs ?? {},
    changes: [configChange],
  });
  const plan: Plan = {
    changes: [configChange, ...generated.changes],
    report: formatReport(generated.report),
    notes: [...generated.notes, ...generated.report.notes],
    warnings: generated.warnings,
    data: reportData(generated.report),
  };
  return (await runPlan(plan, globals, io)).exitCode;
}

/**
 * Prints every row of the shipped agent table, in table order, with its
 * id, state and name; with `--json`, as `agents`, one entry per row. Reads
 * and writes no file, so it needs no keelson file and works offline.
 */
function knownAgents(json: boolean, io: CommandIo): number {
  const rows = SHIPPED_TABLE.agents.map(({ id, state, name }) => ({
    id,
    state,
    name,
  }));
  if (json) {
    io.out(`${JSON.stringify({ agents: rows }, null, 2)}\n`);
    return 0;
  }
  const idWidth = Math.max(...rows.map((row) => row.id.length)) + 3;
  const stateWidth = Math.max(...rows.map((row) => row.state.length)) + 3;
  const line = (id: string, state: string, name: string): string =>
    `${id.padEnd(idWidth)}${state.padEnd(stateWidth)}${name}`.trimEnd();
  const lines = [
    line("", "state", "name"),
    ...rows.map((row) => line(row.id, row.state, row.name ?? "")),
  ];
  io.out(`${lines.join("\n")}\n`);
  return 0;
}

/** `keelson agents add <id>` or `keelson agents remove <id>`. */
function changeCommand(adding: boolean): Command {
  const name = adding ? "agents add" : "agents remove";
  return {
    name,
    args: "<id>",
    summary: adding
      ? "Add an agent the project uses, and write its adapter files."
      : "Remove an agent the project uses, and the adapter files only it needed.",
    run({ args, globals, usage }, io) {
      const [id] = args;
      if (args.length !== 1 || id === undefined) {
        io.err(`keelson ${name}: give one agent id.\n\n${usage}`);
        return 2;
      }
      return changeAgents(id, adding, globals, io);
    },
  };
}

export const agentsCommand: Command = {
  name: "agents",
  args: "",
  summary:
    "List the project's agents, each row's state and what each agent gets.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(
        `keelson agents: takes no arguments, or known, or add or remove and one agent id.\n\n${usage}`,
      );
      return 2;
    }
    return listAgents(globals.json, io);
  },
};

export const agentsKnownCommand: Command = {
  name: "agents known",
  args: "",
  summary: "List every agent id keelson knows, with its row's state and name.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson agents known: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return knownAgents(globals.json, io);
  },
};

export const agentsAddCommand: Command = changeCommand(true);
export const agentsRemoveCommand: Command = changeCommand(false);
