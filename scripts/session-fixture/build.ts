// Builds the session fixture repository for the real-session checklist
// (docs/spec/adapters.md, "Real-session checklist"): a git repository in a
// given folder with the sample pack of the adapter fixtures
// (test/fixtures/adapters/source/) and the fixture copies of the official
// guard packs (test/fixtures/catalog/, ADR 0063) as local-folder sources,
// the keelson file listing every agent of the agent table, the packs added
// with a yes to their MCP entry and hooks, `keelson sync`, the MCP server
// the sample pack's entry starts, a project hook in Claude Code's settings
// that records who runs it and with which CLAUDE_PROJECT_DIR (item 7),
// files to work on, and the checklist for the agents tested in real
// sessions (ADR 0064) as README.md.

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
import { checklist } from "./checklist.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCE = join(ROOT, "test/fixtures/adapters/source");
const GUARDS = join(ROOT, "test/fixtures/catalog");
const ECHO_SERVER = fileURLToPath(new URL("keelson-echo.mjs", import.meta.url));
const HOOK_PROBE = fileURLToPath(new URL("hook-probe.mjs", import.meta.url));

/** The file that marks a folder as made by this script. */
export const MARKER = ".keelson-session-fixture";
/** Where the pack's source sits in the fixture, and its source name. */
export const SOURCE_FOLDER = "session-source";
const SOURCE_NAME = "session";
const PACK = `${SOURCE_NAME}/sample-pack`;
/** Where the guard packs' source sits in the fixture, and its name. */
export const GUARD_FOLDER = "guard-source";
const GUARD_SOURCE = "guards";
/** The official guard packs, from the local folder (ADR 0063). */
export const GUARD_PACKS: readonly string[] = [
  `${GUARD_SOURCE}/git-guard`,
  `${GUARD_SOURCE}/read-only-guard`,
];
/** Where the hook probe sits in the fixture. */
export const PROBE_PATH = "probe/hook-probe.mjs";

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
 * Claude Code's project settings with one project-owned `PreToolUse` hook
 * that runs the hook probe in `folder` by its absolute path, so it starts
 * from any folder and whether or not `CLAUDE_PROJECT_DIR` is set, and
 * exits 0 even when it cannot start. keelson adds its own entries beside
 * it.
 */
function probeSettings(folder: string): string {
  const probe = join(folder, PROBE_PATH);
  const settings = {
    hooks: {
      PreToolUse: [
        {
          matcher: "Bash|PowerShell",
          hooks: [
            {
              type: "command",
              command: `node ${JSON.stringify(probe)}; exit 0`,
            },
          ],
        },
      ],
    },
  };
  return `${JSON.stringify(settings, null, 2)}\n`;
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
    prompt: (question) => {
      printed += `${question}\n`;
      return Promise.resolve("");
    },
    select: (question, choices) => {
      printed += `${question}\n`;
      return Promise.resolve(choices[0]?.value ?? "");
    },
    multiselect: (question) => {
      printed += `${question}\n`;
      return Promise.resolve([]);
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
  cpSync(GUARDS, join(folder, GUARD_FOLDER), { recursive: true });
  cpSync(ECHO_SERVER, join(folder, "mcp/keelson-echo.mjs"));
  cpSync(HOOK_PROBE, join(folder, PROBE_PATH));
  for (const [path, content] of Object.entries(PROJECT_FILES))
    write(folder, path, content);
  write(folder, ".claude/settings.json", probeSettings(folder));

  const agents = SHIPPED_TABLE.agents.map((row) => row.id);
  const commands: string[][] = [
    ["source", "add", SOURCE_NAME, `./${SOURCE_FOLDER}`],
    ["source", "add", GUARD_SOURCE, `./${GUARD_FOLDER}`],
    ...agents.map((id) => ["agents", "add", id]),
    ["add", PACK],
    ...GUARD_PACKS.map((pack) => ["add", pack]),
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
    agents,
    report,
  });
  write(
    folder,
    "README.md",
    await format(readme, { parser: "markdown", proseWrap: "always" }),
  );
  return log;
}
