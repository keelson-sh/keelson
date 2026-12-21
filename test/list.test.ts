import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import { CLI_VERSION } from "../src/cli/version.ts";
import { validatePath } from "../src/validator/index.ts";
import { installed, root, run, setup, tree, write } from "./repo-helpers.ts";

/** Project-owned skills and rules: one of each that costs, one that does not. */
const OWN = {
  ".agents/skills/own-skill/SKILL.md":
    "---\nname: own-skill\ndescription: Drafts release notes from the merged changes.\n---\n\n# Notes\n",
  ".agents/skills/own-manual/SKILL.md":
    "---\nname: own-manual\ndescription: A checklist run by hand.\ndisable-model-invocation: true\n---\n",
  ".agents/rules/own-always.md":
    "---\ndescription: House style.\nalways: true\n---\n\nWrite short sentences.\n",
  ".agents/rules/own-scoped.md":
    '---\ndescription: API notes.\napplies-to: ["services/api/**"]\n---\n\nUse JSON.\n',
};

interface Listing {
  packs: { name: string; version: string; unverified: boolean }[];
  projectOwned: { skills: string[]; rules: string[] };
  passiveCost: {
    items: { name: string; pack: string | null; tokens: number }[];
    total: number;
    estimate: boolean;
  };
}

describe("keelson list", () => {
  it("shows packs, project-owned content and the passive cost, and writes nothing", async (t) => {
    const repo = await installed(["dev/example-pack", "dev/helper-pack"]);
    for (const [path, content] of Object.entries(OWN))
      write(repo, path, content);
    const before = tree(repo);
    const text = await run(repo, ["list"]);
    const json = await run(repo, ["list", "--json"]);
    assert.equal(text.code, 0, text.err);
    assert.equal(json.code, 0, json.err);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(text.out);
    t.assert.snapshot(json.out);

    const list = JSON.parse(json.out) as Listing;
    assert.deepEqual(
      list.packs.map((p) => [p.name, p.version, p.unverified]),
      [
        ["dev/example-pack", "1.0.0", true],
        ["dev/helper-pack", "2.1.0", true],
      ],
    );
    assert.deepEqual(list.projectOwned, {
      skills: [".agents/skills/own-manual/", ".agents/skills/own-skill/"],
      rules: [".agents/rules/own-always.md", ".agents/rules/own-scoped.md"],
    });
    // Manual skills and scoped rules cost nothing, so they are not listed.
    assert.deepEqual(
      list.passiveCost.items.map((item) => [item.name, item.pack]),
      [
        ["example-skill", "dev/example-pack"],
        ["helper-always", "dev/helper-pack"],
        ["own-skill", null],
        ["own-always", null],
      ],
    );
    // Each pack's share is what the validator reports for the pack.
    const validated = validatePath(
      join(root, "test/fixtures/source"),
      CLI_VERSION,
    ).packs;
    for (const pack of ["example-pack", "helper-pack"]) {
      const share = list.passiveCost.items
        .filter((item) => item.pack === `dev/${pack}`)
        .reduce((sum, item) => sum + item.tokens, 0);
      assert.equal(
        share,
        validated.find((p) => p.name === pack)?.passiveTokens,
        pack,
      );
    }
    assert.equal(
      list.passiveCost.total,
      list.passiveCost.items.reduce((sum, item) => sum + item.tokens, 0),
    );
    assert.equal(list.passiveCost.estimate, true);
  });

  it("labels an official pack as verified, and shows bundles and forks", async (t) => {
    const hash = "a".repeat(64);
    const commit = "b".repeat(40);
    const repo = setup({
      [CONFIG_PATH]: JSON.stringify({
        schema: 1,
        agents: [],
        sources: { official: "https://github.com/keelson-sh/keelson-catalog" },
      }),
      [LOCKFILE_PATH]: JSON.stringify({
        schema: 1,
        writtenBy: "keelson 0.0.0",
        agentTable: "2026-12-15",
        packs: {
          "official/grilling": { version: "1.2.0", commit, hash, files: {} },
          "acme/release-notes": { version: "0.1.0", commit, hash, files: {} },
        },
        bundles: { "official/starter": { version: "1.3.0", commit } },
        forks: {
          tdd: {
            from: "official/tdd",
            version: "1.1.0",
            commit,
            hash,
            files: {},
          },
        },
      }),
    });
    const text = await run(repo, ["list"]);
    assert.equal(text.code, 0, text.err);
    t.assert.snapshot(text.out);
    const list = JSON.parse((await run(repo, ["list", "--json"])).out) as {
      packs: { name: string; unverified: boolean }[];
    };
    assert.deepEqual(
      list.packs.map((p) => [p.name, p.unverified]),
      [
        ["acme/release-notes", true],
        ["official/grilling", false],
      ],
    );
  });

  it("says nothing is installed without a keelson file and lockfile", async (t) => {
    const repo = setup();
    const text = await run(repo, ["list"]);
    assert.equal(text.code, 0);
    assert.equal(text.out, "No packs are installed.\n");
    const json = await run(repo, ["list", "--json"]);
    assert.equal(json.code, 0);
    t.assert.snapshot(json.out);
  });

  it("exits 2 when given an argument", async () => {
    assert.equal((await run(setup(), ["list", "extra"])).code, 2);
  });
});
