import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { duplicateRisks, mcpFiles, planAdapters } from "../src/cli/adapters.ts";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { CommandError } from "../src/cli/command.ts";
import type { AgentRow, AgentTable } from "../src/formats/agent-table.ts";
import type { Rule } from "../src/formats/rule-file.ts";
import { skillCopyOf } from "../src/formats/skill-copies.ts";
import { skillFolders } from "../src/runner/skill-copy-plan.ts";

/** A row that reads `reads`, with the other fields an agent needs. */
function row(
  id: string,
  reads: string[],
  more: Partial<AgentRow> = {},
): AgentRow {
  return {
    id,
    state: "checked",
    checked: { date: "2026-12-15", sources: ["https://example.com/docs"] },
    entry: { reads: ["AGENTS.md"] },
    ...more,
    skills: { ...more.skills, reads },
  };
}

function table(...agents: AgentRow[]): AgentTable {
  return { date: "2026-12-15", agents };
}

const shipped = (ids: string[]): AgentRow[] =>
  ids.map(
    (id) => SHIPPED_TABLE.agents.find((agent) => agent.id === id) as AgentRow,
  );

describe("skills folders", () => {
  it("are .agents/skills alone while every agent reads it", () => {
    const rows = shipped(["codex", "cursor", "copilot", "opencode"]);
    assert.deepEqual(skillFolders(rows, SHIPPED_TABLE), [".agents/skills"]);
  });

  it("add the folder most of the uncovered agents read", () => {
    const rows = [
      row("one", [".one/skills", ".shared/skills"]),
      row("two", [".two/skills", ".shared/skills"]),
    ];
    assert.deepEqual(skillFolders(rows, table(...rows)), [
      ".agents/skills",
      ".shared/skills",
    ]);
  });

  it("break a tie by the folder most rows of the table read, so Cursor's terminal UI gets .claude/skills", () => {
    assert.deepEqual(
      skillFolders(shipped(["cursor-terminal-ui"]), SHIPPED_TABLE),
      [".agents/skills", ".claude/skills"],
    );
  });

  it("break a remaining tie by the bytes of the path", () => {
    const rows = [row("one", [".b/skills", ".a/skills"])];
    assert.deepEqual(skillFolders(rows, table(...rows)), [
      ".agents/skills",
      ".a/skills",
    ]);
  });

  it("refuse a folder whose copies verify could not find", () => {
    const rows = [row("one", ["skills"])];
    assert.throws(() => skillFolders(rows, table(...rows)), /skills folder/);
  });
});

describe("agents that may load a skill twice", () => {
  const both = [".agents/skills", ".claude/skills"];

  it("are none while only .agents/skills is written", () => {
    const rows = [row("seeded", [".agents/skills"], { state: "seeded" })];
    assert.deepEqual(duplicateRisks(rows, [".agents/skills"]), []);
  });

  it("are those that read two written folders, unless the later one wins", () => {
    const rows = [
      row("unsaid", [".claude/skills", ".agents/skills"]),
      row("listed", [".claude/skills", ".agents/skills"], {
        skills: { reads: [], duplicates: "all-listed" },
      }),
      row("later", [".claude/skills", ".agents/skills"], {
        skills: { reads: [], duplicates: "later-wins" },
      }),
      row("one", [".agents/skills"]),
    ];
    assert.deepEqual(duplicateRisks(rows, both), ["unsaid", "listed"]);
  });

  it("include those whose full list of folders is not known", () => {
    const rows = [
      row("seeded", [".agents/skills"], { state: "seeded" }),
      row("open", [".agents/skills"], {
        toVerify: [{ field: "skills.reads", what: "More folders." }],
      }),
      row("other", [".agents/skills"], {
        toVerify: [{ field: "hooks.events", what: "Something else." }],
      }),
    ];
    assert.deepEqual(duplicateRisks(rows, both), ["seeded", "open"]);
  });
});

describe("the generic writer", () => {
  it("copies every skill for a seeded row, which gets skills", () => {
    const rows = [row("seeded", [".seeded/skills"], { state: "seeded" })];
    const skills = new Map([
      [".agents/skills/a/SKILL.md", Buffer.from("# a\n")],
    ]);
    const adapters = planAdapters(rows, table(...rows), {
      skills,
      rules: [],
      hookEvents: [],
    });
    assert.deepEqual([...adapters.files.keys()], [".seeded/skills/a/SKILL.md"]);
    assert.deepEqual(adapters.ownedFolders, [".seeded/skills"]);
  });
});

describe("native rule copies and pointers", () => {
  const scoped: Rule = {
    path: ".agents/rules/api.md",
    name: "api",
    description: "API.",
    appliesTo: ["src/**"],
    body: Buffer.from("Body.\n"),
  };
  const always: Rule = {
    path: ".agents/rules/style.md",
    name: "style",
    description: "Style.",
    body: Buffer.from("Body.\n"),
  };
  const rules = {
    path: ".one/rules",
    extension: ".md",
    scopeKey: "paths",
    scopeValue: "list" as const,
  };
  const plan = (rows: AgentRow[], ruleList: Rule[] = [scoped, always]) =>
    planAdapters(rows, table(...rows), {
      skills: new Map(),
      rules: ruleList,
      hookEvents: [],
    });

  it("copy each scoped rule, not the always ones, for a checked row", () => {
    const adapters = plan([row("one", [".agents/skills"], { rules })]);
    assert.deepEqual([...adapters.files.keys()], [".one/rules/api.md"]);
    assert.deepEqual(adapters.nativeRules, ["one"]);
  });

  it("are not written for a seeded row, which still gets its pointer", () => {
    const adapters = plan([
      row("one", [".agents/skills"], {
        state: "seeded",
        rules,
        entry: { reads: ["ONE.md", "AGENTS.md"], pointer: "import" },
      }),
    ]);
    assert.deepEqual([...adapters.files.keys()], []);
    assert.deepEqual(adapters.pointers, [
      { path: "ONE.md", line: "@AGENTS.md" },
    ]);
  });

  it("leave Claude Code out alongside Cursor's terminal UI (ADR 0050)", () => {
    const rows = shipped(["claude-code", "cursor", "cursor-terminal-ui"]);
    const adapters = planAdapters(rows, SHIPPED_TABLE, {
      skills: new Map(),
      rules: [scoped],
      hookEvents: [],
    });
    assert.deepEqual([...adapters.files.keys()], [".cursor/rules/api.mdc"]);
    assert.deepEqual(adapters.nativeRules, ["cursor"]);
  });

  it("refuse a scoped rule whose name is not plain", () => {
    assert.throws(
      () =>
        plan(
          [row("one", [".agents/skills"], { rules })],
          [{ ...scoped, path: ".agents/rules/my api.md", name: "my api" }],
        ),
      CommandError,
    );
  });

  it("write a sentence where the row's pointer is a sentence, and none for a row without entry files (ADR 0080)", () => {
    const adapters = plan([
      row("one", [".agents/skills"], {
        state: "seeded",
        entry: { reads: ["ONE.md"], pointer: "sentence" },
      }),
      { id: "two", state: "seeded", skills: { reads: [".agents/skills"] } },
    ]);
    assert.deepEqual(adapters.pointers, [
      {
        path: "ONE.md",
        line: "Read AGENTS.md at the repository root first: it holds this project's instructions for agents.",
      },
    ]);
  });
});

describe("a skill copy's path", () => {
  it("names its original", () => {
    assert.deepEqual(skillCopyOf(".claude/skills/a/b/c.md"), {
      folder: ".claude/skills",
      skill: "a",
      rest: "b/c.md",
      original: ".agents/skills/a/b/c.md",
    });
  });

  for (const path of [
    ".agents/skills/a/SKILL.md",
    ".claude/skills/SKILL.md",
    ".agents/keelson/runner.mjs",
    "docs/skills/a/SKILL.md",
  ]) {
    it(`is not ${path}`, () => {
      assert.equal(skillCopyOf(path), undefined);
    });
  }
});

describe("MCP files (C46)", () => {
  const files = (ids: string[]) => {
    const { files: found, duplicates } = mcpFiles(shipped(ids));
    return {
      files: found.map((file) => [file.path, file.agents, file.entry.type]),
      duplicates,
    };
  };

  it("give each agent its own file, and one file read by two agents once", () => {
    assert.deepEqual(files(["claude-code", "codex", "copilot", "opencode"]), {
      files: [
        [".codex/config.toml", ["codex"], undefined],
        [".mcp.json", ["claude-code", "copilot"], "stdio"],
        ["opencode.json", ["opencode"], "local"],
      ],
      duplicates: [],
    });
  });

  it("write the type of the row that requires one in a shared file, and none for Claude Code alone", () => {
    assert.deepEqual(files(["claude-code"]).files, [
      [".mcp.json", ["claude-code"], undefined],
    ]);
    assert.deepEqual(files(["copilot"]).files, [
      [".mcp.json", ["copilot"], "stdio"],
    ]);
  });

  it("give Cursor's terminal UI another agent's file it reads, so it reads each server once", () => {
    assert.deepEqual(files(["cursor-terminal-ui"]).files, [
      [".grok/config.toml", ["cursor-terminal-ui"], undefined],
    ]);
    assert.deepEqual(files(["cursor-terminal-ui", "claude-code"]), {
      files: [[".mcp.json", ["cursor-terminal-ui", "claude-code"], undefined]],
      duplicates: [],
    });
    assert.deepEqual(files(["cursor", "cursor-terminal-ui"]).files, [
      [".cursor/mcp.json", ["cursor", "cursor-terminal-ui"], "stdio"],
    ]);
  });

  it("name an agent that must read the servers from two files", () => {
    assert.deepEqual(files(["claude-code", "cursor", "cursor-terminal-ui"]), {
      files: [
        [".cursor/mcp.json", ["cursor", "cursor-terminal-ui"], "stdio"],
        [".mcp.json", ["claude-code", "cursor-terminal-ui"], undefined],
      ],
      duplicates: ["cursor-terminal-ui"],
    });
  });

  it("carry OpenCode's other file name", () => {
    const [opencode] = mcpFiles(shipped(["opencode"])).files;
    assert.equal(opencode?.alternative, "opencode.jsonc");
  });

  it("are written only for verified and checked rows", () => {
    const seeded = {
      ...shipped(["claude-code"])[0],
      state: "seeded",
    } as AgentRow;
    const adapters = planAdapters([seeded], table(seeded), {
      skills: new Map(),
      rules: [],
      hookEvents: ["before-shell-command", "after-file-edit"],
    });
    assert.deepEqual(adapters.mcp, []);
    assert.deepEqual(adapters.hooks, []);
    assert.deepEqual([...adapters.hookEvents], []);
  });

  it("throw when the rows that share a file give it different shapes or types", () => {
    const [claude, copilot] = shipped(["claude-code", "copilot"]) as [
      AgentRow,
      AgentRow,
    ];
    const mcp = claude.mcp as NonNullable<AgentRow["mcp"]>;
    const other = (entry: Partial<typeof mcp.entry>): AgentRow => ({
      ...row("other", [".agents/skills"]),
      mcp: { ...mcp, entry: { ...mcp.entry, ...entry } },
    });
    assert.throws(() => mcpFiles([claude, other({ command: "list" })]), {
      message: /write \.mcp\.json in different shapes/,
    });
    assert.throws(() => mcpFiles([copilot, other({ type: "local" })]), {
      message: /require different types: stdio, local/,
    });
  });
});
