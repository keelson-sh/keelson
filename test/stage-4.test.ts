// The done criteria of roadmap stage 4, "Adapters for the five verified
// agents" (docs/roadmap.md):
//
//   1. Fixtures pass for each agent.
//   2. The real-session checklist for skills, rules and MCP passes on the
//      agents a maintainer can run: Claude Code and Codex CLI (ADR 0054).
//   3. The other three agents and the duplicate-skill observation wait
//      for v1 (ADR 0054).
//
// The first is shown here (docs/spec/adapters.md#keeping-adapters-current,
// "Fixture tests"). The sample pack in test/fixtures/adapters/source/ has an
// auto skill, a manual skill with every agent's manual marker, an always
// rule, a scoped rule and one MCP entry with an environment variable. It is
// released at run time into a git source that the official catalog's URL
// is served from, so its MCP entry installs without a question. For each
// row of the agent table, a repository whose keelson file lists only that
// agent adds the pack, and every file outside `.agents/` (the adapter
// files, the keelson block in AGENTS.md and the one in .gitattributes) is
// compared byte for byte with test/fixtures/adapters/expected/<id>/. One
// more case lists every row, the five verified agents with both of
// Cursor's surfaces, and compares with expected/all-agents/; its agent
// report, with the duplicate-skill and MCP notes, is a snapshot. After each
// install both `keelson verify` and the installed runner's verify pass.
//
// The fixtures are written by the writer, never by hand. To regenerate
// them after a deliberate change to the agent table or the writer, run
//
//   KEELSON_UPDATE_FIXTURES=1 node --test test/stage-4.test.ts
//
// and review the fixture diff before committing it, as a snapshot diff is
// reviewed. A new row fails here until its fixture is generated.
//
// The second and third need the agents themselves, so no test can show
// them. `npm run session-fixture -- <folder>` builds a fixture repository
// whose README holds the checklist, the duplicate-skill steps and a table
// for the results; a maintainer runs it in each agent
// (test/session-fixture.test.ts covers the script).

import assert from "node:assert/strict";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { before, describe, it } from "node:test";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import { servedEnv, sourceRepository } from "./git-helpers.ts";
import { root, run, setup, spawnRunner, tree } from "./repo-helpers.ts";

const FIXTURES = join(root, "test/fixtures/adapters");
const SOURCE = join(FIXTURES, "source");
const EXPECTED = join(FIXTURES, "expected");
/** Set to `1` to write the fixtures from the writer's output. */
const UPDATE = process.env.KEELSON_UPDATE_FIXTURES === "1";

const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";
const PACK = "official/sample-pack";

/** The keelson file of a repository that uses `agents`. */
function configFor(agents: readonly string[]): string {
  return `${JSON.stringify({ schema: 1, agents, sources: { official: OFFICIAL_URL } }, null, 2)}\n`;
}

/**
 * Every file of `repo` outside `.agents/`, by path relative to `repo`
 * with `/`: what keelson writes for the agents, beside the canonical
 * content, the keelson file, the lockfile and the runner.
 */
function adapterFiles(repo: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const path of tree(repo).keys()) {
    if (path.endsWith("/") || path.startsWith(".agents/")) continue;
    files.set(path, readFileSync(join(repo, path)));
  }
  return files;
}

/** The files of the fixture folder `name`, as {@link adapterFiles} gives them. */
function fixtureFiles(name: string): Map<string, Buffer> {
  const folder = join(EXPECTED, name);
  const files = new Map<string, Buffer>();
  for (const entry of readdirSync(folder, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name)
      .slice(folder.length + 1)
      .replaceAll("\\", "/");
    files.set(path, readFileSync(join(folder, path)));
  }
  return files;
}

/** Replaces the fixture folder `name` with `files`. */
function writeFixture(name: string, files: ReadonlyMap<string, Buffer>): void {
  const folder = join(EXPECTED, name);
  rmSync(folder, { recursive: true, force: true });
  for (const [path, content] of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
}

/**
 * Asserts that `actual` holds the same paths as the fixture folder `name`,
 * and each file the same bytes; writes the fixture instead when updating.
 */
function matchesFixture(
  name: string,
  actual: ReadonlyMap<string, Buffer>,
): void {
  if (UPDATE) writeFixture(name, actual);
  const expected = fixtureFiles(name);
  assert.deepEqual([...actual.keys()].sort(), [...expected.keys()].sort());
  for (const [path, bytes] of actual) {
    const want = expected.get(path) as Buffer;
    assert.equal(bytes.toString("utf8"), want.toString("utf8"), path);
    assert.ok(bytes.equals(want), path);
  }
}

let env: Record<string, string> = {};

before(() => {
  const official = sourceRepository().copy(SOURCE, ".");
  official.commit("Add the sample pack");
  const { version } = JSON.parse(
    readFileSync(join(SOURCE, "packs/sample-pack/pack.json"), "utf8"),
  ) as { version: string };
  official.tag("sample-pack", version).publish();
  env = servedEnv({ [OFFICIAL_URL]: official });
});

/**
 * A repository whose keelson file lists `agents`, with the sample pack
 * added, after which both `keelson verify` and the installed runner's
 * verify pass. Returns the repository.
 */
async function installedFor(agents: readonly string[]): Promise<string> {
  const repo = setup({ [CONFIG_PATH]: configFor(agents) });
  const added = await run(repo, ["add", "--yes", PACK], { io: { env } });
  assert.equal(added.code, 0, added.err);
  const verified = await run(repo, ["verify", "--json"], { io: { env } });
  assert.deepEqual((JSON.parse(verified.out) as VerifyReport).findings, []);
  assert.equal(verified.code, 0);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
  return repo;
}

describe("stage 4 done criteria", () => {
  describe("1. fixtures pass for each agent", () => {
    for (const row of SHIPPED_TABLE.agents) {
      it(`${row.id}: the writer's files match expected/${row.id}/, and verify passes`, async () => {
        const repo = await installedFor([row.id]);
        matchesFixture(row.id, adapterFiles(repo));
      });
    }

    it("every row together: the files match expected/all-agents/, and the report names the duplicates", async (t) => {
      const ids = SHIPPED_TABLE.agents.map((row) => row.id);
      const repo = await installedFor(ids);
      matchesFixture("all-agents", adapterFiles(repo));
      const report = await run(repo, ["agents"], { io: { env } });
      assert.equal(report.code, 0, report.err);
      t.assert.snapshot(report.out);
    });

    it("every fixture folder belongs to a row or to the combined case", () => {
      const names = readdirSync(EXPECTED).sort();
      const wanted = [
        ...SHIPPED_TABLE.agents.map((row) => row.id),
        "all-agents",
      ].sort();
      assert.deepEqual(names, wanted);
    });
  });
});
