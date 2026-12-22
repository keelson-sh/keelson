// A pack's skill or rule name that project-owned content already uses
// (ADR 0067): in a terminal, add and update ask per name whether to keep
// the project's content, the default, or replace it with the pack's; a run
// without questions keeps it. For two or more names add first asks one
// question, and `--collisions` answers every name without one (ADR 0107).
// Two packs sharing a name are still refused,
// and installing a forked pack again asks once whether to replace the fork.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  bundleFiles,
  release,
  rulePack,
  servedEnv,
  sourceRepository,
} from "./git-helpers.ts";
import {
  devConfig,
  installed,
  run,
  setup,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const SKILL = ".agents/skills/example-skill/SKILL.md";
const OURS =
  "---\nname: example-skill\ndescription: Our own example skill, used when writing examples.\n---\n\n# Ours\n";
const OUR_EXTRA = ".agents/skills/example-skill/notes/extra.md";
const RULE = ".agents/rules/example-rule.md";
const OUR_RULE =
  '---\ndescription: Our example rule. Read before editing examples.\napplies-to: ["**/examples/**"]\n---\n\nOurs.\n';

function lock(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

function config(repo: string): {
  packs?: string[];
  bundles?: Record<string, { declined?: string[] }>;
} {
  return JSON.parse(text(repo, CONFIG_PATH)) as ReturnType<typeof config>;
}

/** Checks verify finds nothing but packs installed from the local folder. */
async function verifies(repo: string): Promise<void> {
  const report = JSON.parse(
    (await run(repo, ["verify", "--json"])).out,
  ) as VerifyReport;
  assert.deepEqual(
    report.findings.filter((f) => f.rule !== "source-local-folder"),
    [],
  );
}

/** A pack in the catalog next to `repo`, with one rule, merged with `manifest`. */
function catalogPack(
  repo: string,
  name: string,
  manifest: Record<string, unknown> = {},
): void {
  const catalog = join(repo, "..", "catalog");
  write(
    catalog,
    `packs/${name}/pack.json`,
    json({
      schema: 1,
      name,
      version: "1.0.0",
      description: `A rule for ${name}.`,
      license: "MIT",
      rules: [`rules/${name}.md`],
      ...manifest,
    }),
  );
  write(
    catalog,
    `packs/${name}/rules/${name}.md`,
    `---\ndescription: Notes about ${name}. Read before editing ${name} files.\napplies-to: ["**/${name}/**"]\n---\n\nKeep ${name} notes short.\n`,
  );
}

/** A repository with the dev source and our own example-skill. */
function withOurSkill(files: Record<string, string> = {}): string {
  return setup({
    [CONFIG_PATH]: devConfig,
    [SKILL]: OURS,
    [OUR_EXTRA]: "Our notes.\n",
    ...files,
  });
}

describe("a pack name the project already uses", () => {
  it("is replaced in a terminal when the person says so, and verify passes", async (t) => {
    const repo = withOurSkill();
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [true, false, false, true],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.questions);
    t.assert.snapshot(result.out);
    assert.ok(lock(repo).packs["dev/example-pack"] !== undefined);
    assert.notEqual(text(repo, SKILL), OURS);
    assert.equal(existsSync(join(repo, OUR_EXTRA)), false);
    assert.equal(
      existsSync(join(repo, ".agents/skills/example-skill/notes")),
      false,
    );
    await verifies(repo);
  });

  it("is kept by default, and the pack is not installed, exiting 0", async (t) => {
    const repo = withOurSkill();
    const before = tree(repo);
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [false],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo), before);
  });

  it("is asked about once per pack when the first name is kept", async () => {
    const repo = withOurSkill({ [RULE]: OUR_RULE });
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [false],
      picked: ["each"],
    });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.questions.length, 2);
  });

  it("puts each choice in the --json report", async () => {
    const repo = withOurSkill({ [RULE]: OUR_RULE });
    const result = await run(repo, ["add", "--json", "dev/example-pack"], {
      answers: [true, true, false, false, true],
      picked: ["each"],
    });
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as { collisions: unknown };
    assert.deepEqual(report.collisions, [
      {
        pack: "dev/example-pack",
        kind: "skill",
        name: "example-skill",
        path: ".agents/skills/example-skill/",
        choice: "replace",
      },
      {
        pack: "dev/example-pack",
        kind: "rule",
        name: "example-rule",
        path: RULE,
        choice: "replace",
      },
    ]);
  });

  for (const [label, args, terminal] of [
    ["with --yes", ["add", "--yes", "dev/example-pack"], false],
    ["without a terminal", ["add", "dev/example-pack"], false],
    [
      "with --yes in a terminal, asking nothing",
      ["add", "--yes", "dev/example-pack"],
      true,
    ],
  ] as const) {
    it(`is kept ${label}: add names it, exits 1 and writes nothing`, async (t) => {
      const repo = withOurSkill();
      const before = tree(repo);
      const result = await run(
        repo,
        [...args],
        terminal ? { answers: [] } : {},
      );
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
      assert.deepEqual(tree(repo), before);
    });
  }

  it("is asked about once for two or more names: use all of the packs' replaces each without another question (ADR 0107)", async (t) => {
    const repo = withOurSkill({ [RULE]: OUR_RULE });
    const result = await run(repo, ["add", "--json", "dev/example-pack"], {
      answers: [false, false, true],
      picked: ["replace"],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.questions[0]);
    t.assert.snapshot(result.err);
    const report = JSON.parse(result.out) as {
      collisions: { name: string; choice: string }[];
    };
    assert.deepEqual(
      report.collisions.map(({ name, choice }) => [name, choice]),
      [
        ["example-skill", "replace"],
        ["example-rule", "replace"],
      ],
    );
    assert.notEqual(text(repo, SKILL), OURS);
    assert.notEqual(text(repo, RULE), OUR_RULE);
    await verifies(repo);
  });

  it("is asked about once for two or more names: keep all of mine installs nothing and asks nothing else", async () => {
    const repo = withOurSkill({ [RULE]: OUR_RULE });
    const before = tree(repo);
    const result = await run(repo, ["add", "dev/example-pack"], {
      picked: ["keep"],
    });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.questions.length, 1);
    assert.deepEqual(tree(repo), before);
  });

  it("is replaced without a terminal by --collisions replace, once --yes accepts the plan", async () => {
    const repo = withOurSkill({ [RULE]: OUR_RULE });
    const before = tree(repo);
    const shown = await run(repo, [
      "add",
      "--collisions",
      "replace",
      "dev/example-pack",
    ]);
    assert.equal(shown.code, 1);
    assert.match(shown.out, /delete +\.agents\/skills\/example-skill\/notes/);
    assert.deepEqual(tree(repo), before);

    const result = await run(repo, [
      "add",
      "--yes",
      "--collisions",
      "replace",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.ok(lock(repo).packs["dev/example-pack"] !== undefined);
    assert.notEqual(text(repo, SKILL), OURS);
    assert.notEqual(text(repo, RULE), OUR_RULE);
    await verifies(repo);
  });

  it("is kept by --collisions keep with no question, in a terminal too, and the pack is not installed", async () => {
    for (const terminal of [false, true]) {
      const repo = withOurSkill({ [RULE]: OUR_RULE });
      const before = tree(repo);
      const result = await run(
        repo,
        ["add", "--yes", "--collisions", "keep", "dev/example-pack"],
        terminal ? { answers: [] } : {},
      );
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, []);
      assert.deepEqual(tree(repo), before);
    }
  });

  it("refuses a --collisions value that is neither keep nor replace", async (t) => {
    const repo = withOurSkill();
    const before = tree(repo);
    const result = await run(repo, [
      "add",
      "--yes",
      "--collisions",
      "mine",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 2);
    t.assert.snapshot(result.err.split("\n")[0]);
    assert.deepEqual(tree(repo), before);
    const adopt = await run(repo, ["adopt", "--collisions", "mine"]);
    assert.equal(adopt.code, 2);
    assert.match(
      adopt.err,
      /^keelson adopt: --collisions takes keep or replace/,
    );
  });

  it("is still refused, with no question, when another pack uses it", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    const other = join(repo, "..", "other");
    write(
      other,
      "packs/other-pack/pack.json",
      json({
        schema: 1,
        name: "other-pack",
        version: "1.0.0",
        description: "Another example rule.",
        license: "MIT",
        rules: ["rules/example-rule.md"],
      }),
    );
    write(other, "packs/other-pack/rules/example-rule.md", OUR_RULE);
    assert.equal(
      (await run(repo, ["source", "add", "--yes", "other", "../other"])).code,
      0,
    );
    const before = tree(repo);
    const result = await run(repo, ["add", "other/other-pack"], {
      answers: [],
    });
    assert.equal(result.code, 1);
    assert.deepEqual(result.questions, []);
    t.assert.snapshot(result.err);
    assert.deepEqual(tree(repo), before);
  });

  it("kept for a required pack leaves out the pack that requires it", async (t) => {
    const repo = withOurSkill();
    catalogPack(repo, "needs-example", { requires: ["example-pack"] });
    const before = tree(repo);
    const result = await run(repo, ["add", "dev/needs-example"], {
      answers: [false],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo), before);
  });

  it("kept for a bundle member leaves it out and records it as declined", async (t) => {
    const repo = setup({
      [CONFIG_PATH]: devConfig,
      ".agents/rules/helper-always.md": OUR_RULE,
    });
    const result = await run(repo, ["add", "dev/starter"], {
      answers: [false, false, true],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.questions);
    assert.deepEqual(Object.keys(lock(repo).packs), ["dev/example-pack"]);
    assert.deepEqual(config(repo).bundles, {
      "dev/starter": { declined: ["dev/helper-pack"] },
    });
    assert.equal(text(repo, ".agents/rules/helper-always.md"), OUR_RULE);
  });
});

describe("a bundle pack that requires a pack kept out", () => {
  it("is left out of add and recorded as declined too, saying why", async (t) => {
    const repo = withOurSkill();
    catalogPack(repo, "needs-example", { requires: ["example-pack"] });
    write(
      join(repo, "..", "catalog"),
      "bundles/pair/bundle.json",
      json({
        schema: 1,
        name: "pair",
        version: "1.0.0",
        description: "A pack and the pack it requires.",
        packs: ["needs-example", "example-pack"],
      }),
    );
    const result = await run(repo, ["add", "dev/pair"], {
      answers: [false, true],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(config(repo).bundles, {
      "dev/pair": { declined: ["dev/needs-example", "dev/example-pack"] },
    });
    assert.equal(text(repo, SKILL), OURS);
  });

  it("is left out of update and recorded as declined too", async (t) => {
    const URL = "https://git.example.com/acme/packs.git";
    const repository = release(sourceRepository(), {
      ...rulePack("p1"),
      ...bundleFiles("basics", "1.0.0", ["p1"]),
    });
    const repo = setup({
      [CONFIG_PATH]: json({ schema: 1, agents: [], sources: { acme: URL } }),
    });
    const env = servedEnv({ [URL]: repository });
    const added = await run(repo, ["add", "--yes", "acme/basics"], {
      io: { env },
    });
    assert.equal(added.code, 0, added.err);
    write(repo, ".agents/rules/b.md", OUR_RULE);
    release(repository, {
      ...rulePack("a", { requires: ["b"] }),
      ...rulePack("b"),
      ...bundleFiles("basics", "1.1.0", ["p1", "a", "b"]),
    });
    const result = await run(repo, ["update"], {
      io: { env },
      answers: [true, true, false, true],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.questions);
    t.assert.snapshot(result.out);
    assert.deepEqual(config(repo).bundles, {
      "acme/basics": { declined: ["acme/a", "acme/b"] },
    });
    assert.deepEqual(Object.keys(lock(repo).packs), ["acme/p1"]);
    assert.equal(text(repo, ".agents/rules/b.md"), OUR_RULE);
  });
});

describe("installing a forked pack again", () => {
  async function forked(): Promise<string> {
    const repo = await installed(["dev/helper-pack"]);
    const result = await run(repo, ["fork", "--yes", "dev/helper-pack"]);
    assert.equal(result.code, 0, result.err);
    write(repo, ".agents/rules/helper-always.md", "Our own words.\n");
    write(repo, ".agents/skills/helper-skill/added.md", "Added.\n");
    return repo;
  }

  it("asks once, and replacing removes the fork's entry and the files the pack does not install, and verify passes", async (t) => {
    const repo = await forked();
    const result = await run(repo, ["add", "dev/helper-pack"], {
      answers: [true, true, true],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.questions);
    t.assert.snapshot(result.out);
    const after = lock(repo);
    assert.equal(after.forks, undefined);
    assert.ok(after.packs["dev/helper-pack"] !== undefined);
    assert.deepEqual(config(repo).packs, ["dev/helper-pack"]);
    assert.equal(
      existsSync(join(repo, ".agents/skills/helper-skill/added.md")),
      false,
    );
    assert.notEqual(
      text(repo, ".agents/rules/helper-always.md"),
      "Our own words.\n",
    );
    await verifies(repo);
  });

  it("keeps the fork by default, changing nothing", async () => {
    const repo = await forked();
    const before = tree(repo);
    const result = await run(repo, ["add", "dev/helper-pack"], {
      answers: [false],
    });
    assert.equal(result.code, 0, result.err);
    assert.equal(result.questions.length, 1);
    assert.deepEqual(tree(repo), before);
  });

  it("replaces only the shared name of a fork of another pack, which stays", async () => {
    const repo = await installed([]);
    const other = join(repo, "..", "other");
    write(
      other,
      "packs/review-pack/pack.json",
      json({
        schema: 1,
        name: "review-pack",
        version: "1.0.0",
        description: "A review rule and an example rule.",
        license: "MIT",
        rules: ["rules/review.md", "rules/example-rule.md"],
      }),
    );
    write(
      other,
      "packs/review-pack/rules/review.md",
      OUR_RULE.replace("Ours", "Review"),
    );
    write(other, "packs/review-pack/rules/example-rule.md", OUR_RULE);
    for (const args of [
      ["source", "add", "--yes", "other", "../other"],
      ["add", "--yes", "other/review-pack"],
      ["fork", "--yes", "other/review-pack"],
    ]) {
      const result = await run(repo, args);
      assert.equal(result.code, 0, result.err);
    }
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [true, false, false, true],
    });
    assert.equal(result.code, 0, result.err);
    const after = lock(repo);
    assert.deepEqual(Object.keys(after.forks?.["review-pack"]?.files ?? {}), [
      ".agents/rules/review.md",
    ]);
    assert.ok(after.packs["dev/example-pack"] !== undefined);
    await verifies(repo);
  });
});

describe("an update whose new version uses a name the project uses", () => {
  const URL = "https://git.example.com/acme/packs.git";
  const OURS_RULE = ".agents/rules/ours.md";
  const OURS_TEXT = "---\ndescription: Ours.\nalways: true\n---\n";

  async function behind(): Promise<{
    repo: string;
    env: Record<string, string>;
  }> {
    const repository = release(sourceRepository(), rulePack("drafts"));
    const repo = setup({
      [CONFIG_PATH]: json({ schema: 1, agents: [], sources: { acme: URL } }),
    });
    const env = servedEnv({ [URL]: repository });
    const added = await run(repo, ["add", "--yes", "acme/drafts"], {
      io: { env },
    });
    assert.equal(added.code, 0, added.err);
    write(repo, OURS_RULE, OURS_TEXT);
    const ours = rulePack("ours");
    release(repository, {
      ...rulePack("drafts", {
        version: "1.1.0",
        rules: ["rules/drafts.md", "rules/ours.md"],
      }),
      "packs/drafts/rules/ours.md": ours["packs/ours/rules/ours.md"] as string,
    });
    return { repo, env };
  }

  it("replaces the project's content after a yes in a terminal", async (t) => {
    const { repo, env } = await behind();
    const result = await run(repo, ["update"], {
      io: { env },
      answers: [true, true],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.questions);
    assert.equal(lock(repo).packs["acme/drafts"]?.version, "1.1.0");
    assert.notEqual(text(repo, OURS_RULE), OURS_TEXT);
    await verifies(repo);
  });

  it("keeps the pack at its version after a keep, which is a decision and exits 0", async (t) => {
    const { repo, env } = await behind();
    const result = await run(repo, ["update"], {
      io: { env },
      answers: [false],
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.equal(lock(repo).packs["acme/drafts"]?.version, "1.0.0");
    assert.equal(text(repo, OURS_RULE), OURS_TEXT);
  });
});
