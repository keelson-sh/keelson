import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planAdapters } from "../src/cli/adapters.ts";
import {
  agentReport,
  formatReport,
  type InstalledContent,
  type ProjectContent,
} from "../src/cli/agent-report.ts";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { installedHookEvents } from "../src/cli/hook-config.ts";
import type { AgentRow, AgentTable } from "../src/formats/agent-table.ts";
import type { LockedPack } from "../src/formats/lockfile.ts";
import type { Rule } from "../src/formats/rule-file.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import { editJson, installed, run, text } from "./repo-helpers.ts";

const notInstalledOf = (repo: string): unknown =>
  (JSON.parse(text(repo, LOCKFILE_PATH)) as { notInstalled?: unknown })
    .notInstalled;

const H = (c: string): string => c.repeat(64);

const scoped: Rule = {
  path: ".agents/rules/testing.md",
  name: "testing",
  description: "Testing rules.",
  appliesTo: ["test/**"],
  body: Buffer.from("# Testing\n"),
};

const skills = new Map([
  [".agents/skills/notes/SKILL.md", Buffer.from("---\nname: notes\n---\n")],
]);

function pack(more: Partial<LockedPack> = {}): LockedPack {
  return {
    version: "1.0.0",
    commit: "0".repeat(40),
    hash: H("1"),
    files: { ".agents/skills/notes/SKILL.md": H("2") },
    ...more,
  };
}

/**
 * A pack with a shell hook and a skill, one with only an edit hook, and
 * one with an MCP entry.
 */
const withHook = pack({
  hooks: [
    {
      id: "guard",
      event: "before-shell-command",
      module: "hooks/guard.mjs",
    },
  ],
  files: {
    ".agents/keelson/hooks/guard/guard.mjs": H("3"),
    ".agents/skills/notes/SKILL.md": H("2"),
  },
});
const withEditHook = pack({
  hooks: [
    {
      id: "notes",
      event: "after-file-edit",
      module: "hooks/notes.mjs",
    },
  ],
  files: {
    ".agents/keelson/hooks/notes/notes.mjs": H("4"),
    ".agents/keelson/licenses/notes/LICENSE": H("5"),
  },
});
const withMcp = pack({ mcp: [{ name: "example-server", command: "node" }] });

/** A row of a documented agent with no skills folder of its own, no rules, MCP or hooks. */
const bare: AgentRow = {
  id: "bare-agent",
  state: "checked",
  checked: { date: "2026-12-15", sources: ["https://example.com/docs"] },
  entry: { reads: ["AGENTS.md"] },
  skills: { reads: [".agents/skills"] },
};

/** A seeded row that maps MCP and hooks, which keelson does not write for it. */
const seeded: AgentRow = {
  ...(SHIPPED_TABLE.agents.find((row) => row.id === "codex") as AgentRow),
  id: "seeded-agent",
  state: "seeded",
};

const table: AgentTable = {
  date: SHIPPED_TABLE.date,
  agents: [...SHIPPED_TABLE.agents, bare, seeded],
};

function report(
  ids: readonly string[],
  packs: Readonly<Record<string, LockedPack>>,
  rules: readonly Rule[] = [scoped],
  project: ProjectContent = { hooks: [], mcp: [] },
): ReturnType<typeof agentReport> {
  const rows = ids.map(
    (id) => table.agents.find((row) => row.id === id) as AgentRow,
  );
  const adapters = planAdapters(rows, table, {
    skills,
    rules,
    hookEvents: installedHookEvents(packs, project.hooks),
  });
  const installed: InstalledContent = {
    skills: true,
    rules: rules.length > 0,
    packs,
    project,
  };
  return agentReport(rows, adapters, installed);
}

/** Each agent's cells, as `id skills rules mcp hooks`. */
const cells = (result: ReturnType<typeof agentReport>): string[] =>
  result.agents.map((line) =>
    [line.id, line.skills, line.rules, line.mcp, line.hooks].join(" "),
  );

describe("the agent report", () => {
  it("says ok for what each agent gets, and index for rules through the index only", (t) => {
    const result = report(["claude-code", "codex", "cursor", "copilot"], {
      "dev/notes": withMcp,
    });
    assert.deepEqual(cells(result), [
      "claude-code ok ok ok ok",
      "codex ok index ok ok",
      "cursor ok ok ok ok",
      "copilot ok ok ok ok",
    ]);
    assert.deepEqual(result.notInstalled, {});
    t.assert.snapshot(formatReport(result).join("\n"));
  });

  it("says index for Claude Code's rules beside Cursor's terminal UI (ADR 0050)", () => {
    const result = report(["claude-code", "cursor-terminal-ui"], {});
    assert.deepEqual(cells(result), [
      "claude-code ok index ok ok",
      "cursor-terminal-ui ok index ok ok",
    ]);
  });

  it("says ok for an agent that gets a line for every installed hook event, and — for one whose row does not map one (ADR 0059)", (t) => {
    const ids = [
      "claude-code",
      "codex",
      "copilot",
      "cursor-terminal-ui",
      "opencode",
      "bare-agent",
    ];
    const shell = report(ids, { "dev/guard": withHook });
    assert.deepEqual(
      shell.agents.map((line) => line.hooks),
      ["ok", "ok", "ok", "—", "—", "none"],
    );
    assert.deepEqual(shell.notInstalled, {
      "bare-agent": ["hooks"],
      "cursor-terminal-ui": ["hooks"],
      opencode: ["hooks"],
    });
    const both = report(ids, {
      "dev/guard": withHook,
      "dev/notes": withEditHook,
    });
    assert.deepEqual(
      both.agents.map((line) => line.hooks),
      ["ok", "ok", "—", "—", "—", "none"],
    );
    t.assert.snapshot([...formatReport(both), ...both.notes].join("\n"));
  });

  it("says which agents' users a pack of only hooks does not protect", () => {
    const result = report(["claude-code", "copilot", "bare-agent"], {
      "dev/guard": withHook,
      "dev/notes": withEditHook,
    });
    const unprotected = result.notes.filter((note) =>
      note.includes("only hooks"),
    );
    assert.equal(unprotected.length, 1);
    assert.match(unprotected[0] as string, /dev\/notes.*copilot.*bare-agent/);
    const covered = report(["claude-code"], { "dev/guard": withHook });
    assert.deepEqual(covered.notes, []);
  });

  it("names the agents that are not verified, with where to report a problem, and says nothing when all are (ADR 0094)", () => {
    const untested = report(["claude-code", "bare-agent", "seeded-agent"], {
      "dev/notes": pack(),
    }).notes.filter((note) => note.includes("real session"));
    assert.equal(untested.length, 1);
    assert.match(untested[0] as string, /bare-agent.*seeded-agent/);
    assert.doesNotMatch(untested[0] as string, /claude-code/);
    assert.match(untested[0] as string, /github\.com\/keelson-sh\/keelson/);
    const verified = report(["claude-code"], { "dev/notes": pack() });
    assert.ok(!verified.notes.some((note) => note.includes("real session")));
  });

  it("counts MCP as not installed only when an installed pack has MCP entries (C49)", () => {
    const absent = report(["bare-agent", "seeded-agent"], {
      "dev/notes": pack(),
    });
    assert.deepEqual(cells(absent), [
      "bare-agent ok index none none",
      "seeded-agent ok index — —",
    ]);
    assert.deepEqual(absent.notInstalled, {});
    assert.deepEqual(
      absent.notes.filter((note) => !note.includes("real session")),
      [],
    );

    const present = report(["bare-agent", "seeded-agent"], {
      "dev/notes": withMcp,
    });
    assert.deepEqual(cells(present), cells(absent));
    assert.deepEqual(present.notInstalled, {
      "bare-agent": ["mcp"],
      "seeded-agent": ["mcp"],
    });
  });

  it("counts the project's own MCP entries and hooks as installed content (ADR 0065)", () => {
    const result = report(["bare-agent", "claude-code"], {}, [], {
      hooks: [
        {
          id: "lint-on-edit",
          event: "after-file-edit",
          module: "hooks/lint-on-edit.mjs",
        },
      ],
      mcp: [{ name: "example-server", command: "node" }],
    });
    assert.deepEqual(cells(result), [
      "bare-agent ok index none none",
      "claude-code ok ok ok ok",
    ]);
    assert.deepEqual(result.notInstalled, { "bare-agent": ["mcp", "hooks"] });
  });

  it("names what a seeded row and an agent without the feature lack, in column order", (t) => {
    const result = report(["seeded-agent", "bare-agent", "codex"], {
      "dev/guard": withHook,
      "dev/notes": withMcp,
    });
    assert.deepEqual(result.notInstalled, {
      "bare-agent": ["mcp", "hooks"],
      "seeded-agent": ["mcp", "hooks"],
    });
    assert.deepEqual(Object.keys(result.notInstalled), [
      "bare-agent",
      "seeded-agent",
    ]);
    t.assert.snapshot(formatReport(result, { state: true }).join("\n"));
  });

  it("says no project hooks for an agent that reads hooks only from the user's own config, and that a pack of only hooks does not protect its users (ADR 0064)", (t) => {
    const result = report(["kimi-code", "bare-agent"], {
      "dev/notes": withEditHook,
      "dev/server": withMcp,
    });
    assert.deepEqual(cells(result), [
      "kimi-code ok index ok none",
      "bare-agent ok index none none",
    ]);
    assert.deepEqual(result.notInstalled, {
      "bare-agent": ["mcp", "hooks"],
      "kimi-code": ["hooks"],
    });
    t.assert.snapshot([...formatReport(result), ...result.notes].join("\n"));
  });

  it("names the agents that may load a skill twice or read the MCP servers from two files", (t) => {
    const result = report(
      ["claude-code", "codex", "copilot", "cursor", "cursor-terminal-ui"],
      {},
    );
    t.assert.snapshot(result.notes);
  });

  it("has no lines and no notes without agents", () => {
    const result = report([], { "dev/guard": withHook });
    assert.deepEqual(formatReport(result), []);
    assert.deepEqual(result.notes, []);
    assert.deepEqual(result.notInstalled, {});
  });
});

describe("the agent report after add", () => {
  it("is part of the plan and of the --json data, and notInstalled is in the lockfile", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    editJson(repo, CONFIG_PATH, (config) => {
      config.agents = ["claude-code", "copilot"];
    });
    const result = await run(repo, ["add", "--json", "dev/helper-pack"], {
      answers: [true, true, true],
    });
    assert.equal(result.code, 0, result.err);
    // An interactive run with --json shows the plan on stderr.
    t.assert.snapshot(result.err);
    const report = JSON.parse(result.out) as {
      agents: readonly Record<string, string>[];
      notInstalled: unknown;
    };
    assert.deepEqual(
      report.agents.map((line) => [line.id, line.hooks]),
      [
        ["claude-code", "ok"],
        ["copilot", "—"],
      ],
    );
    const recorded = { copilot: ["hooks"] };
    assert.deepEqual(report.notInstalled, recorded);
    assert.deepEqual(notInstalledOf(repo), recorded);

    const removed = await run(repo, ["remove", "--yes", "dev/helper-pack"]);
    assert.equal(removed.code, 0, removed.err);
    assert.equal(notInstalledOf(repo), undefined);
  });
});
