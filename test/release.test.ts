// `keelson release` in source repositories built at run time: the tags it
// creates, the version rules, the refusals, the plan without a terminal,
// `--json`, and a release that `keelson add` then installs. The failing
// cases of the version rules live here, not under test/fixtures/invalid/,
// because they need tags in a git repository.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import { comparedTag } from "../src/validator/version-checks.ts";
import {
  bundleFiles,
  FIXTURE_SOURCE,
  git,
  rulePack,
  servedEnv,
  shallowClone,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { run, setup, tempDir, text, type Run } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";

/** Runs keelson release in `folder` with git's test environment. */
function release(
  folder: string,
  args: readonly string[] = ["--yes"],
  answers?: boolean[],
): Promise<Run> {
  return run(folder, ["release", ...args], {
    ...(answers === undefined ? {} : { answers }),
    io: { env: servedEnv({}) },
  });
}

/** The keelson tags of the repository at `folder`, sorted. */
function tags(folder: string): string[] {
  const listed = git(folder, ["tag", "--list", "keelson/*"]);
  return listed === "" ? [] : listed.split("\n").sort();
}

/** `text` with each commit of `commits` replaced by its name, such as `<head>`. */
function named(
  text: string,
  commits: Readonly<Record<string, string>>,
): string {
  let out = text;
  for (const [name, commit] of Object.entries(commits))
    out = out.split(commit).join(name);
  return out;
}

/** The rule ids of the findings a failed `--json` run reports. */
function ruleIds(result: Run): string[] {
  const report = JSON.parse(result.out) as {
    validation: { findings: { rule: string }[] };
  };
  return report.validation.findings.map((finding) => finding.rule);
}

/** The JSON text of `value`, as a source holds a manifest. */
function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Reads the JSON file at `path` in the working repository. */
function readJson(
  repository: SourceRepository,
  path: string,
): Record<string, unknown> {
  return JSON.parse(
    readFileSync(join(repository.work, path), "utf8"),
  ) as Record<string, unknown>;
}

/** Merges `changes` into the JSON file at `path` in the working repository. */
function edit(
  repository: SourceRepository,
  path: string,
  changes: Record<string, unknown>,
): void {
  repository.write({
    [path]: json({ ...readJson(repository, path), ...changes }),
  });
}

/**
 * A source with two packs and a bundle, copied from the fixture source
 * (example-pack 1.0.0, helper-pack 2.1.0, the bundle starter 1.0.0),
 * committed and never tagged.
 */
function fixtureSource(): SourceRepository {
  const repository = sourceRepository()
    .copy(join(FIXTURE_SOURCE, "keelson-source.json"), "keelson-source.json")
    .copy(join(FIXTURE_SOURCE, "packs/example-pack"), "packs/example-pack")
    .copy(join(FIXTURE_SOURCE, "packs/helper-pack"), "packs/helper-pack")
    .copy(join(FIXTURE_SOURCE, "bundles/starter"), "bundles/starter");
  repository.commit("Add two packs and a bundle");
  return repository;
}

/** The files of an `auto` skill, under `skills/<name>/` of a pack. */
function autoSkill(name: string, description: string): Record<string, string> {
  return {
    [`skills/${name}/SKILL.md`]: `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\nFollow the steps in order.\n`,
  };
}

/** The files of a `manual` skill, with every agent's manual marker. */
function manualSkill(
  name: string,
  description: string,
): Record<string, string> {
  return {
    [`skills/${name}/SKILL.md`]: `---\nname: ${name}\ndescription: ${description}\ndisable-model-invocation: true\nmetadata:\n  opencode/autoinvoke: false\n---\n\n# ${name}\n\nGo through the list by hand.\n`,
    [`skills/${name}/agents/openai.yaml`]:
      "policy:\n  allow_implicit_invocation: false\n",
  };
}

const PLAN_STEPS =
  "Plans a small change as numbered steps before any file is edited.";
const REVIEW_LIST =
  "A checklist the user runs by hand before asking for a review.";

/** Files under `packs/tools/`, from paths inside the pack. */
function inTools(
  files: Record<string, string | null>,
): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [
      `packs/tools/${path}`,
      content,
    ]),
  );
}

/** The tools pack's manifest at 1.0.0. */
const TOOLS = {
  schema: 1,
  name: "tools",
  version: "1.0.0",
  description:
    "Planning and review skills, a rule, a hook, a check and an MCP entry.",
  license: "MIT",
  skills: [
    { name: "plan-steps", invocation: "auto" },
    { name: "review-list", invocation: "manual" },
  ],
  rules: ["rules/tools.md"],
  hooks: [
    { id: "guard", event: "before-shell-command", module: "hooks/guard.mjs" },
  ],
  mcp: [
    {
      name: "docs-server",
      command: "node",
      args: ["node_modules/docs-server/cli.js"],
    },
  ],
  checks: [
    {
      id: "has-notes",
      script: "checks/has-notes.mjs",
      description: "The repository has a notes file.",
    },
  ],
};

/**
 * A source with the pack tools (two skills, a rule, a hook, a check and an
 * MCP entry), the pack notes, and the bundle kit listing both, released by
 * keelson release at 1.0.0 each.
 */
async function toolsSource(): Promise<SourceRepository> {
  const repository = sourceRepository().write({
    ...inTools({
      "pack.json": json(TOOLS),
      ...autoSkill("plan-steps", PLAN_STEPS),
      "skills/plan-steps/template.md": "1. The first step.\n",
      ...manualSkill("review-list", REVIEW_LIST),
      "rules/tools.md":
        '---\ndescription: Tool notes. Read before editing tool files.\napplies-to: ["tools/**"]\n---\n\nKeep tool notes short.\n',
      "hooks/guard.mjs":
        'export default function guard() {\n  return { decision: "allow" };\n}\n',
      "checks/has-notes.mjs":
        "export default function hasNotes() {\n  return [];\n}\n",
    }),
    ...rulePack("notes"),
    ...bundleFiles("kit", "1.0.0", ["tools", "notes"]),
  });
  repository.commit("Add tools, notes and kit");
  const result = await release(repository.work);
  assert.equal(result.code, 0, result.out + result.err);
  return repository;
}

describe("keelson release", () => {
  it("tags each pack and bundle of a source never tagged at HEAD, then has nothing to release", async (t) => {
    const repository = fixtureSource();
    const head = repository.commitOf("HEAD");
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(tags(repository.work), [
      "keelson/example-pack/v1.0.0",
      "keelson/helper-pack/v2.1.0",
      "keelson/starter/v1.0.0",
    ]);
    for (const tag of tags(repository.work))
      assert.equal(repository.commitOf(tag), head);
    // Lightweight tags: each ref names the commit itself.
    assert.equal(
      git(repository.work, [
        "cat-file",
        "-t",
        "refs/tags/keelson/starter/v1.0.0",
      ]),
      "commit",
    );
    t.assert.snapshot(named(result.out, { "<head>": head }));

    const again = await release(repository.work);
    assert.equal(again.code, 0, again.err);
    t.assert.snapshot(again.out);
    assert.equal(tags(repository.work).length, 3);
  });

  it("tags a version whose lower tag points at a commit that holds no source", async () => {
    const repository = sourceRepository().write({ "README.md": "Soon.\n" });
    repository.commit("Start");
    repository.tag("example-pack", "0.9.0");
    repository.copy(
      join(FIXTURE_SOURCE, "packs/example-pack"),
      "packs/example-pack",
    );
    edit(repository, "packs/example-pack/pack.json", { suggests: undefined });
    repository.write({
      "packs/example-pack/skills/example-skill/SKILL.md":
        "---\nname: example-skill\ndescription: Plans a small change as numbered steps before any file is edited.\n---\n\n# Example skill\n\n1. Read the domain terms in `docs.glossary` and use them in the plan.\n2. Run the project's test command (`commands.test`) and read the output.\n3. If the project has a lint command (`commands.lint`), run it as well.\n\nThe format of a good plan is in [the reference](reference.md).\n",
    });
    repository.commit();
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.out + result.err);
    assert.ok(tags(repository.work).includes("keelson/example-pack/v1.0.0"));
  });

  it("reads annotated tags as the commits they point at", async () => {
    const repository = fixtureSource()
      .tag("example-pack", "1.0.0", { annotated: true })
      .tag("helper-pack", "2.1.0", { annotated: true })
      .tag("starter", "1.0.0", { annotated: true });
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /Nothing to release/);
  });

  it("tags only the pack whose patch version was raised with a wording change", async () => {
    const repository = fixtureSource();
    assert.equal((await release(repository.work)).code, 0);
    repository.write({
      "packs/example-pack/rules/example-rule.md":
        '---\ndescription: Planning notes. Read before writing a plan file.\napplies-to: ["**/PLAN.md"]\n---\n\nKeep plans brief. Link back to [the example skill](../skills/example-skill/SKILL.md).\n',
    });
    edit(repository, "packs/example-pack/pack.json", { version: "1.0.1" });
    const head = repository.commit();
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(tags(repository.work), [
      "keelson/example-pack/v1.0.0",
      "keelson/example-pack/v1.0.1",
      "keelson/helper-pack/v2.1.0",
      "keelson/starter/v1.0.0",
    ]);
    assert.equal(repository.commitOf("keelson/example-pack/v1.0.1"), head);
  });

  it("tags a raised version whose content is unchanged", async () => {
    const repository = fixtureSource();
    assert.equal((await release(repository.work)).code, 0);
    edit(repository, "packs/helper-pack/pack.json", { version: "2.2.0" });
    edit(repository, "bundles/starter/bundle.json", { version: "2.0.0" });
    repository.commit();
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.err);
    assert.ok(tags(repository.work).includes("keelson/helper-pack/v2.2.0"));
    assert.ok(tags(repository.work).includes("keelson/starter/v2.0.0"));
  });

  describe("fails version-not-raised, and creates no tag, when the content changed and the version did not", () => {
    const cases: Record<string, (repository: SourceRepository) => void> = {
      "a file the pack installs": (repository) =>
        repository.write({
          "packs/helper-pack/rules/helper-always.md":
            "---\ndescription: Writing style for every answer.\nalways: true\n---\n\nAnswer in short, plain sentences, one idea each.\n",
        }),
      "the manifest alone": (repository) => {
        edit(repository, "packs/helper-pack/pack.json", {
          description:
            "A manual checklist, an always rule, a hook, a check and an MCP entry.",
        });
      },
      "a bundle": (repository) => {
        edit(repository, "bundles/starter/bundle.json", {
          description: "The two example packs together.",
        });
      },
    };
    for (const [change, apply] of Object.entries(cases)) {
      it(change, async (t) => {
        const repository = fixtureSource();
        assert.equal((await release(repository.work)).code, 0);
        apply(repository);
        repository.commit();
        const before = tags(repository.work);
        const result = await release(repository.work);
        assert.equal(result.code, 1, result.err);
        assert.deepEqual(tags(repository.work), before);
        const data = await release(repository.work, ["--yes", "--json"]);
        assert.equal(data.code, 1);
        assert.deepEqual(ruleIds(data), ["version-not-raised"]);
        t.assert.snapshot(
          named(result.out + result.err, {
            "<head>": repository.commitOf("HEAD"),
          }),
        );
      });
    }
  });

  describe("a change that needs a major version", () => {
    const cases: Record<
      string,
      {
        item: string;
        file: string;
        apply: (repository: SourceRepository) => void;
      }
    > = {
      "removing a skill": {
        item: "tools",
        file: "packs/tools/pack.json",
        apply: (repository) => {
          repository.write(inTools({ "skills/review-list": null }));
          edit(repository, "packs/tools/pack.json", {
            skills: [{ name: "plan-steps", invocation: "auto" }],
          });
        },
      },
      "removing an installed file": {
        item: "tools",
        file: "packs/tools/pack.json",
        apply: (repository) =>
          repository.write(inTools({ "skills/plan-steps/template.md": null })),
      },
      "adding a hook": {
        item: "tools",
        file: "packs/tools/pack.json",
        apply: (repository) => {
          repository.write(
            inTools({
              "hooks/second.mjs":
                'export default function second() {\n  return { decision: "allow" };\n}\n',
            }),
          );
          edit(repository, "packs/tools/pack.json", {
            hooks: [
              ...TOOLS.hooks,
              {
                id: "second",
                event: "before-shell-command",
                module: "hooks/second.mjs",
              },
            ],
          });
        },
      },
      "adding an auto skill": {
        item: "tools",
        file: "packs/tools/pack.json",
        apply: (repository) => {
          repository.write(
            inTools(
              autoSkill(
                "write-notes",
                "Writes release notes from merged pull requests in plain sentences.",
              ),
            ),
          );
          edit(repository, "packs/tools/pack.json", {
            skills: [
              ...TOOLS.skills,
              { name: "write-notes", invocation: "auto" },
            ],
          });
        },
      },
      "turning a manual skill auto": {
        item: "tools",
        file: "packs/tools/pack.json",
        apply: (repository) => {
          repository.write(
            inTools({
              "skills/review-list": null,
              ...autoSkill("review-list", REVIEW_LIST),
            }),
          );
          edit(repository, "packs/tools/pack.json", {
            skills: [
              { name: "plan-steps", invocation: "auto" },
              { name: "review-list", invocation: "auto" },
            ],
          });
        },
      },
      "removing a pack from a bundle": {
        item: "kit",
        file: "bundles/kit/bundle.json",
        apply: (repository) => {
          edit(repository, "bundles/kit/bundle.json", { packs: ["tools"] });
        },
      },
    };
    for (const [change, { item, file, apply }] of Object.entries(cases)) {
      it(`${change} fails major-not-raised under a minor bump, and is tagged under a major bump`, async () => {
        const repository = await toolsSource();
        apply(repository);
        edit(repository, file, { version: "1.1.0" });
        repository.commit();
        const before = tags(repository.work);
        const minor = await release(repository.work, ["--yes", "--json"]);
        assert.equal(minor.code, 1, minor.err);
        assert.deepEqual(ruleIds(minor), ["major-not-raised"]);
        assert.deepEqual(tags(repository.work), before);

        edit(repository, file, { version: "2.0.0" });
        repository.commit();
        const major = await release(repository.work);
        assert.equal(major.code, 0, major.out + major.err);
        assert.deepEqual(
          tags(repository.work),
          [...before, `keelson/${item}/v2.0.0`].sort(),
        );
      });
    }

    it("below 1.0.0, takes a raised second number as the major version: 0.1.1 fails, 0.2.0 is tagged (ADR 0097)", async () => {
      const repository = sourceRepository().write({
        ...rulePack("notes"),
        ...rulePack("extra"),
        ...bundleFiles("kit", "0.1.0", ["notes", "extra"]),
      });
      repository.commit("Add notes, extra and kit");
      const first = await release(repository.work);
      assert.equal(first.code, 0, first.out + first.err);
      edit(repository, "bundles/kit/bundle.json", {
        packs: ["notes"],
        version: "0.1.1",
      });
      repository.commit();
      const before = tags(repository.work);
      const patch = await release(repository.work, ["--yes", "--json"]);
      assert.equal(patch.code, 1, patch.err);
      assert.deepEqual(ruleIds(patch), ["major-not-raised"]);
      assert.deepEqual(tags(repository.work), before);

      edit(repository, "bundles/kit/bundle.json", { version: "0.2.0" });
      repository.commit();
      const raised = await release(repository.work);
      assert.equal(raised.code, 0, raised.out + raised.err);
      assert.deepEqual(
        tags(repository.work),
        [...before, "keelson/kit/v0.2.0"].sort(),
      );
    });

    it("names each change it found", async (t) => {
      const repository = await toolsSource();
      repository.write(
        inTools({
          "rules/tools.md": null,
          "hooks/guard.mjs": null,
          "checks/has-notes.mjs": null,
        }),
      );
      edit(repository, "packs/tools/pack.json", {
        version: "1.1.0",
        rules: undefined,
        hooks: undefined,
        checks: undefined,
        mcp: [
          {
            name: "search-server",
            command: "node",
            args: ["node_modules/search-server/cli.js"],
          },
        ],
      });
      repository.commit();
      const result = await release(repository.work);
      assert.equal(result.code, 1, result.err);
      t.assert.snapshot(result.out + result.err);
    });

    it("is not checked for a minor-level change under a minor bump", async () => {
      const repository = await toolsSource();
      repository.write(
        inTools(
          manualSkill(
            "draft-list",
            "A list the user fills in by hand before a release.",
          ),
        ),
      );
      edit(repository, "packs/tools/pack.json", {
        version: "1.1.0",
        skills: [...TOOLS.skills, { name: "draft-list", invocation: "manual" }],
      });
      repository.commit();
      const result = await release(repository.work);
      assert.equal(result.code, 0, result.out + result.err);
      assert.ok(tags(repository.work).includes("keelson/tools/v1.1.0"));
    });
  });

  it("compares a 1.x fix after 2.0.0 with the highest 1.x tag, not 2.0.0", async () => {
    const repository = await toolsSource();
    // 2.0.0 removes the auto skill plan-steps.
    repository.write(inTools({ "skills/plan-steps": null }));
    edit(repository, "packs/tools/pack.json", {
      version: "2.0.0",
      skills: [{ name: "review-list", invocation: "manual" }],
    });
    repository.commit();
    assert.equal((await release(repository.work)).code, 0);
    // A 1.0.1 fix on a branch from 1.0.0 keeps plan-steps: compared with 2.0.0 it
    // would add an auto skill.
    git(repository.work, [
      "checkout",
      "-q",
      "-b",
      "one-x",
      "keelson/tools/v1.0.0",
    ]);
    repository.write(
      inTools({
        "skills/plan-steps/template.md": "1. The first small step.\n",
      }),
    );
    edit(repository, "packs/tools/pack.json", { version: "1.0.1" });
    repository.commit();
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.out + result.err);
    assert.ok(tags(repository.work).includes("keelson/tools/v1.0.1"));
  });

  it("compares with the tag of the version itself, else the highest lower one", () => {
    const tagged = [
      { version: "1.0.0", commit: "a" },
      { version: "1.1.0", commit: "b" },
      { version: "2.0.0", commit: "c" },
    ];
    assert.deepEqual(comparedTag("1.1.0", tagged), {
      tag: tagged[1],
      same: true,
    });
    assert.deepEqual(comparedTag("1.1.1", tagged), {
      tag: tagged[1],
      same: false,
    });
    assert.deepEqual(comparedTag("2.0.0-rc.1", tagged), {
      tag: tagged[1],
      same: false,
    });
    assert.equal(comparedTag("0.9.0", tagged), undefined);
  });

  describe("stops on a validation error, with --strict, and creates no tag", () => {
    it("an error of the full validator", async (t) => {
      const repository = fixtureSource().write({
        "packs/helper-pack/notes.txt": "Not listed.\n",
      });
      repository.commit();
      const result = await release(repository.work);
      assert.equal(result.code, 1, result.err);
      assert.deepEqual(tags(repository.work), []);
      t.assert.snapshot(result.out + result.err);
    });

    it("an unacknowledged trigger overlap", async () => {
      const repository = sourceRepository().write({
        "packs/twins/pack.json": json({
          schema: 1,
          name: "twins",
          version: "1.0.0",
          description: "Two skills with the same trigger.",
          license: "MIT",
          skills: [
            { name: "plan-one", invocation: "auto" },
            { name: "plan-two", invocation: "auto" },
          ],
        }),
        ...Object.fromEntries(
          Object.entries({
            ...autoSkill("plan-one", PLAN_STEPS),
            ...autoSkill("plan-two", PLAN_STEPS),
          }).map(([path, content]) => [`packs/twins/${path}`, content]),
        ),
      });
      repository.commit();
      const result = await release(repository.work, ["--yes", "--json"]);
      assert.equal(result.code, 1, result.err);
      assert.deepEqual(ruleIds(result), ["trigger-overlap"]);
      assert.deepEqual(tags(repository.work), []);
    });
  });

  describe("refuses, exits 1 and creates no tag", () => {
    /** The error output without git's own lines, which differ between git versions and machines. */
    function message(result: Run): string {
      return result.err
        .split("\n")
        .filter((line) => !line.startsWith("  "))
        .join("\n");
    }

    it("with an uncommitted change under the source root", async (t) => {
      const repository = fixtureSource().write({
        "packs/example-pack/README.md": "Changed.\n",
      });
      const result = await release(repository.work);
      assert.equal(result.code, 1);
      assert.deepEqual(tags(repository.work), []);
      t.assert.snapshot(result.err);
    });

    it("with an untracked file under the source root", async () => {
      const repository = fixtureSource().write({
        "packs/draft.md": "Draft.\n",
      });
      const result = await release(repository.work);
      assert.equal(result.code, 1);
      assert.match(result.err, /\?\? packs\/draft\.md/);
      assert.deepEqual(tags(repository.work), []);
    });

    it("in a shallow clone", async (t) => {
      const result = await release(shallowClone(fixtureSource()));
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
    });

    it("in a folder that is not a git repository", async (t) => {
      const result = await release(tempDir("keelson-plain-"));
      assert.equal(result.code, 1);
      t.assert.snapshot(message(result));
    });

    it("in a repository with no commit", async (t) => {
      const result = await release(sourceRepository().work);
      assert.equal(result.code, 1);
      t.assert.snapshot(message(result));
    });

    it("in a folder below the repository's root", async (t) => {
      const repository = fixtureSource();
      const result = await release(join(repository.work, "packs"));
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
    });

    it("when HEAD holds no source", async (t) => {
      const repository = sourceRepository().write({ "README.md": "Hello.\n" });
      repository.commit();
      const result = await release(repository.work);
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
    });
  });

  it("reads the source under the root keelson-source.json names, ignoring changes outside it", async () => {
    const repository = sourceRepository().write({
      "keelson-source.json": json({ schema: 1, root: "agents" }),
      ...Object.fromEntries(
        Object.entries(rulePack("notes")).map(([path, content]) => [
          `agents/${path}`,
          content,
        ]),
      ),
    });
    repository.commit();
    repository.write({ "README.md": "Untracked, outside the source.\n" });
    const result = await release(repository.work);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(tags(repository.work), ["keelson/notes/v1.0.0"]);
  });

  describe("asks before tagging", () => {
    it("without a terminal and without --yes, shows the plan and creates no tag", async (t) => {
      const repository = fixtureSource();
      const result = await release(repository.work, []);
      assert.equal(result.code, 1);
      assert.deepEqual(tags(repository.work), []);
      t.assert.snapshot(
        named(result.out + result.err, {
          "<head>": repository.commitOf("HEAD"),
        }),
      );
    });

    it("in a terminal, tags after a yes and not after a no", async () => {
      const repository = fixtureSource();
      const no = await release(repository.work, [], [false]);
      assert.equal(no.code, 1);
      assert.deepEqual(no.questions, ["Apply this plan?"]);
      assert.deepEqual(tags(repository.work), []);
      const yes = await release(repository.work, [], [true]);
      assert.equal(yes.code, 0, yes.err);
      assert.equal(tags(repository.work).length, 3);
    });
  });

  describe("--json", () => {
    it("reports the tags created and the push command, and nothing to release after", async (t) => {
      const repository = fixtureSource();
      const head = repository.commitOf("HEAD");
      const result = await release(repository.work, ["--yes", "--json"]);
      assert.equal(result.code, 0, result.err);
      const report = JSON.parse(
        named(result.out, { "<head>": head }),
      ) as Record<string, unknown>;
      delete report.validation;
      t.assert.snapshot(report);
      const again = await release(repository.work, ["--yes", "--json"]);
      assert.equal(again.code, 0);
      assert.equal(
        (JSON.parse(again.out) as { outcome: string }).outcome,
        "unchanged",
      );
    });
  });

  it("names the repository's only remote in the push command, and origin otherwise", async () => {
    const repository = fixtureSource();
    git(repository.work, ["remote", "add", "upstream", repository.bare]);
    const one = await release(repository.work);
    assert.equal(one.code, 0, one.err);
    assert.match(
      one.out,
      /^ {2}git push upstream keelson\/example-pack\/v1\.0\.0 /m,
    );

    git(repository.work, ["remote", "add", "mirror", repository.bare]);
    edit(repository, "packs/helper-pack/pack.json", { version: "2.1.1" });
    repository.commit();
    const two = await release(repository.work);
    assert.equal(two.code, 0, two.err);
    assert.match(
      two.out,
      /^ {2}git push origin keelson\/helper-pack\/v2\.1\.1$/m,
    );
  });

  it("makes tags that keelson add installs from", async () => {
    const repository = fixtureSource();
    assert.equal((await release(repository.work)).code, 0);
    edit(repository, "packs/example-pack/pack.json", { version: "1.1.0" });
    const head = repository.commit();
    assert.equal((await release(repository.work)).code, 0);
    repository.publish();

    const repo = setup({
      [CONFIG_PATH]: json({ schema: 1, agents: [], sources: { acme: URL } }),
    });
    const env = servedEnv({ [URL]: repository });
    const added = await run(repo, ["add", "--yes", "acme/example-pack"], {
      io: { env },
    });
    assert.equal(added.code, 0, added.err);
    const locked = (JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile).packs[
      "acme/example-pack"
    ];
    assert.deepEqual(
      { version: locked?.version, commit: locked?.commit },
      { version: "1.1.0", commit: head },
    );
    const verify = await run(repo, ["verify"]);
    assert.equal(verify.code, 0, verify.out + verify.err);
  });

  it("takes no arguments", async () => {
    const result = await release(tempDir(), ["now"]);
    assert.equal(result.code, 2);
    assert.match(result.err, /takes no arguments/);
  });
});
