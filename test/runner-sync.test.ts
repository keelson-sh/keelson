// The runner's `sync` (docs/spec/cli.md#the-runner; ADR 0066): a teammate
// without keelson adds, changes or removes a project-owned skill, runs it,
// and the repository passes verify, with the same copies, .gitattributes
// and adapters hashes as `keelson sync` writes.

import assert from "node:assert/strict";
import { mkdirSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import { runRunner } from "../src/runner/program.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  editJson,
  filesIn,
  installed,
  run,
  spawnRunner,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const claudeConfig = `${JSON.stringify({ schema: 1, agents: ["claude-code"], sources: { dev: "../catalog" } }, null, 2)}\n`;
const PROJECT_SKILL = ".agents/skills/team-notes/SKILL.md";
const PACK_COPY = ".claude/skills/example-skill/SKILL.md";

/** A released source's URL, so verify passes on what the tests install. */
const GIT_SOURCE = "https://git.example.com/acme/packs.git";

interface Printed {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Runs the runner's sources with `argv` in `repo`, on Node 22. */
function runner(
  repo: string,
  argv: readonly string[],
  options: { nodeVersion?: string; env?: Record<string, string> } = {},
): Printed {
  const printed = { out: "", err: "" };
  const code = runRunner(argv, {
    out: (t) => (printed.out += t),
    err: (t) => (printed.err += t),
    env: options.env ?? {},
    nodeVersion: options.nodeVersion ?? "22.12.0",
    root: repo,
    cwd: tmpdir(),
    stdin: () => Promise.resolve(""),
    now: () => new Date(),
  });
  assert.equal(typeof code, "number");
  return { code: code as number, ...printed };
}

/** Asserts that keelson's verify and the committed runner's both pass. */
async function assertVerifyPasses(repo: string): Promise<void> {
  const report = JSON.parse(
    (await run(repo, ["verify", "--json"])).out,
  ) as VerifyReport;
  assert.deepEqual(report.findings, []);
  const committed = spawnRunner(repo, ["verify"]);
  assert.equal(committed.status, 0, committed.stdout + committed.stderr);
}

/** The lockfile's `adapters`. */
function adapters(repo: string): Record<string, string> {
  return (
    JSON.parse(text(repo, LOCKFILE_PATH)) as {
      adapters: Record<string, string>;
    }
  ).adapters;
}

describe("the runner's sync", () => {
  let synced = "";
  before(async () => {
    synced = await installed(["dev/example-pack"], {
      [CONFIG_PATH]: claudeConfig,
      [PROJECT_SKILL]: "---\nname: team-notes\n---\n# Team notes\n",
      ".agents/skills/team-notes/notes/reference.md": "Reference.\n",
    });
    editJson(synced, CONFIG_PATH, (config) => {
      config.sources = { dev: GIT_SOURCE };
    });
    await assertVerifyPasses(synced);
  });

  const changes: [label: string, change: (repo: string) => void][] = [
    [
      "a project skill added by hand",
      (repo) => {
        write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
        write(repo, ".agents/skills/fresh/assets/logo.bin", "\0binary");
      },
    ],
    [
      "a project skill changed, with a file added and one removed",
      (repo) => {
        write(repo, PROJECT_SKILL, "---\nname: team-notes\n---\n# Changed\n");
        write(repo, ".agents/skills/team-notes/more.md", "More.\n");
        unlinkSync(join(repo, ".agents/skills/team-notes/notes/reference.md"));
      },
    ],
    [
      "a project skill removed",
      (repo) => {
        rmSync(join(repo, ".agents/skills/team-notes"), { recursive: true });
      },
    ],
  ];
  for (const [label, change] of changes) {
    it(`after ${label}, writes what keelson sync writes, and verify passes`, async () => {
      const repo = copyRepo(synced);
      change(repo);
      const failing = spawnRunner(repo, ["verify"]);
      assert.equal(failing.status, 1, failing.stdout);

      const bySync = copyRepo(repo);
      const result = runner(repo, ["sync"]);
      assert.equal(result.code, 0, result.err);
      assert.equal(result.err, "");
      const keelson = await run(bySync, ["sync", "--yes"]);
      assert.equal(keelson.code, 0, keelson.err);

      assert.deepEqual(
        filesIn(repo, ".claude/skills"),
        filesIn(bySync, ".claude/skills"),
      );
      assert.equal(
        text(repo, ".gitattributes"),
        text(bySync, ".gitattributes"),
      );
      assert.deepEqual(adapters(repo), adapters(bySync));
      assert.deepEqual(tree(repo), tree(bySync));
      await assertVerifyPasses(repo);
    });
  }

  it("prints a line per change and a summary, then nothing to change", (t) => {
    const repo = copyRepo(synced);
    write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
    rmSync(join(repo, ".agents/skills/team-notes"), { recursive: true });
    const first = runner(repo, ["sync"]);
    assert.equal(first.code, 0);
    t.assert.snapshot(first.out);
    const before = tree(repo);
    const second = runner(repo, ["sync"]);
    assert.equal(second.code, 0);
    assert.equal(second.out, "Nothing to change.\n");
    assert.deepEqual(tree(repo), before);
  });

  it("runs from the committed runner, from another folder", async () => {
    const repo = copyRepo(synced);
    write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
    const result = spawnRunner(repo, ["sync"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /^create {2}\.claude\/skills\/fresh\/SKILL\.md$/m,
    );
    await assertVerifyPasses(repo);
  });

  it("never touches a copy of a pack-owned skill", () => {
    const repo = copyRepo(synced);
    write(repo, PACK_COPY, "Edited by hand.\n");
    write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
    const packKeys = (repo: string): [string, string][] =>
      Object.entries(adapters(repo)).filter(([key]) =>
        key.startsWith(".claude/skills/example-skill/"),
      );
    const earlier = packKeys(repo);
    const result = runner(repo, ["sync"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(text(repo, PACK_COPY), "Edited by hand.\n");
    assert.deepEqual(packKeys(repo), earlier);
    assert.doesNotMatch(result.out, /example-skill/);
  });

  const refusals: [label: string, change: (repo: string) => void][] = [
    [
      "the lockfile is missing",
      (repo) => {
        unlinkSync(join(repo, LOCKFILE_PATH));
      },
    ],
    [
      "the lockfile is not valid",
      (repo) => {
        write(repo, LOCKFILE_PATH, "{ not json");
      },
    ],
    [
      "the keelson file is missing",
      (repo) => {
        unlinkSync(join(repo, CONFIG_PATH));
      },
    ],
    [
      "the keelson file is not valid",
      (repo) => {
        write(repo, CONFIG_PATH, '{ "schema": 1 }\n');
      },
    ],
    [
      "the keelson file names an agent the agent table does not have",
      (repo) => {
        editJson(repo, CONFIG_PATH, (config) => {
          config.agents = ["claude-code", "no-such-agent"];
        });
      },
    ],
    [
      "a second skills folder holds a file keelson did not write",
      (repo) => {
        write(repo, ".claude/skills/own-skill/SKILL.md", "Mine.\n");
      },
    ],
    [
      "a project skill has a path that is not plain",
      (repo) => {
        write(repo, ".agents/skills/team-notes/my notes.md", "Notes.\n");
      },
    ],
  ];
  for (const [label, change] of refusals) {
    it(`refuses, writing nothing, when ${label}`, (t) => {
      const repo = copyRepo(synced);
      change(repo);
      write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
      const before = tree(repo);
      const result = runner(repo, ["sync"]);
      assert.equal(result.code, 1);
      assert.equal(result.out, "");
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(result.err);
    });
  }

  it("below the Node floor prints one line and writes nothing, in CI too", (t) => {
    const repo = copyRepo(synced);
    write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
    const before = tree(repo);
    for (const env of [{}, { CI: "true" }]) {
      const result = runner(repo, ["sync"], { nodeVersion: "20.18.1", env });
      assert.equal(result.code, 0);
      assert.equal(result.out, "");
      assert.equal(result.err.split("\n").length, 2);
      t.assert.snapshot(result.err);
    }
    assert.deepEqual(tree(repo), before);
  });

  for (const argv of [
    ["sync", "--json"],
    ["sync", "extra"],
    ["--json", "sync"],
  ]) {
    it(`exits 2 for ${argv.join(" ")}`, () => {
      const repo = copyRepo(synced);
      mkdirSync(join(repo, ".agents/skills/fresh"));
      write(repo, ".agents/skills/fresh/SKILL.md", "---\nname: fresh\n---\n");
      const before = tree(repo);
      const result = runner(repo, argv);
      assert.equal(result.code, 2);
      assert.equal(result.out, "");
      assert.deepEqual(tree(repo), before);
    });
  }
});
