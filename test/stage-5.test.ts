// The done criteria of roadmap stage 5, "Hooks and checks"
// (docs/roadmap.md):
//
//   1. The git guard blocks a destructive command on Claude Code and Codex
//      (ADRs 0024, 0064).
//   2. Every fail-open case has a test.
//   3. A machine without Node, or with a Node older than the runner's
//      floor, skips cleanly.
//
// The first is shown here as far as a test can show it, for every agent
// that maps the event, not only the two tested in real sessions. A
// temporary repository whose keelson file lists every row of the agent
// table installs git-guard and read-only-guard from a local folder
// holding the fixture copies of the catalog's packs
// (test/fixtures/catalog/, ADR 0063), with a yes to the local folder's
// hooks. For every agent and
// event keelson wrote a hook line for, the exact line in that agent's
// config is run through a shell, from the repository, with the agent's
// recorded payload (test/fixtures/hooks/<agent>/) carrying the command or
// the edited file: `git reset --hard` gets the agent's block reply with
// git-guard's reason, `git status` is allowed, an edit of a pack-owned
// file gets read-only-guard's feedback in the agent's shape, and an edit
// of a project file is allowed. Only the real-session checklist, items 5
// to 7 on Claude Code and Codex, shows that the agent acts on the reply
// (docs/spec/adapters.md#keeping-adapters-current); the session fixture
// holds its steps (test/session-fixture.test.ts).
//
// Not every agent maps both events today, and the test names them rather
// than skipping them: Cursor's terminal UI and OpenCode map neither, so
// the guard does not protect their users yet; GitHub Copilot maps only
// `before-shell-command`; Kimi Code has no project hooks, only hooks in
// the user's own config, so the guard does not protect its users either.
// Their rows say what is still to be verified, and the agent report and
// the lockfile's `notInstalled` name them.
//
// The second and third are shown by the tests of each case:
// - without Node on PATH, every line keelson writes fails and the agent
//   allows: hook-lines-without-node.test.ts;
// - below the runner's floor, `hook` runs nothing and allows with one
//   warning: runner-below-floor.test.mjs (CI, on real Node 12 to 20) and
//   runner-program.test.ts;
// - a payload of another shape, an unknown agent or event, a missing or
//   invalid lockfile, a hook that throws, runs over its limit, is missing
//   or returns no decision, and anything else that goes wrong:
//   runner-hook.test.ts and runner-program.test.ts;
// - OpenCode's plugin when the runner fails or cannot start:
//   hook-plugin.test.ts;
// - a session started in a subfolder, where the relative line cannot
//   start: here.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";
import { before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { HOOK_FILE_NAME } from "../src/cli/hook-config.ts";
import type { AgentRow } from "../src/formats/agent-table.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import { root, run, tempDir, write } from "./repo-helpers.ts";
import { findOnPath } from "./shell-helpers.ts";

const CATALOG = join(root, "test/fixtures/catalog");
const PAYLOADS = join(root, "test/fixtures/hooks");
const PACKS = ["guards/git-guard", "guards/read-only-guard"];
/** A pack-owned file to edit: git-guard's installed module. */
const OWNED = ".agents/keelson/hooks/git-guard/block-destructive-git.mjs";
const PROJECT_FILE = "src/app.ts";

/** The decisions recorded in the reply fixtures, to swap for real ones. */
const RECORDED = JSON.parse(
  readFileSync(join(PAYLOADS, "decisions.json"), "utf8"),
) as {
  readonly block: { readonly reason: string };
  readonly feedback: { readonly message: string };
};

type Event = "before-shell-command" | "after-file-edit";

/** One hook line keelson wrote, found by its entry in `adapters`. */
interface Line {
  readonly agent: string;
  readonly event: Event;
  /** The line, as written. */
  readonly line: string;
  /** The shell it is run in: `sh` for a line the agent runs in its shell. */
  readonly shell: "sh" | "bash" | "powershell";
}

/** A hook module's decision. */
interface Decision {
  readonly decision: string;
  readonly reason?: string;
  readonly message?: string;
}

/** The default export of the hook module at `file`. */
async function hookModule(file: string): Promise<(input: unknown) => Decision> {
  const module = (await import(pathToFileURL(file).href)) as {
    readonly default: (input: unknown) => Decision;
  };
  return module.default;
}

/** The shell command of each shell, with its arguments for a line. */
const SHELLS: Record<
  Line["shell"],
  { readonly path: string | undefined; readonly args: readonly string[] }
> = {
  sh: { path: findOnPath("sh") ?? findOnPath("bash"), args: ["-c"] },
  bash: { path: findOnPath("bash"), args: ["-c"] },
  powershell: {
    path: findOnPath("pwsh") ?? findOnPath("powershell"),
    args: ["-NoProfile", "-NonInteractive", "-Command"],
  },
};

/** This process's environment, with this Node first on PATH. */
function withNode(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.toUpperCase() !== "PATH" && key.toUpperCase() !== "CI")
      env[key] = value;
  }
  env.PATH = [dirname(process.execPath), process.env.PATH ?? ""].join(
    delimiter,
  );
  return env;
}

/**
 * Runs `line` through its shell in `cwd`, with `payload` on standard
 * input and `CLAUDE_PROJECT_DIR` set to `repo`, as Claude Code sets it.
 */
function runLine(
  line: Line,
  repo: string,
  cwd: string,
  payload: string,
): { status: number | null; stdout: string; stderr: string } {
  const shell = SHELLS[line.shell];
  const result = spawnSync(shell.path as string, [...shell.args, line.line], {
    cwd,
    encoding: "utf8",
    input: payload,
    env: { ...withNode(), CLAUDE_PROJECT_DIR: repo },
    timeout: 60_000,
  });
  assert.equal(result.error, undefined);
  return result;
}

/**
 * `json` with the dotted `path` set to `value`, going on inside a string
 * that holds JSON, as GitHub Copilot's `toolArgs` does.
 */
function setAt(json: unknown, path: string, value: unknown): unknown {
  const [key, ...rest] = path.split(".") as [string, ...string[]];
  if (typeof json === "string")
    return JSON.stringify(setAt(JSON.parse(json) as unknown, path, value));
  const object = { ...(json as Record<string, unknown>) };
  object[key] =
    rest.length === 0 ? value : setAt(object[key] ?? {}, rest.join("."), value);
  return object;
}

/** `value` with every string equal to `from` replaced by `to`. */
function replaceText(value: unknown, from: string, to: string): unknown {
  if (value === from) return to;
  if (Array.isArray(value))
    return value.map((item) => replaceText(item, from, to));
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replaceText(item, from, to),
      ]),
    );
  return value;
}

/** The shipped agent table's row `agent`. */
function row(agent: string): AgentRow {
  const found = SHIPPED_TABLE.agents.find((entry) => entry.id === agent);
  assert.ok(found !== undefined, agent);
  return found;
}

/**
 * The agent's recorded payload for `event`, carrying `what` at the place
 * its row names (the command, the edited file or a patch text), and
 * `cwd` where the row says the payload gives the folder.
 */
function payload(
  agent: string,
  event: Event,
  what: string,
  cwd: string,
): string {
  const mapping = row(agent).hooks?.events[event];
  assert.ok(mapping !== undefined);
  let value = JSON.parse(
    readFileSync(join(PAYLOADS, agent, `${event}.json`), "utf8"),
  ) as unknown;
  if (mapping.cwd !== undefined) value = setAt(value, mapping.cwd, cwd);
  if (event === "before-shell-command")
    value = setAt(value, mapping.command as string, what);
  else if (mapping.files !== undefined)
    value = setAt(value, mapping.files, join(cwd, what));
  else
    value = setAt(
      value,
      mapping.patch as string,
      `*** Begin Patch\n*** Update File: ${what}\n@@\n-a\n+b\n*** End Patch`,
    );
  return JSON.stringify(value);
}

/** The agent's reply for a block or feedback with `text`, from its fixture. */
function expectedReply(agent: string, event: Event, text: string): unknown {
  const [file, recorded] =
    event === "before-shell-command"
      ? ["before-shell-command.reply-block.json", RECORDED.block.reason]
      : ["after-file-edit.reply-feedback.json", RECORDED.feedback.message];
  const reply = JSON.parse(
    readFileSync(join(PAYLOADS, agent, file), "utf8"),
  ) as unknown;
  return replaceText(reply, recorded, text);
}

/**
 * Every hook line keelson wrote in `repo`: in each file whose hook entries
 * the lockfile's `adapters` records, under
 * `<path>#hooks/<EventName>/<agent>/<event>`, and in each hook file of
 * keelson's own (`keelson.json`), every handler of `hooks.<EventName>`
 * whose command calls the runner's `hook`.
 */
function writtenLines(repo: string): Line[] {
  const lock = JSON.parse(readFileSync(join(repo, LOCKFILE_PATH), "utf8")) as {
    adapters: Record<string, string>;
  };
  const files = new Set<string>();
  for (const key of Object.keys(lock.adapters)) {
    const at = key.indexOf("#hooks/");
    if (at >= 0) files.add(key.slice(0, at));
    else if (basename(key) === `${HOOK_FILE_NAME}.json`) files.add(key);
  }
  const lines: Line[] = [];
  for (const path of files) {
    const config = JSON.parse(readFileSync(join(repo, path), "utf8")) as {
      hooks: Record<string, Record<string, unknown>[]>;
    };
    for (const element of Object.values(config.hooks).flat()) {
      const handlers = Array.isArray(element.hooks)
        ? (element.hooks as Record<string, unknown>[])
        : [element];
      for (const handler of handlers) {
        for (const [field, shell] of [
          ["command", "sh"],
          ["bash", "bash"],
          ["powershell", "powershell"],
        ] as const) {
          const line = handler[field];
          const call =
            typeof line === "string"
              ? / hook ([a-z0-9-]+) ([a-z-]+)/.exec(line)
              : null;
          if (call === null) continue;
          lines.push({
            agent: call[1] as string,
            event: call[2] as Event,
            line: line as string,
            shell,
          });
        }
      }
    }
  }
  return lines.sort((a, b) =>
    `${a.agent} ${a.event} ${a.shell}`.localeCompare(
      `${b.agent} ${b.event} ${b.shell}`,
    ),
  );
}

let repo = "";
let lines: Line[] = [];
let questions: readonly string[] = [];

before(async () => {
  const dir = tempDir("keelson-stage-5-");
  cpSync(CATALOG, join(dir, "guard-source"), { recursive: true });
  repo = join(dir, "repo");
  const agents = SHIPPED_TABLE.agents.map((entry) => entry.id);
  write(
    repo,
    CONFIG_PATH,
    `${JSON.stringify({ schema: 1, agents, sources: {} }, null, 2)}\n`,
  );
  write(repo, PROJECT_FILE, "export const name = 'app';\n");
  spawnSync("git", ["init", "-q"], { cwd: repo });
  const source = await run(repo, [
    "source",
    "add",
    "--yes",
    "guards",
    "../guard-source",
  ]);
  assert.equal(source.code, 0, source.err);
  const asked: string[] = [];
  for (const pack of PACKS) {
    const added = await run(repo, ["add", pack], { answers: [true, true] });
    assert.equal(added.code, 0, added.err);
    asked.push(...added.questions);
  }
  questions = asked;
  lines = writtenLines(repo);
});

describe("stage 5 done criteria", () => {
  it("installs both guard packs from a local folder after a yes to their hooks, and verify finds only the local folder", async () => {
    assert.ok(questions.length > 0);
    const verified = await run(repo, ["verify", "--json"]);
    const report = JSON.parse(verified.out) as VerifyReport;
    assert.deepEqual(
      [...new Set(report.findings.map((finding) => finding.rule))],
      ["source-local-folder"],
    );
  });

  it("writes a line for each mapped event, and names the agents that get none", () => {
    const written = [
      ...new Set(lines.map((line) => `${line.agent} ${line.event}`)),
    ];
    assert.deepEqual(written, [
      "claude-code after-file-edit",
      "claude-code before-shell-command",
      "codex after-file-edit",
      "codex before-shell-command",
      "copilot before-shell-command",
      "cursor after-file-edit",
      "cursor before-shell-command",
    ]);
    // Unmapped today: Cursor's terminal UI and OpenCode on both events,
    // Copilot's edit event; Kimi Code has no project hooks.
    const lock = JSON.parse(
      readFileSync(join(repo, LOCKFILE_PATH), "utf8"),
    ) as {
      notInstalled: Record<string, string[]>;
    };
    // Every seeded row lacks hooks too: keelson writes none for it.
    const seeded = SHIPPED_TABLE.agents
      .filter((entry) => entry.state === "seeded")
      .map((entry): [string, string[]] => [entry.id, ["hooks"]]);
    assert.deepEqual(lock.notInstalled, {
      copilot: ["hooks"],
      "cursor-terminal-ui": ["hooks"],
      "kimi-code": ["hooks"],
      opencode: ["hooks"],
      ...Object.fromEntries(seeded),
    });
  });

  describe("1. the git guard blocks through each agent's line", () => {
    for (const agent of ["claude-code", "codex", "copilot", "cursor"]) {
      it(`${agent}: git reset --hard gets the agent's block reply with git-guard's reason, and git status is allowed`, async (t) => {
        const guard = await hookModule(
          join(
            repo,
            ".agents/keelson/hooks/git-guard/block-destructive-git.mjs",
          ),
        );
        const reason = guard({ command: "git reset --hard" }).reason;
        assert.ok(reason !== undefined);
        const own = lines.filter(
          (line) =>
            line.agent === agent && line.event === "before-shell-command",
        );
        assert.ok(own.length > 0);
        for (const line of own) {
          if (SHELLS[line.shell].path === undefined) {
            t.diagnostic(`${line.shell} is not on PATH: skipped ${line.line}`);
            continue;
          }
          const blocked = runLine(
            line,
            repo,
            repo,
            payload(agent, line.event, "git reset --hard", repo),
          );
          assert.equal(blocked.status, 0, blocked.stderr);
          assert.deepEqual(
            JSON.parse(blocked.stdout),
            expectedReply(agent, line.event, reason),
          );
          const allowed = runLine(
            line,
            repo,
            repo,
            payload(agent, line.event, "git status", repo),
          );
          assert.equal(allowed.status, 0, allowed.stderr);
          const json = row(agent).hooks?.alwaysJson === true;
          assert.equal(allowed.stdout, json ? "{}\n" : "");
          assert.equal(allowed.stderr, "");
        }
      });
    }
  });

  describe("read-only-guard's feedback through each agent's line", () => {
    for (const agent of ["claude-code", "codex", "cursor"]) {
      it(`${agent}: an edit of a pack-owned file gets read-only-guard's feedback, and a project file is allowed`, async (t) => {
        const guard = await hookModule(
          join(
            repo,
            ".agents/keelson/hooks/read-only-guard/flag-pack-owned-edit.mjs",
          ),
        );
        const message = guard({ files: [join(repo, OWNED)] }).message;
        assert.ok(message !== undefined);
        assert.ok(message.includes("keelson fork guards/git-guard"));
        const own = lines.filter(
          (line) => line.agent === agent && line.event === "after-file-edit",
        );
        assert.ok(own.length > 0);
        for (const line of own) {
          if (SHELLS[line.shell].path === undefined) {
            t.diagnostic(`${line.shell} is not on PATH: skipped ${line.line}`);
            continue;
          }
          const edited = runLine(
            line,
            repo,
            repo,
            payload(agent, line.event, OWNED, repo),
          );
          assert.equal(edited.status, 0, edited.stderr);
          if (
            row(agent).hooks?.events["after-file-edit"]?.reply === undefined
          ) {
            // Cursor's Agents window takes no reply after an edit: the
            // runner writes the feedback on standard error.
            assert.equal(edited.stdout, "");
            assert.equal(edited.stderr, `${message}\n`);
          } else {
            assert.deepEqual(
              JSON.parse(edited.stdout),
              expectedReply(agent, line.event, message),
            );
          }
          const project = runLine(
            line,
            repo,
            repo,
            payload(agent, line.event, PROJECT_FILE, repo),
          );
          assert.deepEqual(
            [project.status, project.stdout, project.stderr],
            [0, "", ""],
          );
        }
      });
    }
  });

  describe("a session started in a subfolder", () => {
    for (const agent of ["claude-code", "codex", "copilot", "cursor"]) {
      const rootVariable = row(agent).hooks?.rootVariable !== undefined;
      it(
        rootVariable
          ? `${agent}: the line starts at the project root, so the guard still blocks`
          : `${agent}: the relative line cannot start, and the agent allows`,
        (t) => {
          const folder = join(repo, "src");
          mkdirSync(folder, { recursive: true });
          for (const line of lines) {
            if (line.agent !== agent || line.event !== "before-shell-command")
              continue;
            if (SHELLS[line.shell].path === undefined) {
              t.diagnostic(`${line.shell} is not on PATH: skipped`);
              continue;
            }
            const result = runLine(
              line,
              repo,
              folder,
              payload(agent, line.event, "git reset --hard", folder),
            );
            const mapping = row(agent).hooks?.events["before-shell-command"];
            if (rootVariable) {
              assert.equal(result.status, 0, result.stderr);
              assert.match(result.stdout, /git-guard blocked/);
            } else {
              // Nothing the agent reads as a reply, and no block: the
              // row's fallback exits 0, or the agent allows a failed hook.
              assert.equal(result.stdout, "");
              if (row(agent).hooks?.failOpenSuffix !== undefined) {
                assert.equal(result.status, 0);
              } else {
                assert.notEqual(result.status, 0);
                assert.notEqual(result.status, 2);
                assert.equal(mapping?.failure, "allows");
              }
            }
          }
        },
      );
    }
  });
});
