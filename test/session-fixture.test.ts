// The session fixture script (scripts/session-fixture/build.ts), which
// builds the repository a maintainer runs the real-session checklist in
// (docs/spec/adapters.md, "Real-session checklist"; stage-4.test.ts says
// why no test can run the checklist itself). Built into a temporary folder;
// no network.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import type { KeelsonConfig } from "../src/formats/config.ts";
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  buildSessionFixture,
  MARKER,
} from "../scripts/session-fixture/build.ts";
import { CHECKLIST_ROWS } from "../scripts/session-fixture/checklist.ts";
import { spawnRunner, tempDir, text } from "./repo-helpers.ts";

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

  it("lists every row of the agent table, and the checklist covers each", () => {
    const ids = SHIPPED_TABLE.agents.map((row) => row.id);
    const config = JSON.parse(text(folder, CONFIG_PATH)) as KeelsonConfig;
    assert.deepEqual(config.agents, ids);
    assert.deepEqual(CHECKLIST_ROWS, ids);
    assert.ok(existsSync(join(folder, "README.md")));
    assert.ok(existsSync(join(folder, ".git")));
  });

  it("installs the pack from a local folder, so the runner's verify finds only that", () => {
    const runner = spawnRunner(folder, ["verify", "--json"]);
    const report = JSON.parse(runner.stdout) as VerifyReport;
    assert.deepEqual(
      report.findings.map((finding) => finding.rule),
      ["source-local-folder"],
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
