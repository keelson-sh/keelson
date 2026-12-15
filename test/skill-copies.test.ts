// Skill copies through the writing commands (docs/spec/adapters.md#skills-folders):
// add, update and remove regenerate the copies in the same plan.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import {
  copyWithCatalog,
  filesIn,
  installed,
  run,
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
