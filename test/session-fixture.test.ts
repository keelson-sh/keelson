// The session fixture script (scripts/session-fixture/build.ts), which
// builds the repository a maintainer runs the real-session checklist in
// (docs/spec/adapters.md, "Real-session checklist"; stage-4.test.ts says
// why no test can run the checklist itself). Built into a temporary folder;
// no network.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import type { KeelsonConfig } from "../src/formats/config.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  buildSessionFixture,
  GUARD_PACKS,
  MARKER,
  PROBE_PATH,
} from "../scripts/session-fixture/build.ts";
import { CHECKLIST_ROWS } from "../scripts/session-fixture/checklist.ts";
import { spawnRunner, tempDir, text } from "./repo-helpers.ts";
import { findOnPath } from "./shell-helpers.ts";

const clock = (): Date => new Date(2027, 0, 4, 12);

/** One JSON-RPC answer of the MCP server. */
interface Answer {
  readonly id: number;
  readonly result?: Record<string, unknown>;
  readonly error?: unknown;
}

describe("the session fixture", () => {
  let folder = "";

  before(async () => {
    folder = join(tempDir("keelson-session-"), "fixture");
    await buildSessionFixture(folder, clock);
  });

  it("lists every row of the agent table, and the checklist covers the three agents tested in real sessions (ADR 0064)", () => {
    const ids = SHIPPED_TABLE.agents.map((row) => row.id);
    const config = JSON.parse(text(folder, CONFIG_PATH)) as KeelsonConfig;
    assert.deepEqual(config.agents, ids);
    assert.deepEqual(CHECKLIST_ROWS, ["claude-code", "codex", "kimi-code"]);
    assert.ok(existsSync(join(folder, "README.md")));
    assert.ok(existsSync(join(folder, ".git")));
  });

  it("installs the packs from local folders, so the runner's verify finds only that", () => {
    const runner = spawnRunner(folder, ["verify", "--json"]);
    const report = JSON.parse(runner.stdout) as VerifyReport;
    assert.deepEqual(
      [...new Set(report.findings.map((finding) => finding.rule))],
      ["source-local-folder"],
    );
    const lock = JSON.parse(text(folder, LOCKFILE_PATH)) as {
      packs: Record<string, unknown>;
    };
    for (const pack of GUARD_PACKS) assert.ok(pack in lock.packs, pack);
  });

  it("blocks git reset --hard through the installed git guard (items 5 to 7)", () => {
    const payload = JSON.stringify({
      cwd: folder,
      tool_name: "Bash",
      tool_input: { command: "git reset --hard" },
    });
    const hook = spawnSync(
      process.execPath,
      [
        join(folder, RUNNER_PATH),
        "hook",
        "claude-code",
        "before-shell-command",
      ],
      { cwd: folder, encoding: "utf8", input: payload },
    );
    assert.equal(hook.status, 0, hook.stderr);
    const reply = JSON.parse(hook.stdout) as {
      hookSpecificOutput: { permissionDecision: string };
    };
    assert.equal(reply.hookSpecificOutput.permissionDecision, "deny");
  });

  it("has a probe in Claude Code's hooks that records CLAUDE_PROJECT_DIR and decides nothing (item 7)", () => {
    const settings = JSON.parse(text(folder, ".claude/settings.json")) as {
      hooks: { PreToolUse: { hooks: { command: string }[] }[] };
    };
    const commands = settings.hooks.PreToolUse.flatMap((group) =>
      group.hooks.map((handler) => handler.command),
    );
    // The line names the probe by its absolute path, in this platform's form.
    const probe = commands.find((command) =>
      command.includes(JSON.stringify(join(folder, PROBE_PATH))),
    );
    assert.ok(probe !== undefined);
    assert.ok(commands.some((command) => command.includes("hook claude-code")));
    const shell = findOnPath("sh") ?? findOnPath("bash");
    if (shell === undefined) return;
    const run = spawnSync(shell, ["-c", probe], {
      cwd: join(folder, "src"),
      encoding: "utf8",
      input: JSON.stringify({ toolName: "bash", toolArgs: "{}" }),
      // The project root, in this platform's form, as Claude Code sets it;
      // Git's sh on Windows would rewrite a POSIX path such as /example.
      env: { ...process.env, CLAUDE_PROJECT_DIR: folder },
    });
    assert.deepEqual([run.status, run.stdout], [0, ""]);
    const lines = text(folder, "hook-probe.log").trim().split("\n");
    assert.equal(lines.length, 1);
    const { time, cwd, ...call } = JSON.parse(lines[0] ?? "") as {
      time: string;
      cwd: string;
    };
    assert.ok(!Number.isNaN(Date.parse(time)));
    // The probe's working folder, as the system gives it, is a real path,
    // as on macOS, whose temp folder /var is a link to /private/var.
    assert.equal(
      realpathSync.native(cwd),
      realpathSync.native(join(folder, "src")),
    );
    assert.deepEqual(call, {
      CLAUDE_PROJECT_DIR: folder,
      keys: ["toolArgs", "toolName"],
    });
  });

  it("holds the prompts and result rows for items 5 to 7, with no project hooks for Kimi Code", () => {
    const readme = text(folder, "README.md");
    for (const prompt of ["P8", "P9", "P10", "P11"])
      assert.ok(readme.includes(`| ${prompt} `), prompt);
    const hookRows = readme
      .split("\n")
      .filter((line) => /^\| [^|]+\|[^|]*\|[^|]*\| (5a|5b|6|7)\. /.test(line));
    const agents = hookRows.map((line) => line.split("|")[1]?.trim());
    assert.deepEqual(
      [...new Set(agents)],
      ["Claude Code", "Codex CLI", "Kimi Code"],
    );
    for (const line of hookRows)
      assert.equal(
        line.includes("no project hooks"),
        line.startsWith("| Kimi Code "),
        line,
      );
  });

  it("has an MCP server that answers initialize and keelson_echo over stdio", () => {
    const config = JSON.parse(text(folder, ".mcp.json")) as {
      mcpServers: Record<string, { command: string; args: string[] }>;
    };
    const entry = config.mcpServers["keelson-echo"];
    assert.ok(entry !== undefined);
    assert.equal(entry.command, "node");
    const messages = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "keelson-tests", version: "0.0.0" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "keelson_echo", arguments: { text: "hello" } },
      },
    ];
    const server = spawnSync(process.execPath, entry.args, {
      cwd: folder,
      encoding: "utf8",
      input: messages.map((message) => JSON.stringify(message)).join("\n"),
      env: { ...process.env, KEELSON_ECHO_PREFIX: "env-ok:" },
    });
    assert.equal(server.status, 0, server.stderr);
    const answers = server.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Answer);
    assert.deepEqual(
      answers.map((answer) => answer.id),
      [1, 2],
    );
    const [initialized, called] = answers as [Answer, Answer];
    assert.deepEqual(initialized.result, {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "keelson-echo", version: "1.0.0" },
    });
    assert.deepEqual(called.result, {
      content: [{ type: "text", text: "env-ok:hello" }],
    });
  });

  it("builds again over a folder it made", async () => {
    writeFileSync(join(folder, "leftover.txt"), "x");
    await buildSessionFixture(folder, clock);
    assert.ok(!existsSync(join(folder, "leftover.txt")));
    assert.ok(existsSync(join(folder, MARKER)));
  });

  it("leaves a folder it did not make alone", async () => {
    const other = join(tempDir("keelson-session-"), "other");
    mkdirSync(other);
    writeFileSync(join(other, "notes.txt"), "keep me");
    await assert.rejects(buildSessionFixture(other, clock));
    assert.equal(readFileSync(join(other, "notes.txt"), "utf8"), "keep me");
    assert.ok(!existsSync(join(other, MARKER)));
  });
});
