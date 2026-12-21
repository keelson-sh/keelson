// keelson init (docs/spec/cli.md#init, ADR 0077, ADR 0091): in an empty
// folder it asks for the agents, the recommended set or core only, and
// offers a git repository in a terminal, installs the chosen bundles from
// the official catalog, writes the facts skeleton and
// sync's files in one plan, and prints how to start kickoff. The official
// catalog is the fixture copy in test/fixtures/catalog, served from a local
// repository, so no test uses the network.

import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CommandError } from "../src/cli/command.ts";
import { FACTS_PATH } from "../src/formats/facts.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  fixtureRepository,
  git,
  servedEnv,
  type SourceRepository,
} from "./git-helpers.ts";
import {
  root,
  run as runKeelson,
  spawnRunner,
  tempDir,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const OFFICIAL = "https://github.com/keelson-sh/keelson-catalog";

let official: SourceRepository;
before(() => {
  official = fixtureRepository(join(root, "test/fixtures/catalog"));
});

/** A new, empty folder, outside any git repository, holding `files`. */
function folder(files: Record<string, string> = {}): string {
  const dir = join(tempDir("keelson-init-"), "corner-shop");
  mkdirSync(dir);
  for (const [path, content] of Object.entries(files))
    write(dir, path, content);
  return dir;
}

/**
 * Runs keelson in `dir` with the official catalog served from the fixture
 * copy, or, with `offline`, with every https URL unreachable.
 */
function run(
  dir: string,
  args: readonly string[],
  options: Parameters<typeof runKeelson>[2] & { offline?: boolean } = {},
): ReturnType<typeof runKeelson> {
  const env = servedEnv(
    options.offline === true
      ? { "https://": join(tempDir(), "offline") }
      : { [OFFICIAL]: official },
  );
  return runKeelson(dir, args, { ...options, io: { env, ...options.io } });
}

const json = (dir: string, path: string): unknown =>
  JSON.parse(text(dir, path));

const CORE_PACKS = [
  "official/discover",
  "official/first-backlog",
  "official/grilling",
  "official/kickoff",
  "official/read-only-guard",
  "official/working-agreements",
];
const RECOMMENDED_PACKS = [
  ...CORE_PACKS,
  "official/code-review",
  "official/engineering-quality",
  "official/fix-bug",
  "official/git-guard",
  "official/implement-feature",
  "official/tdd",
].sort();

/** The bundles the keelson file in `dir` subscribes to. */
const bundles = (dir: string): string[] =>
  Object.keys((json(dir, CONFIG_PATH) as { bundles: object }).bundles);

/** The packs the lockfile in `dir` lists, sorted. */
const lockedPacks = (dir: string): string[] =>
  Object.keys((json(dir, LOCKFILE_PATH) as { packs: object }).packs).sort();

async function verified(dir: string): Promise<void> {
  const result = await run(dir, ["verify", "--json"]);
  assert.deepEqual((JSON.parse(result.out) as VerifyReport).findings, []);
  const runner = spawnRunner(dir, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

describe("keelson init: an empty folder", () => {
  it("asks for the agents, the set and a git repository, then installs the recommended set and writes the skeleton", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      picked: [["claude-code"], "recommended"],
      answers: [true, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(json(dir, CONFIG_PATH), {
      schema: 1,
      agents: ["claude-code"],
      sources: { official: OFFICIAL },
      bundles: { "official/core": {}, "official/software-engineering": {} },
    });
    assert.deepEqual(lockedPacks(dir), RECOMMENDED_PACKS);
    assert.deepEqual(json(dir, FACTS_PATH), { schema: 1 });
    assert.ok(existsSync(join(dir, "AGENTS.md")));
    assert.ok(existsSync(join(dir, "CLAUDE.md")));
    // The git repository is created after the plan is applied.
    assert.ok(existsSync(join(dir, ".git")));
    await verified(dir);
    t.assert.snapshot(result.questions);
    t.assert.snapshot(result.out);
  });

  it("installs core only when the person answers core only", async () => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      picked: [["claude-code"], "core"],
      answers: [false, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(bundles(dir), ["official/core"]);
    assert.deepEqual(lockedPacks(dir), CORE_PACKS);
  });

  it("writes nothing when the person cancels a question", async () => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      picked: [["claude-code"]],
      io: {
        select: () =>
          Promise.reject(new CommandError("Cancelled.", "Run it again.")),
      },
    });
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
  });

  it("with --core-only, installs core only without asking for the set", async () => {
    const dir = folder();
    const result = await run(dir, ["init", "--core-only"], {
      picked: [["claude-code"]],
      answers: [false, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.ok(
      !result.questions.some((question) => question.startsWith("Which packs")),
    );
    assert.deepEqual(lockedPacks(dir), CORE_PACKS);
  });

  it("offers the verified and checked agents, then every other known agent when the person ticks another agent", async (t) => {
    const dir = folder();
    const lists: { question: string; values: string[]; search: boolean }[] = [];
    const answers = [["claude-code", ""], ["amp"]];
    const result = await run(dir, ["init"], {
      picked: ["recommended"],
      answers: [false, true],
      io: {
        multiselect: (question, choices, options) => {
          lists.push({
            question,
            values: choices.map((choice) => choice.value),
            search: options?.search === true,
          });
          return Promise.resolve(answers.shift() ?? []);
        },
      },
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual((json(dir, CONFIG_PATH) as { agents: unknown }).agents, [
      "claude-code",
      "amp",
    ]);
    const [first, second] = lists;
    assert.ok(first !== undefined && second !== undefined);
    assert.equal(first.values.at(-1), "");
    assert.ok(!second.values.some((id) => first.values.includes(id)));
    assert.ok(second.search && !first.search);
    t.assert.snapshot(lists.map((list) => list.question));
  });

  it("creates no git repository when the person says no", async () => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      picked: [["codex"], "recommended"],
      answers: [false, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.ok(!existsSync(join(dir, ".git")));
    assert.ok(existsSync(join(dir, LOCKFILE_PATH)));
  });

  it("writes nothing, and creates no git repository, when the person declines the plan", async () => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      picked: [[], "recommended"],
      answers: [true, false],
    });
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
  });

  it("with --yes and no terminal, installs the recommended set, lists no agents and creates no git repository, with a note for each", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      (json(dir, CONFIG_PATH) as { agents: unknown }).agents,
      [],
    );
    assert.deepEqual(lockedPacks(dir), RECOMMENDED_PACKS);
    assert.ok(!existsSync(join(dir, ".git")));
    await verified(dir);
    t.assert.snapshot(result.out);
  });

  it("without a terminal and without --yes, shows the plan for the recommended set and writes nothing", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init"]);
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
    assert.match(result.out, /official\/software-engineering/);
    t.assert.snapshot(result.err);
  });

  it("does not offer a git repository in a folder that is in one", async () => {
    const dir = folder({ "README.md": "# Corner shop\n" });
    git(dir, ["init", "-q"]);
    const result = await run(dir, ["init"], {
      picked: [["claude-code"], "recommended"],
      answers: [true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions.slice(2), ["Apply this plan?"]);
  });

  it("prints no missing long fact and no unchecked link for the recommended set, as core's packs declare the long facts they write", async () => {
    // kickoff and first-backlog declare the documents they write and
    // register (facts.writes, ADR 0082).
    const result = await run(folder(), ["init", "--yes", "--json"]);
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as {
      missingFacts: unknown[];
      warnings: string[];
    };
    assert.deepEqual(report.missingFacts, []);
    assert.deepEqual(report.warnings, []);
  });

  it("fails and writes nothing when the official catalog cannot be reached", async () => {
    const dir = folder();
    const result = await run(dir, ["init", "--yes"], { offline: true });
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
    assert.match(result.err, /run keelson init again/);
  });
});

describe("keelson init: a folder that is not new", () => {
  it("accepts what a new repository holds", async () => {
    const dir = folder({
      "README.md": "# Corner shop\n",
      "LICENSE.txt": "MIT\n",
      COPYING: "MIT\n",
      ".gitignore": "node_modules/\n",
      ".gitattributes": "* text=auto eol=lf\n",
      ".editorconfig": "root = true\n",
      ".DS_Store": "",
    });
    git(dir, ["init", "-q"]);
    const result = await run(dir, ["init", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(text(dir, "README.md"), "# Corner shop\n");
  });

  it("stops in a folder that has code, points to adopt and writes nothing", async (t) => {
    const dir = folder({
      "package.json": "{}\n",
      "src/index.ts": "export {};\n",
      "README.md": "# Corner shop\n",
    });
    const before = tree(dir);
    const result = await run(dir, ["init", "--yes"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(dir), before);
    t.assert.snapshot(result.err);
  });

  for (const path of [CONFIG_PATH, LOCKFILE_PATH]) {
    it(`refuses a folder that is already set up, with ${path}`, async (t) => {
      const dir = folder({ [path]: "{}\n" });
      const before = tree(dir);
      const result = await run(dir, ["init", "--yes"]);
      assert.equal(result.code, 1);
      assert.deepEqual(tree(dir), before);
      t.assert.snapshot(result.err);
    });
  }

  it("takes no arguments", async () => {
    const result = await run(folder(), ["init", "corner-shop"]);
    assert.equal(result.code, 2);
  });
});
