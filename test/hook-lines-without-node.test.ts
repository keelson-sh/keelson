import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { loadAgentTable } from "../src/formats/agent-table.ts";
import {
  hookHandler,
  mappedHookEvents,
  SHELL_KEYS,
  type HookEventName,
  type HookRow,
} from "../src/formats/hook-lines.ts";

// Each hook line keelson writes, run through a real shell on a machine
// without Node: no `node` on PATH. The agent must not block: the line
// fails with the shell's own `node: not found`, which the row records as a
// failure that allows, or keeps open with its `failOpen` fields or its
// `failOpenSuffix` (ADR 0057).

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-no-node-"));
  temps.push(dir);
  return dir;
}

const windows = process.platform === "win32";

/**
 * Folders whose `bash` is not a shell to run a line in: on Windows, the
 * launchers of WSL in the system folder and in WindowsApps.
 */
function launcherFolder(dir: string): boolean {
  const folder = resolve(dir).toLowerCase();
  const system = resolve(process.env.SystemRoot ?? "C:\\Windows", "System32");
  return folder === system.toLowerCase() || folder.endsWith("\\windowsapps");
}

/** The absolute path of `name` on this machine's PATH, if it is there. */
function findOnPath(name: string): string | undefined {
  const extensions = windows
    ? (process.env.PATHEXT ?? ".EXE").split(";")
    : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (dir === "" || (windows && launcherFolder(dir))) continue;
    for (const extension of extensions) {
      const path = join(dir, `${name}${extension}`);
      if (existsSync(path)) return path;
    }
  }
  return undefined;
}

/** A shell that runs a hook line, and how it is given one. */
interface Shell {
  readonly name: string;
  readonly path: string | undefined;
  readonly args: (line: string) => string[];
}

const posix = (name: string): Shell => ({
  name,
  path: findOnPath(name),
  args: (line) => ["-c", line],
});
const powershell = (name: string): Shell => ({
  name,
  path: findOnPath(name),
  args: (line) => ["-NoProfile", "-NonInteractive", "-Command", line],
});

const SH = posix("sh");
const BASH = posix("bash");
const PWSH = powershell("pwsh");
const WINDOWS_POWERSHELL = powershell("powershell");

/** The shells a line under each `event-list-per-shell` key is run in. */
const SHELLS_BY_KEY: Record<(typeof SHELL_KEYS)[number], readonly Shell[]> = {
  bash: [BASH],
  powershell: [PWSH, WINDOWS_POWERSHELL],
};

/** One line keelson writes, with the shells it may run in. */
interface Line {
  readonly line: string;
  readonly shells: readonly Shell[];
  /** The `event-list-per-shell` key it is written under, if any. */
  readonly key?: (typeof SHELL_KEYS)[number];
}

/**
 * The lines in the handler keelson writes for `agent` on `event`: one
 * per shell key in the per-shell layout, else the handler's one command,
 * which the agent may run in any of the shells.
 */
function linesOf(
  agent: string,
  event: HookEventName,
  hooks: HookRow,
): readonly Line[] {
  const handler = hookHandler(agent, event, hooks);
  if (hooks.config === "event-list-per-shell") {
    return SHELL_KEYS.map((key) => ({
      line: String(handler[key]),
      shells: SHELLS_BY_KEY[key],
      key,
    }));
  }
  const command =
    hooks.config === "matcher-groups"
      ? (handler.hooks as Record<string, unknown>[])[0]?.command
      : handler.command;
  return [
    {
      line: String(command),
      shells: [SH, BASH, PWSH, WINDOWS_POWERSHELL],
    },
  ];
}

/** The command handler keelson writes, where the `failOpen` fields go. */
function commandHandler(
  agent: string,
  event: HookEventName,
  hooks: HookRow,
): Record<string, unknown> {
  const handler = hookHandler(agent, event, hooks);
  return hooks.config === "matcher-groups"
    ? ((handler.hooks as Record<string, unknown>[])[0] ?? {})
    : handler;
}

/** The environment of this process with PATH set to `path` alone. */
function withPath(path: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.toUpperCase() !== "PATH") env[key] = value;
  }
  env.PATH = path;
  return env;
}

const rows = loadAgentTable().agents.filter(
  (row) => mappedHookEvents(row.hooks).length > 0,
);

describe("hook lines without Node on PATH (ADR 0057)", () => {
  it("cover every agent row that maps an event, and a shell to run them in", () => {
    assert.ok(rows.length > 0);
    if (!windows) assert.ok(SH.path !== undefined, "no sh on PATH");
  });

  const noNode = tempDir();
  const project = tempDir();
  for (const row of rows) {
    const hooks = row.hooks as HookRow;
    for (const event of mappedHookEvents(hooks)) {
      const mapping = hooks.events[event];
      for (const { line, shells, key } of linesOf(row.id, event, hooks)) {
        for (const shell of shells) {
          const missing =
            shell.path === undefined
              ? `${shell.name} is not on PATH on this machine`
              : undefined;
          const name = `${row.id}'s ${event} line${key === undefined ? "" : ` for ${key}`} under ${shell.name}${missing === undefined ? "" : ` (skipped: ${missing})`}`;
          it(name, { skip: missing ?? false }, () => {
            const result = spawnSync(shell.path as string, shell.args(line), {
              cwd: project,
              encoding: "utf8",
              env: { ...withPath(noNode), CLAUDE_PROJECT_DIR: project },
              timeout: 60_000,
            });
            assert.equal(result.error, undefined);
            // Nothing an agent could read as a reply, such as non-JSON
            // that Cursor's Agents window takes for a block.
            assert.equal(result.stdout, "");
            // The one line is the shell's own: node is not found.
            assert.match(result.stderr, /node/);
            const suffix =
              key === undefined ? undefined : hooks.failOpenSuffix?.[key];
            if (suffix !== undefined) {
              assert.equal(result.status, 0, result.stderr);
              return;
            }
            // A failed line: not a success, and not exit code 2, which
            // Claude Code and Cursor read as a block.
            assert.notEqual(result.status, 0);
            assert.notEqual(result.status, 2);
            if (mapping?.failure === "blocks") {
              assert.ok(
                mapping.failOpen !== undefined,
                `${row.id} blocks on a failed ${event} hook, and keelson keeps it open neither by a suffix nor by failOpen`,
              );
              const handler = commandHandler(row.id, event, hooks);
              for (const [field, value] of Object.entries(mapping.failOpen))
                assert.deepEqual(handler[field], value, field);
            } else {
              assert.equal(mapping?.failure, "allows");
            }
          });
        }
      }
    }
  }
});
