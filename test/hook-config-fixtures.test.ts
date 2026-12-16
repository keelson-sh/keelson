// Hook config fixtures (docs/spec/adapters.md#keeping-adapters-current,
// "Fixture tests"; ADR 0059). The sample hook pack in
// test/fixtures/adapters/source/packs/sample-hooks/ has one hook on each
// canonical event. It is released at run time into a git source that the
// official catalog's URL is served from, so its hooks install without a
// question. For each row of the agent table, a repository whose keelson
// file lists only that agent adds the pack, and every file outside
// `.agents/` is compared byte for byte with
// test/fixtures/adapters/expected-hooks/<id>/; one more case lists every
// row. After each install both `keelson verify` and the installed runner's
// verify pass.
//
// The rows of Cursor's terminal UI and OpenCode do not say yet where their
// payloads hold the command or the file, so they get no hook config. Their
// layouts are compared too, from the writer, with a test row that names
// those places, in expected-hooks/<id>-mapped/: mapping them later is data
// only.
//
// The fixtures are written by the writer, never by hand. To regenerate
// them after a deliberate change, run
//
//   KEELSON_UPDATE_FIXTURES=1 node --test test/hook-config-fixtures.test.ts
//
// and review the fixture diff before committing it.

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
import { planHooks } from "../src/cli/hook-config.ts";
import type { AgentRow } from "../src/formats/agent-table.ts";
import { HOOK_EVENTS } from "../src/formats/hook-lines.ts";
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import { servedEnv, sourceRepository } from "./git-helpers.ts";
import { root, run, setup, spawnRunner, tree } from "./repo-helpers.ts";

const FIXTURES = join(root, "test/fixtures/adapters");
const SOURCE = join(FIXTURES, "source");
const EXPECTED = join(FIXTURES, "expected-hooks");
const UPDATE = process.env.KEELSON_UPDATE_FIXTURES === "1";

const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";
const PACK = "official/sample-hooks";

/** The test rows: each shipped row whose events lack a payload place, given one. */
const MAPPED: readonly AgentRow[] = [
  {
    id: "cursor-terminal-ui",
    command: "toolInput.command",
    files: "toolInput.file_path",
  },
  { id: "opencode", command: "input.command", files: "input.path" },
].map(({ id, command, files }) => {
  const row = SHIPPED_TABLE.agents.find((agent) => agent.id === id);
  const hooks = row?.hooks;
  assert.ok(row !== undefined && hooks !== undefined, id);
  return {
    ...row,
    hooks: {
      ...hooks,
      events: {
        "before-shell-command": {
          ...hooks.events["before-shell-command"],
          command,
        },
        "after-file-edit": { ...hooks.events["after-file-edit"], files },
      },
    },
  } as AgentRow;
});

/** Every file of `repo` outside `.agents/`, by path relative to `repo`. */
function adapterFiles(repo: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const path of tree(repo).keys()) {
    if (path.endsWith("/") || path.startsWith(".agents/")) continue;
    files.set(path, readFileSync(join(repo, path)));
  }
  return files;
}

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

function matchesFixture(
  name: string,
  actual: ReadonlyMap<string, Uint8Array>,
): void {
  if (UPDATE) {
    const folder = join(EXPECTED, name);
    rmSync(folder, { recursive: true, force: true });
    for (const [path, content] of actual) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), content);
    }
  }
  const expected = fixtureFiles(name);
  assert.deepEqual([...actual.keys()].sort(), [...expected.keys()].sort());
  for (const [path, bytes] of actual) {
    const want = expected.get(path) as Buffer;
    assert.equal(Buffer.from(bytes).toString("utf8"), want.toString("utf8"));
  }
}

let env: Record<string, string> = {};

before(() => {
  const official = sourceRepository().copy(SOURCE, ".");
  official.commit("Add the sample packs");
  official.tag("sample-hooks", "1.0.0").publish();
  env = servedEnv({ [OFFICIAL_URL]: official });
});

async function installedFor(agents: readonly string[]): Promise<string> {
  const config = { schema: 1, agents, sources: { official: OFFICIAL_URL } };
  const repo = setup({
    [CONFIG_PATH]: `${JSON.stringify(config, null, 2)}\n`,
  });
  const added = await run(repo, ["add", "--yes", PACK], { io: { env } });
  assert.equal(added.code, 0, added.err);
  const verified = await run(repo, ["verify", "--json"], { io: { env } });
  assert.deepEqual((JSON.parse(verified.out) as VerifyReport).findings, []);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
  return repo;
}

describe("hook config fixtures", () => {
  for (const row of SHIPPED_TABLE.agents) {
    it(`${row.id}: the writer's files match expected-hooks/${row.id}/, and verify passes`, async () => {
      matchesFixture(row.id, adapterFiles(await installedFor([row.id])));
    });
  }

  it("every row together: the files match expected-hooks/all-agents/", async () => {
    const ids = SHIPPED_TABLE.agents.map((row) => row.id);
    matchesFixture("all-agents", adapterFiles(await installedFor(ids)));
  });

  for (const row of MAPPED) {
    it(`${row.id} with payload places: its own hook file matches expected-hooks/${row.id}-mapped/`, () => {
      const plan = planHooks([row], HOOK_EVENTS);
      assert.deepEqual(plan.files, []);
      matchesFixture(`${row.id}-mapped`, plan.generated);
    });
  }

  it("every fixture folder belongs to a row, a mapped test row or the combined case", () => {
    const wanted = [
      ...SHIPPED_TABLE.agents.map((row) => row.id),
      ...MAPPED.map((row) => `${row.id}-mapped`),
      "all-agents",
    ].sort();
    assert.deepEqual(readdirSync(EXPECTED).sort(), wanted);
  });
});
