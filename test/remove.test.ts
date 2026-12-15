import assert from "node:assert/strict";
import { chmodSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CLI_WRITTEN_BY } from "../src/cli/version.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import { hashFiles } from "../src/hash/content-hash.ts";
import {
  devConfig,
  installed,
  root,
  run,
  setup,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const RUNNER = readFileSync(join(root, "dist/runner/runner.mjs"));
const BEGIN = "# keelson:begin — generated, edit outside this block";
const END = "# keelson:end";

/** Project-owned content that no command may touch. */
const OWN = {
  "README.md": "# Shop\n",
  ".gitattributes": "*.png binary\r\n# team settings\r\n",
  ".agents/skills/own-skill/SKILL.md":
    "---\nname: own-skill\ndescription: Our own skill.\n---\n",
  ".agents/rules/own-rule.md": "---\ndescription: Ours.\nalways: true\n---\n",
};

/** The block for these installed paths and the runner, sorted. */
function blockFor(...paths: string[]): string {
  const lines = [".agents/keelson/runner.mjs", ...paths]
    .sort()
    .map((path) => `${path} text eol=lf`);
  return [BEGIN, ...lines, END].join("\n");
}

const EXAMPLE_FILES = [
  ".agents/rules/example-rule.md",
  ".agents/skills/example-skill/SKILL.md",
  ".agents/skills/example-skill/reference.md",
];

const HELPER_FILES = [
  ".agents/keelson/checks/helper-pack/has-readme.mjs",
  ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs",
  ".agents/rules/helper-always.md",
  ".agents/skills/helper-skill/SKILL.md",
  ".agents/skills/helper-skill/agents/openai.yaml",
];

/** keelson's own files, which remove rewrites. */
const KEELSON_FILES = new Set([
  CONFIG_PATH,
  LOCKFILE_PATH,
  ".agents/keelson/runner.mjs",
  ".gitattributes",
]);

/** The entries of `before` that are not keelson's files or under `removed`. */
function others(
  before: ReadonlyMap<string, string>,
  removed: readonly string[],
): Map<string, string> {
  return new Map(
    [...before].filter(
      ([path]) =>
        !KEELSON_FILES.has(path) &&
        !removed.some((gone) => path === gone || path.startsWith(gone)),
    ),
  );
}

describe("keelson remove", () => {
  it("deletes the pack's files and emptied folders and rewrites keelson's files", async (t) => {
    const repo = await installed(["dev/example-pack"], OWN);
    const before = tree(repo);
    const result = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);

    const removed = [...EXAMPLE_FILES, ".agents/skills/example-skill/"];
    const after = tree(repo);
    for (const path of removed) assert.equal(after.has(path), false, path);
    assert.deepEqual(others(after, []), others(before, removed));

    assert.equal(text(repo, CONFIG_PATH), devConfig);
    const block = blockFor();
    assert.equal(
      text(repo, ".gitattributes"),
      `${OWN[".gitattributes"]}${block}\n`,
    );
    const expected = {
      schema: 1,
      writtenBy: CLI_WRITTEN_BY,
      agentTable: "2026-12-15",
      packs: {},
      adapters: {
        ".agents/keelson/runner.mjs": hashFiles([
          { path: "runner.mjs", content: RUNNER },
        ]),
        ".gitattributes#keelson": hashFiles([
          { path: ".gitattributes", content: block },
        ]),
      },
    };
    assert.equal(
      text(repo, LOCKFILE_PATH),
      `${JSON.stringify(expected, null, 2)}\n`,
    );
  });

  it("keeps the other pack's files and lines when one of two is removed", async () => {
    const repo = await installed(["dev/example-pack", "dev/helper-pack"], OWN);
    const before = tree(repo);
    const result = await run(repo, ["remove", "--yes", "dev/helper-pack"]);
    assert.equal(result.code, 0, result.err);

    const removed = [
      ...HELPER_FILES,
      ".agents/keelson/checks/helper-pack/",
      ".agents/keelson/hooks/helper-pack/",
      ".agents/skills/helper-skill/",
    ];
    const after = tree(repo);
    for (const path of removed) assert.equal(after.has(path), false, path);
    assert.deepEqual(others(after, []), others(before, removed));
    for (const path of EXAMPLE_FILES) assert.ok(after.has(path), path);

    const config = JSON.parse(text(repo, CONFIG_PATH)) as { packs: string[] };
    assert.deepEqual(config.packs, ["dev/example-pack"]);
    assert.equal(
      text(repo, ".gitattributes"),
      `${OWN[".gitattributes"]}${blockFor(...EXAMPLE_FILES)}\n`,
    );
    const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
      packs: Record<string, unknown>;
    };
    assert.deepEqual(Object.keys(lock.packs), ["dev/example-pack"]);
  });

  it("removes the pack from pinned too", async () => {
    const repo = await installed(["dev/example-pack"]);
    const config = JSON.parse(text(repo, CONFIG_PATH)) as object;
    writeFileSync(
      join(repo, CONFIG_PATH),
      JSON.stringify({ ...config, pinned: { "dev/example-pack": "1.0.0" } }),
    );
    const result = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(text(repo, CONFIG_PATH), devConfig);
  });

  it("refuses an edited file, names it, and writes nothing", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    writeFileSync(
      join(repo, ".agents/skills/example-skill/reference.md"),
      "edited\n",
    );
    const before = tree(repo);
    const result = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 1);
    assert.equal(result.out, "");
    assert.match(result.err, /\.agents\/skills\/example-skill\/reference\.md/);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.err);
  });

  it("goes ahead when a locked file is already missing", async () => {
    const repo = await installed(["dev/example-pack"]);
    unlinkSync(join(repo, ".agents/skills/example-skill/reference.md"));
    const result = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(tree(repo).has(".agents/skills/example-skill/"), false);
  });

  it("keeps a file added by hand in the pack's skill folder, with its folder, and says so", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    write(repo, ".agents/skills/example-skill/notes/ours.md", "Ours.\n");
    const result = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    const after = tree(repo);
    assert.ok(after.has(".agents/skills/example-skill/notes/ours.md"));
    assert.equal(after.has(".agents/skills/example-skill/SKILL.md"), false);
    t.assert.snapshot(result.out);
  });

  it("shows the plan and writes nothing without a terminal and without --yes", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    const before = tree(repo);
    const result = await run(repo, ["remove", "dev/example-pack"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result);
  });

  it("leaves everything as it was, removed folders included, when a write fails part-way", async (t) => {
    if (process.platform === "win32" || process.getuid?.() === 0) {
      t.skip("needs a folder that refuses new files");
      return;
    }
    const repo = await installed(["dev/example-pack", "dev/helper-pack"]);
    // With the runner missing, the plan creates it in a folder that refuses
    // new files, after every delete, folder removal and the keelson file.
    unlinkSync(join(repo, ".agents/keelson/runner.mjs"));
    const keelson = join(repo, ".agents/keelson");
    const before = tree(repo);
    chmodSync(keelson, 0o555);
    let result;
    try {
      result = await run(repo, ["remove", "--yes", "dev/helper-pack"]);
    } finally {
      chmodSync(keelson, 0o755);
    }
    assert.equal(result.code, 1);
    assert.match(result.err, /runner\.mjs/);
    assert.deepEqual(tree(repo), before);
  });

  it("refuses a pack that came through a bundle", async () => {
    const repo = await installed(["dev/example-pack"]);
    const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
      packs: Record<string, object>;
    };
    lock.packs["dev/example-pack"] = {
      ...lock.packs["dev/example-pack"],
      via: "dev/starter",
    };
    writeFileSync(join(repo, LOCKFILE_PATH), JSON.stringify(lock));
    const before = tree(repo);
    const result = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 1);
    assert.match(result.err, /dev\/starter/);
    assert.deepEqual(tree(repo), before);
  });

  describe("a pack another installed pack requires", () => {
    /** example-pack, made to require helper-pack, added with both packs. */
    async function requiring(): Promise<string> {
      const repo = setup({ [CONFIG_PATH]: devConfig });
      const manifest = join(repo, "../catalog/packs/example-pack/pack.json");
      const data = JSON.parse(readFileSync(manifest, "utf8")) as object;
      writeFileSync(
        manifest,
        JSON.stringify({ ...data, requires: ["helper-pack"] }),
      );
      const added = await run(repo, ["add", "dev/example-pack"], {
        answers: [true, true],
      });
      assert.equal(added.code, 0, added.err);
      return repo;
    }

    it("is refused, naming the dependant, and nothing is written", async (t) => {
      const repo = await requiring();
      const before = tree(repo);
      const result = await run(repo, ["remove", "--yes", "dev/helper-pack"]);
      assert.equal(result.code, 1);
      assert.equal(result.out, "");
      assert.match(result.err, /dev\/example-pack/);
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(result.err);
    });

    it("stays installed when the dependant is removed, and can be removed after it", async () => {
      const repo = await requiring();
      const first = await run(repo, ["remove", "--yes", "dev/example-pack"]);
      assert.equal(first.code, 0, first.err);
      const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
        packs: Record<string, unknown>;
      };
      assert.deepEqual(Object.keys(lock.packs), ["dev/helper-pack"]);
      const config = JSON.parse(text(repo, CONFIG_PATH)) as { packs: string[] };
      assert.deepEqual(config.packs, ["dev/helper-pack"]);
      const second = await run(repo, ["remove", "--yes", "dev/helper-pack"]);
      assert.equal(second.code, 0, second.err);
    });
  });

  describe("refuses, exits 1 and writes nothing for", () => {
    const cases: [string, string, Record<string, string>][] = [
      ["a repository without keelson's files", "dev/example-pack", {}],
      [
        "a pack that is not installed",
        "dev/example-pack",
        { [CONFIG_PATH]: devConfig },
      ],
      [
        "a subscribed bundle",
        "dev/starter",
        {
          [CONFIG_PATH]: JSON.stringify({
            schema: 1,
            agents: [],
            sources: { dev: "../catalog" },
            bundles: { "dev/starter": {} },
          }),
        },
      ],
    ];
    for (const [label, name, files] of cases) {
      it(label, async (t) => {
        const repo = setup(files);
        const before = tree(repo);
        const result = await run(repo, ["remove", "--yes", name]);
        assert.equal(result.code, 1);
        assert.equal(result.out, "");
        assert.deepEqual(tree(repo), before);
        t.assert.snapshot(result.err);
      });
    }
  });

  for (const args of [["remove"], ["remove", "example-pack"]]) {
    it(`exits 2 for ${JSON.stringify(args.slice(1))}`, async () => {
      const result = await run(setup(), args);
      assert.equal(result.code, 2);
    });
  }
});
