// Skill copies through the writing commands (docs/spec/adapters.md#skills-folders):
// add, update and remove regenerate the copies in the same plan, and verify
// checks them.

import assert from "node:assert/strict";
import { existsSync, rmSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  copyWithCatalog,
  editJson,
  filesIn,
  installed,
  run,
  spawnRunner,
  text,
  write,
} from "./repo-helpers.ts";

const claudeConfig = `${JSON.stringify({ schema: 1, agents: ["claude-code"], sources: { dev: "../catalog" } }, null, 2)}\n`;
const PROJECT_SKILL = ".agents/skills/team-notes/SKILL.md";

/** A project-owned skill with a nested file, written before any pack. */
const projectSkill = {
  [CONFIG_PATH]: claudeConfig,
  [PROJECT_SKILL]: "---\nname: team-notes\n---\n# Team notes\n",
  ".agents/skills/team-notes/notes/reference.md": "Reference.\n",
};

/** A released source's URL, so verify passes on what the tests install. */
const GIT_SOURCE = "https://git.example.com/acme/packs.git";

async function verify(repo: string): Promise<VerifyReport> {
  const result = await run(repo, ["verify", "--json"]);
  return JSON.parse(result.out) as VerifyReport;
}

interface PlanReport {
  readonly changes: readonly { action: string; path: string }[];
}

describe("add, update and remove keep the copies current", () => {
  let repo = "";
  before(async () => {
    repo = await installed(["dev/example-pack"], projectSkill);
  });

  it("add copies every skill, pack- and project-owned, and a pack added later in the same plan", async () => {
    assert.ok(filesIn(repo, ".claude/skills").has("team-notes/SKILL.md"));
    assert.deepEqual(
      filesIn(repo, ".claude/skills"),
      filesIn(repo, ".agents/skills"),
    );
    const added = copyWithCatalog(repo);
    const result = await run(added, ["add", "--json", "dev/helper-pack"], {
      answers: [true, true, true],
    });
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as PlanReport;
    assert.ok(
      report.changes.some(
        (c) => c.path === ".claude/skills/helper-skill/agents/openai.yaml",
      ),
    );
    assert.deepEqual(
      filesIn(added, ".claude/skills"),
      filesIn(added, ".agents/skills"),
    );
  });

  it("update copies a skill's new content", async () => {
    const copy = copyWithCatalog(repo);
    write(
      join(copy, "../catalog"),
      "packs/example-pack/skills/example-skill/reference.md",
      "New reference.\n",
    );
    const result = await run(copy, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(
      text(copy, ".claude/skills/example-skill/reference.md"),
      "New reference.\n",
    );
  });

  it("remove deletes the pack's copies and the folders that leaves empty", async () => {
    const copy = copyWithCatalog(repo);
    const result = await run(copy, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(existsSync(join(copy, ".claude/skills/example-skill")), false);
    assert.deepEqual(
      filesIn(copy, ".claude/skills"),
      filesIn(copy, ".agents/skills"),
    );
    assert.doesNotMatch(text(copy, LOCKFILE_PATH), /example-skill/);
  });

  it("refuses a file keelson did not write in a copy folder, and writes nothing", async (t) => {
    const copy = copyWithCatalog(repo);
    write(copy, ".claude/skills/own-skill/SKILL.md", "Ours.\n");
    const result = await run(copy, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 1);
    assert.ok(existsSync(join(copy, ".agents/skills/example-skill")));
    t.assert.snapshot(result.err);
  });
});

describe("verify of skill copies", () => {
  let synced = "";
  before(async () => {
    synced = await installed(
      ["dev/example-pack", "dev/helper-pack"],
      projectSkill,
    );
    editJson(synced, CONFIG_PATH, (config) => {
      config.sources = { dev: GIT_SOURCE };
    });
  });

  it("passes with every copy current, as the runner does", async () => {
    assert.deepEqual((await verify(synced)).findings, []);
    const runner = spawnRunner(synced, ["verify"]);
    assert.equal(runner.status, 0, runner.stdout + runner.stderr);
  });

  const failures: [
    label: string,
    change: (repo: string) => void,
    findings: [rule: string, file: string][],
  ][] = [
    [
      "an edited copy",
      (repo) => {
        write(repo, ".claude/skills/example-skill/SKILL.md", "Edited.\n");
      },
      [["generated-file-edited", ".claude/skills/example-skill/SKILL.md"]],
    ],
    [
      "a missing copy",
      (repo) => {
        unlinkSync(join(repo, ".claude/skills/team-notes/SKILL.md"));
      },
      [["generated-file-missing", ".claude/skills/team-notes/SKILL.md"]],
    ],
    [
      "a project skill whose copy is stale",
      (repo) => {
        write(repo, PROJECT_SKILL, "---\nname: team-notes\n---\n# Changed\n");
      },
      [["skill-copy-stale", ".claude/skills/team-notes/SKILL.md"]],
    ],
    [
      "a project skill with a file its copy lacks",
      (repo) => {
        write(repo, ".agents/skills/team-notes/more.md", "More.\n");
      },
      [["skill-copy-stale", ".claude/skills/team-notes/more.md"]],
    ],
    [
      "a new project skill with no copy yet",
      (repo) => {
        write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
        write(repo, ".agents/skills/fresh/notes.md", "Notes.\n");
      },
      [
        ["skill-copy-stale", ".claude/skills/fresh/SKILL.md"],
        ["skill-copy-stale", ".claude/skills/fresh/notes.md"],
      ],
    ],
    [
      "a project skill that is gone",
      (repo) => {
        rmSync(join(repo, ".agents/skills/team-notes"), { recursive: true });
      },
      [
        ["skill-copy-stale", ".claude/skills/team-notes/SKILL.md"],
        ["skill-copy-stale", ".claude/skills/team-notes/notes/reference.md"],
      ],
    ],
  ];
  for (const [label, change, findings] of failures) {
    it(`fails on ${label}, as the runner does`, async (t) => {
      const repo = copyRepo(synced);
      change(repo);
      const report = await verify(repo);
      assert.deepEqual(
        report.findings.map((f) => [f.rule, f.file]),
        findings,
      );
      const result = await run(repo, ["verify"]);
      assert.equal(result.code, 1);
      t.assert.snapshot(result.out);
      const runner = spawnRunner(repo, ["verify"]);
      assert.equal(runner.status, 1);
      assert.equal(runner.stdout, result.out);
    });
  }

  it("leaves a stale copy of a pack-owned skill to the pack file checks", async () => {
    const repo = copyRepo(synced);
    write(repo, ".agents/skills/example-skill/SKILL.md", "Edited.\n");
    const report = await verify(repo);
    assert.deepEqual(
      report.findings.map((f) => f.rule),
      ["pack-file-edited"],
    );
  });
});
