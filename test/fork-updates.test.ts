// What update, outdated and list report about a fork (ADR 0071): update
// leaves it alone, and says when the pack it came from has a newer version
// and when the fork is still unmodified. The source is a local bare git
// repository that the keelson file names by an https URL.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import {
  release,
  rulePack,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { editJson, run, setup, text, tree, write } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const RULE = ".agents/rules/notes.md";

interface Forked {
  readonly repo: string;
  readonly env: Record<string, string>;
  readonly source: SourceRepository;
}

/** A repository with acme/notes 1.0.0 added from a git source, then forked. */
async function forked(): Promise<Forked> {
  const source = release(sourceRepository(), rulePack("notes"));
  const repo = setup({
    [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL } }, null, 2)}\n`,
  });
  const env = servedEnv({ [URL]: source });
  for (const args of [
    ["add", "--yes", "acme/notes"],
    ["fork", "--yes", "acme/notes"],
  ]) {
    const result = await run(repo, args, { io: { env } });
    assert.equal(result.code, 0, result.err);
  }
  return { repo, env, source };
}

/** Releases acme/notes at `version`, with its rule's last line changed. */
function releaseNotes(source: SourceRepository, version: string): void {
  const files = rulePack("notes", { version });
  const rule = "packs/notes/rules/notes.md";
  files[rule] = `${files[rule] ?? ""}Version ${version}.\n`;
  release(source, files);
}

interface OutdatedData {
  readonly behind: boolean;
  readonly forks: readonly {
    name: string;
    from: string;
    version: string;
    newer?: string;
    unmodified: boolean;
  }[];
}

async function outdated(
  forkedRepo: Forked,
): Promise<{ code: number; data: OutdatedData }> {
  const result = await run(forkedRepo.repo, ["outdated", "--json"], {
    io: { env: forkedRepo.env },
  });
  return { code: result.code, data: JSON.parse(result.out) as OutdatedData };
}

describe("update and outdated with a fork", () => {
  it("report the pack's newer version and an unmodified fork, without counting as behind", async (t) => {
    const repo = await forked();
    releaseNotes(repo.source, "1.1.0");
    releaseNotes(repo.source, "2.0.0-beta.1");
    const { code, data } = await outdated(repo);
    assert.equal(code, 0);
    assert.equal(data.behind, false);
    assert.deepEqual(data.forks, [
      {
        name: "notes",
        from: "acme/notes",
        version: "1.0.0",
        newer: "1.1.0",
        unmodified: true,
      },
    ]);
    const text = await run(repo.repo, ["outdated"], { io: { env: repo.env } });
    assert.equal(text.code, 0);
    t.assert.snapshot(text.out);
  });

  it("report an edited fork as modified, and say nothing of a version that is not newer", async () => {
    const repo = await forked();
    write(repo.repo, RULE, `${text(repo.repo, RULE)}Our own line.\n`);
    const { data } = await outdated(repo);
    assert.deepEqual(data.forks, [
      {
        name: "notes",
        from: "acme/notes",
        version: "1.0.0",
        unmodified: false,
      },
    ]);
  });

  it("update leaves the fork alone and exits 0", async (t) => {
    const repo = await forked();
    releaseNotes(repo.source, "1.1.0");
    const before = tree(repo.repo);
    const result = await run(repo.repo, ["update", "--yes"], {
      io: { env: repo.env },
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo.repo), before);
  });

  for (const name of ["notes", "acme/notes"]) {
    it(`update ${name} says the fork is left alone and exits 0`, async (t) => {
      const repo = await forked();
      const result = await run(repo.repo, ["update", "--yes", name], {
        io: { env: repo.env },
      });
      assert.equal(result.code, 0, result.err);
      t.assert.snapshot(result.out);
    });
  }

  it("give a note when the fork's source is not in the keelson file", async (t) => {
    const repo = await forked();
    editJson(repo.repo, CONFIG_PATH, (config) => {
      config.sources = {};
    });
    const result = await run(repo.repo, ["outdated"], {
      io: { env: repo.env },
    });
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
  });

  it("let source remove take the source a fork came from", async () => {
    const repo = await forked();
    const removed = await run(
      repo.repo,
      ["source", "remove", "--yes", "acme"],
      {
        io: { env: repo.env },
      },
    );
    assert.equal(removed.code, 0, removed.err);
    const outdatedRun = await run(repo.repo, ["outdated"], {
      io: { env: repo.env },
    });
    assert.equal(outdatedRun.code, 0, outdatedRun.err);
    assert.match(outdatedRun.out, /The source acme of the fork notes/);
  });

  it("never check a fork's base tag for having moved", async () => {
    const repo = await forked();
    repo.source.write({ "README.md": "moved\n" });
    repo.source.commit();
    repo.source.tag("notes", "1.0.0").publish();
    const { code, data } = await outdated(repo);
    assert.equal(code, 0);
    assert.equal(data.forks[0]?.unmodified, true);
  });
});

describe("list", () => {
  it("shows a fork as unmodified until its files change", async (t) => {
    const repo = await forked();
    const lock = JSON.parse(text(repo.repo, LOCKFILE_PATH)) as Lockfile;
    assert.ok(lock.forks?.notes !== undefined);
    const before = await run(repo.repo, ["list"]);
    t.assert.snapshot(before.out);
    write(repo.repo, RULE, "Ours.\n");
    const after = JSON.parse(
      (await run(repo.repo, ["list", "--json"])).out,
    ) as {
      forks: { unmodified: boolean }[];
    };
    assert.deepEqual(
      after.forks.map((fork) => fork.unmodified),
      [false],
    );
  });
});
