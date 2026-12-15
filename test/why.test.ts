import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { installed, run, tree, write } from "./repo-helpers.ts";

describe("keelson why", () => {
  let repo = "";
  before(async () => {
    repo = await installed(["dev/example-pack"], { "README.md": "# Shop\n" });
    write(repo, ".agents/skills/example-skill/notes.md", "Ours.\n");
  });

  const cases: [label: string, path: string, owner: string][] = [
    ["a pack's file", ".agents/skills/example-skill/SKILL.md", "pack"],
    ["a pack's skill folder", ".agents/skills/example-skill", "pack"],
    ["the keelson file", ".agents/keelson/config.json", "keelson"],
    ["the lockfile", ".agents/keelson/lock.json", "keelson"],
    ["the runner", ".agents/keelson/runner.mjs", "keelson"],
    [".gitattributes, for its block", ".gitattributes", "keelson"],
    ["a project-owned file", "README.md", "project"],
    [
      "a file in a pack's skill folder that the lockfile does not list",
      ".agents/skills/example-skill/notes.md",
      "project",
    ],
    ["a path that does not exist", "docs/missing.md", "project"],
    ["a path given with ./", "./.agents/rules/example-rule.md", "pack"],
    ["a path given with \\", ".agents\\rules\\example-rule.md", "pack"],
  ];
  for (const [label, path, owner] of cases) {
    it(`answers for ${label}, as text and as data`, async (t) => {
      const files = tree(repo);
      const text = await run(repo, ["why", path]);
      const json = await run(repo, ["why", "--json", path]);
      assert.equal(text.code, 0, text.err);
      assert.equal(json.code, 0, json.err);
      assert.equal((JSON.parse(json.out) as { owner: string }).owner, owner);
      assert.deepEqual(tree(repo), files);
      t.assert.snapshot({
        text: text.out,
        json: JSON.parse(json.out) as unknown,
      });
    });
  }

  it("accepts an absolute path inside the repository", async () => {
    const result = await run(repo, [
      "why",
      "--json",
      join(repo, ".agents/rules/example-rule.md"),
    ]);
    assert.equal(result.code, 0, result.err);
    assert.equal((JSON.parse(result.out) as { owner: string }).owner, "pack");
  });

  for (const path of ["../outside.md", "/", ".", "a/../.."]) {
    it(`exits 2 for ${JSON.stringify(path)}, which is not inside the repository`, async () => {
      const result = await run(repo, ["why", path]);
      assert.equal(result.code, 2);
      assert.equal(result.out, "");
    });
  }

  it("exits 2 without a path", async () => {
    assert.equal((await run(repo, ["why"])).code, 2);
  });
});
