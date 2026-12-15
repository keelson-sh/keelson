import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  duplicateRisks,
  planAdapters,
  skillFolders,
} from "../src/cli/adapters.ts";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import type { AgentRow, AgentTable } from "../src/formats/agent-table.ts";
import { skillCopyOf } from "../src/formats/skill-copies.ts";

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
    const adapters = planAdapters(rows, table(...rows), { skills });
    assert.deepEqual([...adapters.files.keys()], [".seeded/skills/a/SKILL.md"]);
    assert.deepEqual(adapters.ownedFolders, [".seeded/skills"]);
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
