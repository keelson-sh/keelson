import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FACTS_PATH } from "../src/formats/facts.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import {
  devConfig,
  installed,
  run,
  setup,
  text,
  write,
} from "./repo-helpers.ts";

const facts = (repo: string): unknown => JSON.parse(text(repo, FACTS_PATH));

/** A repository whose facts file holds `value`. */
function withFacts(value: unknown, files: Record<string, string> = {}): string {
  return setup({
    [FACTS_PATH]: `${JSON.stringify(value, null, 2)}\n`,
    ...files,
  });
}

describe("keelson facts set", () => {
  it("creates the facts file with its format number when it is missing", async (t) => {
    const repo = setup();
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
    });
    t.assert.snapshot(result.out);
  });

  it("sets a string key and keeps the rest of the file", async () => {
    const repo = withFacts({
      schema: 1,
      project: { name: "Corner Shop" },
      commands: { test: "npm test", lint: "npm run lint" },
    });
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm run test:all",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      project: { name: "Corner Shop" },
      commands: { test: "npm run test:all", lint: "npm run lint" },
    });
  });

  it("takes each argument after the list key as one item", async () => {
    const repo = withFacts({ schema: 1, stack: { manifests: ["old.json"] } });
    const result = await run(repo, [
      "facts",
      "set",
      "stack.manifests",
      "package.json",
      "services/api/package.json",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      stack: { manifests: ["package.json", "services/api/package.json"] },
    });
  });

  it("sets the path of a long fact", async () => {
    const repo = withFacts({ schema: 1 });
    const result = await run(repo, [
      "facts",
      "set",
      "docs.glossary",
      "docs/glossary.md",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      docs: { glossary: "docs/glossary.md" },
    });
  });

  it("sets a value under a workspace that is a folder", async () => {
    const repo = withFacts(
      { schema: 1, commands: { test: "npm test" } },
      { "services/api/pyproject.toml": "" },
    );
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "uv run pytest",
      "--workspace",
      "services/api",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
      workspaces: { "services/api": { commands: { test: "uv run pytest" } } },
    });
  });

  it("refuses a workspace that is not a folder in the repository", async (t) => {
    const repo = withFacts({ schema: 1 }, { "services/api.txt": "" });
    for (const workspace of ["services/api.txt", "services/web", "../x"]) {
      const result = await run(repo, [
        "facts",
        "set",
        "commands.test",
        "npm test",
        "--workspace",
        workspace,
        "--yes",
      ]);
      assert.equal(result.code, 1, workspace);
      t.assert.snapshot(result.err);
    }
    assert.deepEqual(facts(repo), { schema: 1 });
  });

  it("refuses schema, workspaces and keys outside the fixed set", async (t) => {
    const repo = withFacts({ schema: 1 });
    for (const key of [
      "schema",
      "workspaces",
      "docs",
      "commands",
      "commands.deploy",
      "docs.Bad_Name",
    ]) {
      const result = await run(repo, ["facts", "set", key, "x", "--yes"]);
      assert.equal(result.code, 1, key);
      t.assert.snapshot(result.err);
    }
    assert.deepEqual(facts(repo), { schema: 1 });
  });

  it("refuses a value the facts file does not allow", async (t) => {
    const repo = withFacts({ schema: 1 });
    const result = await run(repo, [
      "facts",
      "set",
      "docs.glossary",
      "../glossary.md",
      "--yes",
    ]);
    assert.equal(result.code, 1);
    t.assert.snapshot(result.err);
    assert.deepEqual(facts(repo), { schema: 1 });
  });

  it("is a usage error without exactly one value for a key that is not a list", async () => {
    const repo = setup();
    for (const args of [
      ["facts", "set", "commands.test"],
      ["facts", "set", "commands.test", "npm", "test"],
      ["facts", "set"],
      ["facts", "set", "stack.manifests"],
    ]) {
      const result = await run(repo, args);
      assert.equal(result.code, 2, args.join(" "));
    }
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
  });

  it("refuses an invalid facts file and writes nothing", async () => {
    const repo = setup();
    write(repo, FACTS_PATH, "{ not json");
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
      "--yes",
    ]);
    assert.equal(result.code, 1);
    assert.equal(text(repo, FACTS_PATH), "{ not json");
  });

  it("shows the plan and writes nothing without a terminal and --yes", async () => {
    const repo = setup();
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
    ]);
    assert.equal(result.code, 1);
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
  });

  it("changes nothing when the value is already set", async () => {
    const repo = withFacts({ schema: 1, commands: { test: "npm test" } });
    const before = text(repo, FACTS_PATH);
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
      "--json",
    ]);
    assert.equal(result.code, 0);
    assert.equal(
      (JSON.parse(result.out) as { outcome: string }).outcome,
      "unchanged",
    );
    assert.equal(text(repo, FACTS_PATH), before);
  });
});

/** The fixture source's manifest of `pack`, beside the repository. */
function editManifest(
  repo: string,
  change: (manifest: Record<string, unknown>) => void,
  pack = "example-pack",
): void {
  const path = join(repo, `../catalog/packs/${pack}/pack.json`);
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Record<
    string,
    unknown
  >;
  change(manifest);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

/** Makes example-pack require stack.manifests too, and its skill name it. */
function requireManifests(repo: string): void {
  editManifest(repo, (manifest) => {
    manifest.facts = {
      requires: ["commands.test", "stack.manifests"],
      reads: ["glossary", "commands.lint"],
    };
  });
  const skill = join(
    repo,
    "../catalog/packs/example-pack/skills/example-skill/SKILL.md",
  );
  writeFileSync(
    skill,
    `${readFileSync(skill, "utf8")}\nRead versions from the manifests (\`stack.manifests\`).\n`,
  );
}

interface PlanReport {
  readonly missingFacts: readonly {
    key: string;
    packs: string[];
    long: boolean;
  }[];
}

const missingOf = (out: string): PlanReport["missingFacts"] =>
  (JSON.parse(out) as PlanReport).missingFacts;

describe("keelson facts", () => {
  it("shows each fact the installed packs need: set, missing and per workspace", async (t) => {
    // example-pack requires commands.test and reads docs.glossary and
    // commands.lint, which is optional and not shown.
    const repo = await installed(["dev/example-pack"]);
    write(
      repo,
      FACTS_PATH,
      `${JSON.stringify({ schema: 1, commands: { test: "npm test", lint: "npm run lint" }, workspaces: { "services/api": { commands: { test: "uv run pytest" } } } }, null, 2)}\n`,
    );
    const result = await run(repo, ["facts"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);

    const json = await run(repo, ["facts", "--json"]);
    assert.equal(json.code, 0);
    assert.deepEqual(JSON.parse(json.out), {
      facts: [
        {
          key: "commands.test",
          long: false,
          packs: ["dev/example-pack"],
          set: true,
          value: "npm test",
          workspaces: { "services/api": "uv run pytest" },
        },
        {
          key: "docs.glossary",
          long: true,
          packs: ["dev/example-pack"],
          set: false,
          workspaces: {},
        },
      ],
    });
  });

  it("counts a fact set only in a workspace as missing, and exits 0", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    write(
      repo,
      FACTS_PATH,
      `${JSON.stringify({ schema: 1, workspaces: { "services/api": { commands: { test: "uv run pytest" } } } })}\n`,
    );
    const result = await run(repo, ["facts"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
    const json = await run(repo, ["facts", "--json"]);
    const [first] = (JSON.parse(json.out) as { facts: { set: boolean }[] })
      .facts;
    assert.equal(first?.set, false);
  });

  it("says when no installed pack needs a fact, and takes no argument", async (t) => {
    const repo = setup();
    const result = await run(repo, ["facts"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
    assert.equal((await run(repo, ["facts", "commands.test"])).code, 2);
  });
});

describe("the install-time facts check", () => {
  it("records the pack's facts in its lockfile entry", async () => {
    const repo = await installed(["dev/example-pack"]);
    const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
      packs: Record<string, { facts?: unknown }>;
    };
    assert.deepEqual(lock.packs["dev/example-pack"]?.facts, {
      requires: ["commands.test"],
      reads: ["glossary", "commands.lint"],
    });
  });

  it("records the long facts a pack writes in its lockfile entry", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    editManifest(
      repo,
      (manifest) => {
        manifest.facts = { writes: ["glossary"] };
      },
      "helper-pack",
    );
    const result = await run(repo, ["add", "dev/helper-pack"], {
      answers: [true, true],
    });
    assert.equal(result.code, 0, result.err);
    const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
      packs: Record<string, { facts?: unknown }>;
    };
    assert.deepEqual(lock.packs["dev/helper-pack"]?.facts, {
      writes: ["glossary"],
    });
  });

  it("does not report a long fact that a pack in the same plan writes", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    editManifest(repo, (manifest) => {
      manifest.facts = {
        requires: ["commands.test"],
        reads: ["glossary", "commands.lint"],
        writes: ["glossary"],
      };
    });
    const result = await run(repo, [
      "add",
      "--yes",
      "--json",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(missingOf(result.out), [
      { key: "commands.test", packs: ["dev/example-pack"], long: false },
    ]);
  });

  it("does not report a long fact that an installed pack writes", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    editManifest(
      repo,
      (manifest) => {
        manifest.facts = { writes: ["glossary"] };
      },
      "helper-pack",
    );
    const helper = await run(repo, ["add", "dev/helper-pack"], {
      answers: [true, true],
    });
    assert.equal(helper.code, 0, helper.err);
    const result = await run(repo, [
      "add",
      "--yes",
      "--json",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(missingOf(result.out), [
      { key: "commands.test", packs: ["dev/example-pack"], long: false },
    ]);
  });

  it("names each missing required fact and long fact, and only reports it without questions", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    const result = await run(repo, [
      "add",
      "--yes",
      "--json",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 0, result.err);
    // commands.lint is in facts.reads: optional, so not reported.
    assert.deepEqual(missingOf(result.out), [
      { key: "commands.test", packs: ["dev/example-pack"], long: false },
      { key: "docs.glossary", packs: ["dev/example-pack"], long: true },
    ]);
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
  });

  it("counts a fact as set only at the root", async () => {
    const repo = setup({
      [CONFIG_PATH]: devConfig,
      [FACTS_PATH]: `${JSON.stringify({ schema: 1, docs: { glossary: "docs/glossary.md" }, workspaces: { "services/api": { commands: { test: "uv run pytest" } } } })}\n`,
    });
    const result = await run(repo, [
      "add",
      "--yes",
      "--json",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(missingOf(result.out), [
      { key: "commands.test", packs: ["dev/example-pack"], long: false },
    ]);
  });

  it("asks for a missing short fact in a terminal and writes the answer in the same plan", async (t) => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    const result = await run(repo, ["add", "dev/example-pack"], {
      // No to the suggested helper-pack, yes to entering facts, yes to the plan.
      answers: [false, true, true],
      typed: ["npm test"],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions, [
      "Install dev/helper-pack too, which dev/example-pack suggests?",
      "Enter the missing facts now?",
      "commands.test (needed by dev/example-pack):",
      "Apply this plan?",
    ]);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
    });
    t.assert.snapshot(result.out);
  });

  it("leaves a fact unset on an empty answer or a value the facts file does not allow", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    requireManifests(repo);
    const empty = await run(repo, ["add", "--json", "dev/example-pack"], {
      answers: [false, true, false],
      typed: ["", "../package.json"],
    });
    assert.equal(empty.code, 1);
    assert.deepEqual(
      missingOf(empty.out).map((need) => need.key),
      ["commands.test", "stack.manifests", "docs.glossary"],
    );
    assert.match(empty.out, /stays unset/);
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
  });

  it("splits a list fact's answer on spaces into items", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    requireManifests(repo);
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [false, true, true],
      typed: ["npm test", "package.json  services/api/package.json"],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
      stack: { manifests: ["package.json", "services/api/package.json"] },
    });
  });

  it("asks nothing when the person declines to enter facts", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [false, false, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
    assert.match(result.out, /commands\.test is not set/);
  });

  it("checks nothing, with a warning, when the facts file is not valid", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig, [FACTS_PATH]: "{" });
    const result = await run(repo, [
      "add",
      "--yes",
      "--json",
      "dev/example-pack",
    ]);
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as {
      missingFacts?: unknown;
      warnings: string[];
    };
    assert.equal(report.missingFacts, undefined);
    assert.ok(report.warnings.some((line) => line.includes(FACTS_PATH)));
  });

  it("names on update a fact a new version requires, and checks no pack it leaves alone", async () => {
    // 1.0.0 reads commands.test as optional; 1.1.0 requires it.
    const repo = setup({ [CONFIG_PATH]: devConfig });
    editManifest(repo, (manifest) => {
      manifest.facts = {
        reads: ["glossary", "commands.lint", "commands.test"],
      };
    });
    assert.equal(
      (await run(repo, ["add", "--yes", "dev/example-pack"])).code,
      0,
    );
    const same = await run(repo, ["update", "--yes", "--json"]);
    assert.equal(same.code, 0, same.err);
    assert.equal(
      (JSON.parse(same.out) as { missingFacts?: unknown }).missingFacts,
      undefined,
    );

    editManifest(repo, (manifest) => {
      manifest.version = "1.1.0";
      manifest.facts = {
        requires: ["commands.test"],
        reads: ["glossary", "commands.lint"],
      };
    });
    const result = await run(repo, ["update", "--yes", "--json"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(missingOf(result.out), [
      { key: "commands.test", packs: ["dev/example-pack"], long: false },
      { key: "docs.glossary", packs: ["dev/example-pack"], long: true },
    ]);
  });

  it("asks on update in a terminal and writes the answer", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    assert.equal(
      (await run(repo, ["add", "--yes", "dev/example-pack"])).code,
      0,
    );
    editManifest(repo, (manifest) => {
      manifest.version = "1.1.0";
    });
    const result = await run(repo, ["update"], {
      answers: [true, true],
      typed: ["npm test"],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
    });
  });
});
