import assert from "node:assert/strict";
import { existsSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  editJson,
  filesIn,
  installed,
  run,
  spawnRunner,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

/** A released source's URL, so verify passes on what the tests install. */
const GIT_SOURCE = "https://git.example.com/acme/packs.git";
const PROJECT_SKILL = ".agents/skills/team-notes/SKILL.md";
const PROJECT_REFERENCE = ".agents/skills/team-notes/notes/reference.md";

function setAgents(repo: string, agents: readonly string[]): void {
  editJson(repo, CONFIG_PATH, (config) => {
    config.agents = agents;
  });
}

interface SyncReport {
  readonly outcome: string;
  readonly changes: readonly { action: string; path: string }[];
  readonly notes: readonly string[];
  readonly skillFolders: readonly string[];
  readonly duplicateSkills: readonly string[];
}

async function sync(
  repo: string,
  args: readonly string[] = [],
): Promise<{ code: number; report: SyncReport }> {
  const result = await run(repo, ["sync", "--yes", "--json", ...args]);
  assert.equal(result.err, "");
  return { code: result.code, report: JSON.parse(result.out) as SyncReport };
}

async function verify(repo: string): Promise<VerifyReport> {
  const result = await run(repo, ["verify", "--json"]);
  return JSON.parse(result.out) as VerifyReport;
}

/**
 * A repository with example-pack and helper-pack installed, the source
 * named by a git URL, and a project-owned skill with a nested file.
 */
async function base(): Promise<string> {
  const repo = await installed(["dev/example-pack", "dev/helper-pack"]);
  editJson(repo, CONFIG_PATH, (config) => {
    config.sources = { dev: GIT_SOURCE };
  });
  write(repo, PROJECT_SKILL, "---\nname: team-notes\n---\n# Team notes\n");
  write(repo, PROJECT_REFERENCE, "Reference.\n");
  return repo;
}

describe("keelson sync", () => {
  let prepared = "";
  before(async () => {
    prepared = await base();
  });

  const combinations: [
    agents: string[],
    folders: string[],
    duplicates: string[],
  ][] = [
    [[], [".agents/skills"], []],
    [["codex"], [".agents/skills"], []],
    [["claude-code"], [".agents/skills", ".claude/skills"], []],
    [
      ["claude-code", "codex", "copilot"],
      [".agents/skills", ".claude/skills"],
      ["copilot"],
    ],
    [["opencode", "cursor"], [".agents/skills"], []],
    // Its full list of skill folders is not known (toVerify), so the
    // no-skill-loaded-twice guarantee is not claimed for it.
    [
      ["cursor-terminal-ui"],
      [".agents/skills", ".claude/skills"],
      ["cursor-terminal-ui"],
    ],
  ];
  for (const [agents, folders, duplicates] of combinations) {
    it(`writes the skills folders for [${agents.join(", ")}], and verify passes`, async () => {
      const repo = copyRepo(prepared);
      setAgents(repo, agents);
      const { code, report } = await sync(repo);
      assert.equal(code, 0);
      const second = folders.slice(1);
      const ruleCopies = agents.some((agent) =>
        ["claude-code", "cursor", "copilot"].includes(agent),
      );
      assert.equal(
        report.outcome,
        second.length > 0 || ruleCopies ? "applied" : "unchanged",
      );
      assert.deepEqual(report.skillFolders, folders);
      assert.deepEqual(report.duplicateSkills, duplicates);

      const originals = filesIn(repo, ".agents/skills");
      assert.ok(originals.has("team-notes/SKILL.md"));
      assert.ok(originals.has("example-skill/SKILL.md"));
      for (const folder of second) {
        assert.deepEqual(filesIn(repo, folder), originals, folder);
      }
      assert.equal(existsSync(join(repo, ".claude")), second.length > 0);

      const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
        adapters: Record<string, string>;
      };
      const copies = Object.keys(lock.adapters).filter((key) =>
        key.startsWith(".claude/skills/"),
      );
      assert.equal(copies.length, second.length * originals.size);

      const result = await verify(repo);
      assert.deepEqual(result.findings, []);
      const runner = spawnRunner(repo, ["verify"]);
      assert.equal(runner.status, 0, runner.stdout + runner.stderr);
    });
  }

  it("says which agents may load a skill twice", async (t) => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code", "codex", "copilot"]);
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
  });

  it("marks each copy as generated in the .gitattributes block", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    const lines = text(repo, ".gitattributes").split("\n");
    assert.ok(
      lines.includes(
        ".claude/skills/team-notes/SKILL.md text eol=lf linguist-generated=true gitlab-generated=true",
      ),
    );
    assert.ok(
      lines.includes(".agents/skills/example-skill/SKILL.md text eol=lf"),
    );
    assert.ok(
      !lines.includes(".agents/skills/team-notes/SKILL.md text eol=lf"),
      "project-owned originals get no line",
    );
  });

  it("deletes the copies and the folders that leaves empty once no agent needs them", async (t) => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    setAgents(repo, ["codex"]);
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.equal(existsSync(join(repo, ".claude")), false);
    assert.doesNotMatch(text(repo, ".gitattributes"), /\.claude\//);
    assert.deepEqual((await verify(repo)).findings, []);
  });

  it("keeps a folder above the copies that holds other files", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    write(repo, ".claude/settings.json", "{}\n");
    setAgents(repo, []);
    await sync(repo);
    assert.equal(existsSync(join(repo, ".claude/skills")), false);
    assert.equal(text(repo, ".claude/settings.json"), "{}\n");
  });

  it("copies a project skill again after it changed, and drops the copies of one that is gone", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    write(repo, PROJECT_SKILL, "---\nname: team-notes\n---\n# Changed\n");
    await sync(repo);
    assert.equal(
      text(repo, ".claude/skills/team-notes/SKILL.md"),
      text(repo, PROJECT_SKILL),
    );
    rmSync(join(repo, ".agents/skills/team-notes"), { recursive: true });
    const { report } = await sync(repo);
    assert.deepEqual(
      report.changes.filter((c) => c.path.includes("team-notes")),
      [
        { action: "delete", path: ".claude/skills/team-notes/SKILL.md" },
        {
          action: "delete",
          path: ".claude/skills/team-notes/notes/reference.md",
        },
        { action: "remove-folder", path: ".claude/skills/team-notes/notes" },
        { action: "remove-folder", path: ".claude/skills/team-notes" },
      ],
    );
    assert.deepEqual((await verify(repo)).findings, []);
  });

  it("says when there is nothing to change", async (t) => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    const result = await run(repo, ["sync"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
  });

  it("without a terminal and without --yes shows the plan and writes nothing", async (t) => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    const before = tree(repo);
    const result = await run(repo, ["sync"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot({ out: result.out, err: result.err });

    const json = await run(repo, ["sync", "--json"]);
    assert.equal(json.code, 1);
    const report = JSON.parse(json.out) as SyncReport;
    assert.equal(report.outcome, "needs-yes");
    assert.deepEqual(report.skillFolders, [".agents/skills", ".claude/skills"]);
    assert.deepEqual(tree(repo), before);
  });

  it("says when the change comes from the agent table", async (t) => {
    const repo = copyRepo(prepared);
    editJson(repo, LOCKFILE_PATH, (lock) => {
      lock.agentTable = "2026-01-01";
    });
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
    assert.equal(
      (JSON.parse(text(repo, LOCKFILE_PATH)) as { agentTable: string })
        .agentTable,
      "2026-12-15",
    );
  });

  it("writes a lockfile for a repository with project-owned skills only", async () => {
    const repo = copyRepo(prepared);
    rmSync(join(repo, LOCKFILE_PATH));
    setAgents(repo, ["claude-code"]);
    const { code } = await sync(repo);
    assert.equal(code, 0);
    const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
      packs: Record<string, unknown>;
      adapters: Record<string, string>;
    };
    assert.deepEqual(lock.packs, {});
    assert.ok(
      Object.hasOwn(lock.adapters, ".claude/skills/team-notes/SKILL.md"),
    );
  });

  const refusals: [
    label: string,
    change: (repo: string) => Promise<void> | void,
  ][] = [
    [
      "a file keelson did not write in a copy folder",
      async (repo) => {
        setAgents(repo, ["claude-code"]);
        await sync(repo);
        write(repo, ".claude/skills/team-notes/extra.md", "Ours.\n");
      },
    ],
    [
      "a file keelson did not write in a copy folder no longer needed",
      async (repo) => {
        setAgents(repo, ["claude-code"]);
        await sync(repo);
        write(repo, ".claude/skills/own-skill/SKILL.md", "Ours.\n");
        setAgents(repo, ["codex"]);
      },
    ],
    [
      "the project's own skills in a second folder keelson never wrote",
      (repo) => {
        write(repo, ".claude/skills/own-skill/SKILL.md", "Ours.\n");
        setAgents(repo, ["claude-code"]);
      },
    ],
    [
      "an agent the agent table does not know",
      (repo) => {
        setAgents(repo, ["claude-code", "example-agent"]);
      },
    ],
    [
      "a skill file whose path is not plain",
      (repo) => {
        write(repo, ".agents/skills/team-notes/my notes.md", "Notes.\n");
        setAgents(repo, ["claude-code"]);
      },
    ],
    [
      "no keelson file",
      (repo) => {
        unlinkSync(join(repo, CONFIG_PATH));
      },
    ],
  ];
  for (const [label, change] of refusals) {
    it(`refuses ${label}, naming it, and writes nothing`, async (t) => {
      const repo = copyRepo(prepared);
      await change(repo);
      const before = tree(repo);
      const result = await run(repo, ["sync", "--yes"]);
      assert.equal(result.code, 1);
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(result.err);
    });
  }

  it("exits 2 when given arguments", async () => {
    const result = await run(prepared, ["sync", "extra"]);
    assert.equal(result.code, 2);
    assert.match(result.err, /^keelson sync: /);
  });
});
