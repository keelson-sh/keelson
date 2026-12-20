// keelson init (docs/spec/cli.md#init, ADR 0077): in an empty folder it asks
// for the agents and offers a git repository in a terminal, installs the
// core bundle from the official catalog, writes the facts skeleton and
// sync's files in one plan, and prints how to start kickoff. The official
// catalog is the fixture copy in test/fixtures/catalog, served from a local
// repository, so no test uses the network.

import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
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

async function verified(dir: string): Promise<void> {
  const result = await run(dir, ["verify", "--json"]);
  assert.deepEqual((JSON.parse(result.out) as VerifyReport).findings, []);
  const runner = spawnRunner(dir, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

describe("keelson init: an empty folder", () => {
  it("asks for the agents and a git repository, then installs core and writes the skeleton", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      typed: ["claude-code"],
      answers: [true, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(json(dir, CONFIG_PATH), {
      schema: 1,
      agents: ["claude-code"],
      sources: { official: OFFICIAL },
      bundles: { "official/core": {} },
    });
    const lockfile = json(dir, LOCKFILE_PATH) as {
      packs: Record<string, { via?: string }>;
    };
    assert.deepEqual(Object.keys(lockfile.packs).sort(), [
      "official/discover",
      "official/first-backlog",
      "official/grilling",
      "official/kickoff",
      "official/read-only-guard",
      "official/working-agreements",
    ]);
    assert.deepEqual(json(dir, FACTS_PATH), { schema: 1 });
    assert.ok(existsSync(join(dir, "AGENTS.md")));
    assert.ok(existsSync(join(dir, "CLAUDE.md")));
    // The git repository is created after the plan is applied.
    assert.ok(existsSync(join(dir, ".git")));
    await verified(dir);
    t.assert.snapshot(result.questions);
    t.assert.snapshot(result.out);
  });

  it("names the closest known ids of an unknown agent id, then asks again", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      typed: ["claude-cod example-agent", "claude-code"],
      answers: [false, false],
    });
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
    assert.equal(
      result.questions.filter((question) => question.startsWith("Which agents"))
        .length,
      2,
    );
    t.assert.snapshot(result.err);
  });

  it("creates no git repository when the person says no", async () => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      typed: ["codex"],
      answers: [false, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.ok(!existsSync(join(dir, ".git")));
    assert.ok(existsSync(join(dir, LOCKFILE_PATH)));
  });

  it("writes nothing, and creates no git repository, when the person declines the plan", async () => {
    const dir = folder();
    const result = await run(dir, ["init"], {
      typed: [""],
      answers: [true, false],
    });
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
  });

  it("with --yes and no terminal, lists no agents and creates no git repository, with a note for each", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      (json(dir, CONFIG_PATH) as { agents: unknown }).agents,
      [],
    );
    assert.ok(!existsSync(join(dir, ".git")));
    await verified(dir);
    t.assert.snapshot(result.out);
  });

  it("without a terminal and without --yes, shows the plan and writes nothing", async (t) => {
    const dir = folder();
    const result = await run(dir, ["init"]);
    assert.equal(result.code, 1);
    assert.deepEqual([...tree(dir)], []);
    t.assert.snapshot(result.err);
  });

  it("does not offer a git repository in a folder that is in one", async () => {
    const dir = folder({ "README.md": "# Corner shop\n" });
    git(dir, ["init", "-q"]);
    const result = await run(dir, ["init"], {
      typed: ["claude-code"],
      answers: [true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions.slice(1), ["Apply this plan?"]);
  });

  it("prints no missing long fact and no unchecked link when core's packs declare the long facts they write", async (t) => {
    // The fixture catalog with kickoff and first-backlog declaring the
    // documents they write and register (facts.writes, ADR 0082).
    const catalog = join(tempDir(), "catalog");
    cpSync(join(root, "test/fixtures/catalog"), catalog, { recursive: true });
    for (const [pack, writes] of [
      ["kickoff", ["brief", "decisions", "glossary", "backlog"]],
      ["first-backlog", ["backlog"]],
    ] as const) {
      const path = join(catalog, "packs", pack, "pack.json");
      const manifest = JSON.parse(readFileSync(path, "utf8")) as {
        facts: Record<string, unknown>;
      };
      manifest.facts.writes = writes;
      writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
    }
    const dir = folder();
    const env = servedEnv({ [OFFICIAL]: fixtureRepository(catalog) });
    const result = await runKeelson(dir, ["init", "--yes", "--json"], {
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as {
      missingFacts: unknown[];
      warnings: string[];
    };
    assert.deepEqual(report.missingFacts, []);
    assert.deepEqual(report.warnings, []);
    const printed = await runKeelson(folder(), ["init", "--yes"], {
      io: { env },
    });
    t.assert.snapshot(printed.out);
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
