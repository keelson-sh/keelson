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

  const read = shipped.agents.filter((agent) => agent.state !== "seeded");
  const seeded = shipped.agents.filter((agent) => agent.state === "seeded");

  it("holds its rows read from dated documentation, some verified", () => {
    assert.deepEqual(
      read.map((agent) => agent.id),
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
    for (const agent of read) {
      assert.equal(
        agent.state,
        verified.has(agent.id) ? "verified" : "checked",
        agent.id,
      );
      assert.ok(agent.checked !== undefined, agent.id);
      assert.ok(agent.checked.sources.length > 0, agent.id);
    }
  });

  it("holds seeded rows with skills and entry files only, each dated with the table's last comparison (ADR 0080)", () => {
    assert.ok(seeded.length > 0);
    for (const agent of seeded) {
      assert.equal(agent.seeded?.date, shipped.date, agent.id);
      assert.equal(agent.checked, undefined, agent.id);
      assert.equal(agent.rules, undefined, agent.id);
      assert.equal(agent.mcp, undefined, agent.id);
      assert.equal(agent.hooks, undefined, agent.id);
      assert.equal(agent.skills.manualMarker, undefined, agent.id);
      // ADR 0080: a pointer is a sentence, never into AGENTS.md itself.
      const entry = agent.entry;
      if (entry === undefined) continue;
      assert.equal(
        entry.pointer,
        entry.reads[0] === "AGENTS.md" ? undefined : "sentence",
        agent.id,
      );
    }
  });

  it("names every shipped row, each name once (ADR 0084)", () => {
    const names = shipped.agents.map((agent) => agent.name);
    for (const [i, name] of names.entries()) {
      assert.ok(name !== undefined, shipped.agents[i]?.id);
    }
    assert.equal(new Set(names).size, names.length);
  });

  it("takes a name only as one line of text", () => {
    const named = table();
    row(named).name = "Example Agent";
    assert.deepEqual(errors(named), []);
    const multiline = table();
    row(multiline).name = "Example\nAgent";
    const number = table();
    row(number).name = 1;
    assert.deepEqual(errors(multiline), ["agent-table-field /agents/0/name"]);
    assert.deepEqual(errors(number), ["agent-table-field /agents/0/name"]);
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

  it("rejects an id outside the naming rule, an unknown state, a non-boolean marker or user-hooks flag and a repeated id", () => {
    const value = table();
    row(value).id = "Example_Agent";
    row(value).state = "tested";
    (
      (row(value).skills as Record<string, unknown>).manualMarker as Record<
        string,
        unknown
      >
    ).value = "yes";
    row(value).userHooks = "yes";
    const twice = table();
    (twice.agents as unknown[]).push(row(table()));
    assert.deepEqual(errors(value), [
      "name-invalid /agents/0/id",
      "agent-table-field /agents/0/state",
      "agent-table-field /agents/0/skills/manualMarker/value",
      "agent-table-field /agents/0/userHooks",
    ]);
    assert.deepEqual(errors(twice), ["agent-table-field /agents/1"]);
  });

  it("requires a checked or verified row to say where it was read", () => {
    const value = table();
    delete row(value).checked;
    assert.deepEqual(errors(value), ["agent-table-checked /agents/0"]);
    row(value).state = "seeded";
    row(value).seeded = { date: "2026-12-19", lists: ["skills-cli"] };
    assert.deepEqual(errors(value), []);
  });

  it("requires a seeded row to say which lists it came from, and takes only known lists", () => {
    const value = table();
    row(value).state = "seeded";
    assert.deepEqual(errors(value), ["agent-table-seeded /agents/0"]);
    row(value).seeded = { date: "2026-12-19", lists: ["awesome-list"] };
    assert.deepEqual(errors(value), [
      "agent-table-field /agents/0/seeded/lists/0",
    ]);
  });

  it("lets only a seeded row leave out its entry files", () => {
    const value = table();
    delete row(value).entry;
    assert.deepEqual(errors(value), ["agent-table-entry /agents/0"]);
    row(value).state = "seeded";
    row(value).seeded = {
      date: "2026-12-19",
      lists: ["skills-cli", "rulesync-source"],
    };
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

  it("accepts what a failed hook does, the hook's time limit, a root variable, a fail-open suffix, a warning key, JSON on every run, a tool's place and a thrown reply", () => {
    const value = table();
    const hooks = row(value).hooks as Record<string, unknown>;
    hooks.timeoutKey = "timeout";
    hooks.rootVariable = "${CLAUDE_PROJECT_DIR}";
    hooks.failOpenSuffix = { bash: " || exit 0", powershell: "; exit 0" };
    hooks.warningKey = "systemMessage";
    hooks.alwaysJson = true;
    const events = hooks.events as Record<string, Record<string, unknown>>;
    Object.assign(events["before-shell-command"] as object, {
      failure: "blocks",
      failOpen: { onFailure: "continue" },
      defaultTimeout: 600,
    });
    events["after-file-edit"] = {
      name: "execute.after",
      tools: ["edit"],
      tool: "tool",
      reply: "throw-error",
      failure: "allows",
    };
    assert.deepEqual(errors(value), []);
  });

  it("rejects a malformed failure, fail-open field, time limit, timeout key, root variable, fail-open suffix, warning key, JSON flag or tool's place", () => {
    const value = table();
    const hooks = row(value).hooks as Record<string, unknown>;
    hooks.timeoutKey = "";
    hooks.rootVariable = "";
    hooks.failOpenSuffix = { bash: 0 };
    hooks.warningKey = "";
    hooks.alwaysJson = "yes";
    const event = (hooks.events as Record<string, Record<string, unknown>>)[
      "before-shell-command"
    ] as Record<string, unknown>;
    Object.assign(event, {
      failure: "maybe",
      failOpen: { "on failure": "continue", onFailure: true },
      defaultTimeout: 1.5,
      tool: "tool name",
    });
    const zero = table();
    (
      (
        (row(zero).hooks as Record<string, unknown>).events as Record<
          string,
          Record<string, unknown>
        >
      )["before-shell-command"] as Record<string, unknown>
    ).defaultTimeout = 0;
    const base = "/agents/0/hooks";
    const shell = `${base}/events/before-shell-command`;
    assert.deepEqual(errors(value), [
      `agent-table-field ${base}/timeoutKey`,
      `agent-table-field ${base}/rootVariable`,
      `agent-table-field ${base}/failOpenSuffix/bash`,
      `agent-table-field ${base}/warningKey`,
      `agent-table-field ${base}/alwaysJson`,
      `agent-table-field ${shell}/tool`,
      `agent-table-field ${shell}/failure`,
      `agent-table-field ${shell}/failOpen/on failure`,
      `agent-table-field ${shell}/failOpen/onFailure`,
      `agent-table-field ${shell}/defaultTimeout`,
    ]);
    assert.deepEqual(errors(zero), [
      `agent-table-field ${shell}/defaultTimeout`,
    ]);
  });

  it("takes fail-open fields only where a failed hook blocks", (t) => {
    const value = table();
    const event = (
      (row(value).hooks as Record<string, unknown>).events as Record<
        string,
        Record<string, unknown>
      >
    )["before-shell-command"] as Record<string, unknown>;
    Object.assign(event, {
      failure: "allows",
      failOpen: { onFailure: "continue" },
    });
    const unstated = table();
    (
      (
        (row(unstated).hooks as Record<string, unknown>).events as Record<
          string,
          Record<string, unknown>
        >
      )["before-shell-command"] as Record<string, unknown>
    ).failOpen = { onFailure: "continue" };
    const suffix = table();
    (row(suffix).hooks as Record<string, unknown>).failOpenSuffix = {
      bash: " || exit 0",
    };
    const pointer = "/agents/0/hooks/events/before-shell-command/failOpen";
    assert.deepEqual(errors(value), [`agent-table-fail-open ${pointer}`]);
    assert.deepEqual(errors(unstated), [`agent-table-fail-open ${pointer}`]);
    assert.deepEqual(errors(suffix), [
      "agent-table-fail-open /agents/0/hooks/failOpenSuffix",
    ]);
    t.assert.snapshot([
      ...checkValue(agentTableKind, value),
      ...checkValue(agentTableKind, suffix),
    ]);
  });

  it("keeps every shipped hook that blocks on failure open, with fail-open fields, a fail-open suffix or keelson's own module (ADRs 0023, 0057)", () => {
    for (const agent of shipped.agents) {
      const hooks = agent.hooks;
      if (hooks === undefined) continue;
      for (const [name, event] of Object.entries(hooks.events)) {
        if (event.failure !== "blocks") continue;
        assert.ok(
          event.failOpen !== undefined ||
            hooks.failOpenSuffix !== undefined ||
            hooks.config === "plugin-module",
          `${agent.id} ${name}`,
        );
      }
    }
  });

  it("says for every shipped hook event where its data sits and what a failed hook does, or lists it to verify", () => {
    for (const agent of shipped.agents) {
      const events = agent.hooks?.events ?? {};
      for (const [name, event] of Object.entries(events)) {
        const field = `hooks.events.${name}`;
        const listed = (agent.toVerify ?? []).some(
          (item) => item.field === field,
        );
        const located =
          name === "before-shell-command"
            ? event.command !== undefined
            : event.files !== undefined || event.patch !== undefined;
        const failure = event.failure !== undefined;
        assert.ok((located && failure) || listed, `${agent.id} ${field}`);
      }
    }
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
