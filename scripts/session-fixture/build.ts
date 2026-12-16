// Builds the session fixture repository for the real-session checklist
// (docs/spec/adapters.md, "Real-session checklist"): a git repository in a
// given folder with the sample pack of the adapter fixtures
// (test/fixtures/adapters/source/) as a local-folder source, the keelson
// file listing every agent of the checklist, the pack added with a yes to
// its MCP entry, `keelson sync`, the MCP server the pack's entry starts,
// files to work on, and the checklist as README.md.

import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import { SHIPPED_TABLE } from "../../src/cli/generated.ts";
import { main } from "../../src/cli/main.ts";
import { checklist, CHECKLIST_ROWS } from "./checklist.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE = join(ROOT, "test/fixtures/adapters/source");
const ECHO_SERVER = fileURLToPath(new URL("keelson-echo.mjs", import.meta.url));

/** The file that marks a folder as made by this script. */
export const MARKER = ".keelson-session-fixture";
/** Where the pack's source sits in the fixture, and its source name. */
export const SOURCE_FOLDER = "session-source";
const SOURCE_NAME = "session";
const PACK = `${SOURCE_NAME}/sample-pack`;

/** Project files to work on, inside and outside `src/`. */
const PROJECT_FILES: Readonly<Record<string, string>> = {
  [MARKER]:
    "Made by keelson's npm run session-fixture. Running it again on this folder deletes the folder and builds it anew.\n",
  "src/greeting.js":
    "export function greeting(name) {\n  return `Hello, ${name}.`;\n}\n",
  "notes/ideas.md": "# Ideas\n\n- Add a farewell message.\n",
};

/**
 * Empties `folder` for a new build: creates it when it is absent, and
 * deletes and recreates it when it holds {@link MARKER}. Throws when it
 * holds anything else, so a folder this script did not make is never
 * touched.
 */
function prepare(folder: string): void {
  if (existsSync(folder)) {
    const entries = readdirSync(folder);
    if (entries.length > 0 && !entries.includes(MARKER)) {
      throw new Error(
        `${folder} is not empty and was not made by this script, so it is left alone. Give an empty or new folder.`,
      );
    }
    rmSync(folder, { recursive: true, force: true });
  }
  mkdirSync(folder, { recursive: true });
}

function write(folder: string, path: string, content: string): void {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

/**
 * The environment keelson runs in: this process's variables without `CI`.
 * keelson takes no decisions when `CI` is set, but this script answers its
 * questions, as a person at a terminal would, so it builds the fixture the
 * same way on a CI machine.
 */
function keelsonEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key.toUpperCase() !== "CI") env[key] = value;
  }
  return env;
}

/**
 * Runs keelson with `args` in `folder`, answering yes to every question,
 * and returns what it printed after the command line. Throws when it
 * fails.
 */
async function keelson(
  folder: string,
  args: readonly string[],
  clock: () => Date,
): Promise<string> {
  let printed = "";
  const code = await main(args, {
    out: (text) => (printed += text),
    err: (text) => (printed += text),
    terminal: true,
    env: keelsonEnv(),
    cwd: folder,
    ask: (question) => {
      printed += `${question} yes\n`;
      return Promise.resolve(true);
    },
    clock,
  });
  if (code !== 0) {
    throw new Error(`keelson ${args.join(" ")} exited ${code}:\n${printed}`);
  }
  return printed;
}

/**
 * Builds the session fixture in `folder` (see the file's header), which
 * must be absent, empty or made by this script before. Returns a log of
 * the keelson commands run and what they printed.
 */
export async function buildSessionFixture(
  folder: string,
  clock: () => Date = () => new Date(),
): Promise<string> {
  prepare(folder);
  const init = spawnSync(
    "git",
    ["-c", "init.defaultBranch=main", "init", "-q"],
    { cwd: folder, encoding: "utf8" },
  );
  if (init.status !== 0) {
    throw new Error(`git init failed in ${folder}: ${init.stderr}`);
  }
  cpSync(SOURCE, join(folder, SOURCE_FOLDER), { recursive: true });
  cpSync(ECHO_SERVER, join(folder, "mcp/keelson-echo.mjs"));
  for (const [path, content] of Object.entries(PROJECT_FILES))
    write(folder, path, content);

  const commands: string[][] = [
    ["source", "add", SOURCE_NAME, `./${SOURCE_FOLDER}`],
    ...CHECKLIST_ROWS.map((id) => ["agents", "add", id]),
    ["add", PACK],
    ["sync"],
  ];
  let log = "";
  for (const args of commands) {
    log += `$ keelson ${args.join(" ")}\n`;
    log += await keelson(folder, args, clock);
  }
  const report = await keelson(folder, ["agents"], clock);
  const readme = checklist({
    date: clock().toISOString().slice(0, 10),
    agentTable: SHIPPED_TABLE.date,
    report,
  });
  write(
    folder,
    "README.md",
    await format(readme, { parser: "markdown", proseWrap: "always" }),
  );
  return log;
}
