import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AGENT_TABLE } from "../src/cli/generated.ts";
import {
  agentTableKind,
  loadAgentTable,
  type AgentTable,
} from "../src/formats/agent-table.ts";
import { checkValue } from "../src/formats/document.ts";

/** A small valid table, changed per test. */
function table(): Record<string, unknown> {
  return {
    date: "2026-12-15",
    agents: [
      {
        id: "example-agent",
        state: "checked",
        checked: {
          date: "2026-12-15",
          sources: ["https://example.com/docs/skills"],
        },
        entry: { reads: ["CLAUDE.md"], pointer: "import" },
        skills: {
          reads: [".claude/skills"],
          manualMarker: {
            file: "SKILL.md",
            key: ["disable-model-invocation"],
            value: true,
          },
        },
        rules: {
          path: ".claude/rules",
          extension: ".md",
          scopeKey: "paths",
          scopeValue: "list",
        },
        mcp: {
          path: ".mcp.json",
          format: "json",
          key: ["mcpServers"],
          entry: {
            command: "separate",
            env: { key: "env", form: "map", reference: "${NAME}" },
          },
        },
        hooks: {
          path: ".claude/settings.json",
          format: "json",
          config: "matcher-groups",
          events: {
            "before-shell-command": {
              name: "PreToolUse",
              matcher: "Bash",
              command: "tool_input.command",
              reply: "hook-specific-permission-decision",
            },
          },
        },
        toVerify: [{ field: "hooks.events", what: "Something to check." }],
      },
    ],
  };
}

function row(value: Record<string, unknown>): Record<string, unknown> {
  return (value.agents as Record<string, unknown>[])[0] as Record<
    string,
    unknown
  >;
}

/** The rule ids and pointers of the errors for a table value. */
function errors(value: unknown): string[] {
  return checkValue(agentTableKind, value)
    .filter((issue) => issue.severity === "error")
    .map((issue) => `${issue.rule} ${issue.pointer}`);
}

describe("the agent table", () => {
  const shipped: AgentTable = loadAgentTable();

  it("holds its rows, each read from dated documentation, some verified", () => {
    assert.deepEqual(
      shipped.agents.map((agent) => agent.id),
      [
        "claude-code",
        "codex",
        "cursor",
        "cursor-terminal-ui",
        "copilot",
        "opencode",
        "kimi-code",
      ],
    );
    // ADRs 0054 and 0055: these passed the real-session checklist.
    const verified = new Set(["claude-code", "codex", "kimi-code"]);
    for (const agent of shipped.agents) {
      assert.equal(
        agent.state,
        verified.has(agent.id) ? "verified" : "checked",
        agent.id,
      );
      assert.ok(agent.checked !== undefined, agent.id);
      assert.ok(agent.checked.sources.length > 0, agent.id);
    }
  });

  it("gives the lockfile's agentTable its date", () => {
    assert.equal(AGENT_TABLE, shipped.date);
  });

  it("accepts a valid table", () => {
    assert.deepEqual(errors(table()), []);
  });

  it("rejects unknown fields at every level", () => {
    const value = table();
    value.extra = 1;
    row(value).extra = 1;
    (row(value).skills as Record<string, unknown>).extra = 1;
    assert.deepEqual(errors(value), [
      "agent-table-field /agents/0/skills/extra",
      "agent-table-field /agents/0/extra",
      "agent-table-field /extra",
    ]);
  });

  it("rejects an id outside the naming rule, an unknown state, a non-boolean marker and a repeated id", () => {
    const value = table();
    row(value).id = "Example_Agent";
    row(value).state = "tested";
    (
      (row(value).skills as Record<string, unknown>).manualMarker as Record<
        string,
        unknown
      >
    ).value = "yes";
    const twice = table();
    (twice.agents as unknown[]).push(row(table()));
    assert.deepEqual(errors(value), [
      "name-invalid /agents/0/id",
      "agent-table-field /agents/0/state",
      "agent-table-field /agents/0/skills/manualMarker/value",
    ]);
    assert.deepEqual(errors(twice), ["agent-table-field /agents/1"]);
  });

  it("requires a checked or verified row to say where it was read", () => {
    const value = table();
    delete row(value).checked;
    assert.deepEqual(errors(value), ["agent-table-checked /agents/0"]);
    row(value).state = "seeded";
    assert.deepEqual(errors(value), []);
  });

  it("requires a reference for environment maps and none for name lists", () => {
    const missing = table();
    const env = (
      (row(missing).mcp as Record<string, unknown>).entry as Record<
        string,
        unknown
      >
    ).env as Record<string, unknown>;
    delete env.reference;
    const extra = table();
    const names = (
      (row(extra).mcp as Record<string, unknown>).entry as Record<
        string,
        unknown
      >
    ).env as Record<string, unknown>;
    names.form = "names";
    const noName = table();
    (
      (
        (row(noName).mcp as Record<string, unknown>).entry as Record<
          string,
          unknown
        >
      ).env as Record<string, unknown>
    ).reference = "${VALUE}";
    assert.deepEqual(errors(missing), [
      "agent-table-env /agents/0/mcp/entry/env",
    ]);
    assert.deepEqual(errors(extra), [
      "agent-table-env /agents/0/mcp/entry/env",
    ]);
    assert.deepEqual(errors(noName), [
      "agent-table-env /agents/0/mcp/entry/env",
    ]);
  });

  it("takes no key or reference for an inherited environment, and a key for every other form", (t) => {
    const withEnv = (env: Record<string, unknown>): Record<string, unknown> => {
      const value = table();
      (
        (row(value).mcp as Record<string, unknown>).entry as Record<
          string,
          unknown
        >
      ).env = env;
      return value;
    };
    const inherited = withEnv({ form: "inherited" });
    const inheritedWithKey = withEnv({ key: "env", form: "inherited" });
    const noKey = withEnv({ form: "map", reference: "${NAME}" });
    assert.deepEqual(errors(inherited), []);
    assert.deepEqual(errors(inheritedWithKey), [
      "agent-table-env /agents/0/mcp/entry/env",
    ]);
    assert.deepEqual(errors(noKey), [
      "agent-table-env /agents/0/mcp/entry/env",
    ]);
    t.assert.snapshot([
      ...checkValue(agentTableKind, inheritedWithKey),
      ...checkValue(agentTableKind, noKey),
    ]);
  });

  it("reports its problems with messages and fixes", (t) => {
    const field = table();
    row(field).state = "tested";
    const unchecked = table();
    delete row(unchecked).checked;
    t.assert.snapshot([
      ...checkValue(agentTableKind, field),
      ...checkValue(agentTableKind, unchecked),
    ]);
  });

  it("refuses to load an invalid table", () => {
    const value = table();
    row(value).state = "tested";
    assert.throws(
      () => loadAgentTable(value),
      /keelson's agent table is not valid/,
    );
  });
});
