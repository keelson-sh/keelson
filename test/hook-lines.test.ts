import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadAgentTable } from "../src/formats/agent-table.ts";
import {
  hookHandler,
  hookLine,
  mappedHookEvents,
  type HookRow,
} from "../src/formats/hook-lines.ts";

// The line and handler keelson writes for each row (ADR 0057), and which
// events a row maps (docs/spec/adapters.md#the-runners-hook).

function hooksOf(agent: string): HookRow {
  const hooks = loadAgentTable().agents.find((row) => row.id === agent)?.hooks;
  assert.ok(hooks !== undefined, agent);
  return hooks;
}

describe("mapped hook events", () => {
  // A seeded row maps no hooks (ADR 0013); its rows are left out here.
  it("are the events whose payload place the row names", () => {
    const mapped = Object.fromEntries(
      loadAgentTable()
        .agents.filter((row) => row.state !== "seeded")
        .map((row) => [row.id, mappedHookEvents(row.hooks)]),
    );
    assert.deepEqual(mapped, {
      "claude-code": ["before-shell-command", "after-file-edit"],
      codex: ["before-shell-command", "after-file-edit"],
      cursor: ["before-shell-command", "after-file-edit"],
      "cursor-terminal-ui": [],
      copilot: ["before-shell-command"],
      opencode: [],
      "kimi-code": [],
    });
  });
});

describe("hook lines", () => {
  it("call the runner by its relative path", () => {
    assert.equal(
      hookLine("codex", "after-file-edit", hooksOf("codex")),
      "node .agents/keelson/runner.mjs hook codex after-file-edit",
    );
  });

  it("start the runner path at the row's root variable", () => {
    assert.equal(
      hookLine("claude-code", "before-shell-command", hooksOf("claude-code")),
      'node "${CLAUDE_PROJECT_DIR}/.agents/keelson/runner.mjs" hook claude-code before-shell-command',
    );
  });

  it("end with the row's fallback for the shell", () => {
    const copilot = hooksOf("copilot");
    assert.equal(
      hookLine("copilot", "before-shell-command", copilot, "bash"),
      "node .agents/keelson/runner.mjs hook copilot before-shell-command || exit 0",
    );
    assert.equal(
      hookLine("copilot", "before-shell-command", copilot, "powershell"),
      "node .agents/keelson/runner.mjs hook copilot before-shell-command; exit 0",
    );
  });
});

describe("hook handlers", () => {
  it("are a matcher group with one command handler and its fail-open fields", () => {
    assert.deepEqual(
      hookHandler(
        "claude-code",
        "before-shell-command",
        hooksOf("claude-code"),
      ),
      {
        matcher: "Bash|PowerShell",
        hooks: [
          {
            type: "command",
            command:
              'node "${CLAUDE_PROJECT_DIR}/.agents/keelson/runner.mjs" hook claude-code before-shell-command',
            onFailure: "continue",
          },
        ],
      },
    );
  });

  it("are a command item in an event list", () => {
    assert.deepEqual(
      hookHandler("cursor", "after-file-edit", hooksOf("cursor")),
      {
        command: "node .agents/keelson/runner.mjs hook cursor after-file-edit",
      },
    );
  });

  it("carry one command per shell with its fallback", () => {
    assert.deepEqual(
      hookHandler("copilot", "before-shell-command", hooksOf("copilot")),
      {
        type: "command",
        bash: "node .agents/keelson/runner.mjs hook copilot before-shell-command || exit 0",
        powershell:
          "node .agents/keelson/runner.mjs hook copilot before-shell-command; exit 0",
      },
    );
  });

  it("set a time limit under the row's time limit field", () => {
    const codex = hookHandler(
      "codex",
      "before-shell-command",
      hooksOf("codex"),
      15,
    );
    assert.deepEqual(codex.hooks, [
      {
        type: "command",
        command:
          "node .agents/keelson/runner.mjs hook codex before-shell-command",
        timeout: 15,
      },
    ]);
    const copilot = hookHandler(
      "copilot",
      "before-shell-command",
      hooksOf("copilot"),
      15,
    );
    assert.equal(copilot.timeoutSec, 15);
  });

  it("are refused for an event the row lacks, a module, or a time limit without a field", () => {
    const noLimit = Object.fromEntries(
      Object.entries(hooksOf("codex")).filter(([key]) => key !== "timeoutKey"),
    ) as unknown as HookRow;
    assert.throws(() => hookHandler("codex", "after-file-edit", noLimit, 15));
    assert.throws(() =>
      hookHandler("codex", "after-file-edit", {
        ...noLimit,
        events: {},
      }),
    );
    assert.throws(() =>
      hookHandler("opencode", "before-shell-command", hooksOf("opencode")),
    );
  });
});
