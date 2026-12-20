// The first done criterion of roadmap stage 9, "All known agents, and
// publishing" (docs/roadmap.md):
//
//   Fixtures for skills and the entry pointer pass on every seeded row.
//
// test/stage-4.test.ts installs the sample pack for each row of the agent
// table, seeded rows included, compares the files with
// test/fixtures/adapters/expected/<id>/ byte for byte, and checks that
// both `keelson verify` and the runner's verify pass. This test checks
// that each seeded row's fixture holds what a seeded row gets (ADR 0013,
// ADR 0080), and nothing more:
//
// - the skill copies: none when the row reads `.agents/skills`, else a
//   copy of every skill file in the one folder the row reads that keelson
//   chooses;
// - the entry pointer: the sentence in the row's first entry file when the
//   row has a pointer, and no file when it does not;
// - no native rule copy, MCP file or hook file.
//
// It covers every seeded row of the table, so a new row is covered as soon
// as its fixture is generated.
//
// The rest of stage 9 (the README's positioning, the npm name and the first
// publish, `npx @keelson-sh/keelson` on clean machines) is not shown by
// tests.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { SENTENCE_POINTER } from "../src/formats/entry-block.ts";
import { SKILLS_FOLDER } from "../src/formats/install-paths.ts";
import { skillFolders } from "../src/runner/skill-copy-plan.ts";
import { root } from "./repo-helpers.ts";

const FIXTURES = join(root, "test/fixtures/adapters");
const SKILLS = join(FIXTURES, "source/packs/sample-pack/skills");

/** Every file under `folder`, by path relative to it with `/`. */
function filesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(folder.length + 1)
        .replaceAll("\\", "/"),
    )
    .sort();
}

const seeded = SHIPPED_TABLE.agents.filter((row) => row.state === "seeded");
const sampleSkills = filesUnder(SKILLS);

describe("stage 9 done criteria", () => {
  describe("1. fixtures for skills and the entry pointer pass on every seeded row", () => {
    it("has seeded rows", () => {
      assert.ok(seeded.length > 0);
    });

    for (const row of seeded) {
      it(`${row.id}: expected/${row.id}/ holds its skill copies and its pointer, and nothing else`, () => {
        const folder = join(FIXTURES, "expected", row.id);
        const files = filesUnder(folder);

        const second = skillFolders([row], SHIPPED_TABLE).filter(
          (path) => path !== SKILLS_FOLDER,
        );
        if (row.skills.reads.includes(SKILLS_FOLDER)) {
          assert.deepEqual(second, []);
        } else {
          assert.equal(second.length, 1);
          assert.ok(row.skills.reads.includes(second[0] as string));
        }
        const copies = second.flatMap((path) =>
          sampleSkills.map((file) => `${path}/${file}`),
        );
        for (const copy of copies) {
          const original = copy.slice(copy.indexOf("/skills/") + 8);
          assert.ok(
            readFileSync(join(folder, copy)).equals(
              readFileSync(join(SKILLS, original)),
            ),
            copy,
          );
        }

        const pointer =
          row.entry?.pointer === undefined ? [] : [row.entry.reads[0]];
        for (const path of pointer) {
          assert.equal(row.entry?.pointer, "sentence");
          assert.equal(
            readFileSync(join(folder, path as string), "utf8"),
            `${SENTENCE_POINTER}\n`,
          );
        }

        assert.deepEqual(
          files,
          [".gitattributes", "AGENTS.md", ...pointer, ...copies].sort(),
        );
      });
    }
  });
});
