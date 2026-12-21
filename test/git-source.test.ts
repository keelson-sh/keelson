// Git sources: listing versions from tags, fetching one version into a
// temporary bare repository, reading its files from git's object store, and
// the moved-tag check (docs/spec/lockfile-and-updates.md#fetch-mechanics).
// Every source is a local bare repository reached through an https URL.

import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CommandError } from "../src/cli/command.ts";
import {
  checkMovedTags,
  fetchHead,
  fetchVersion,
  gitResolver,
  parseTagListing,
} from "../src/cli/git-source.ts";
import { runGit } from "../src/cli/git.ts";
import { resolveLocal } from "../src/cli/local-source.ts";
import type {
  ResolvedPack,
  Resolution,
  SourceListing,
} from "../src/cli/resolver.ts";
import { newestRelease, updateChoice } from "../src/cli/versions.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import {
  FIXTURE_SOURCE,
  fixtureRepository,
  git,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { tempDir } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const source = { name: "acme", location: URL };

/** A git resolver for `repository`, served at URL. */
function resolverOf(
  repository: SourceRepository,
): ReturnType<typeof gitResolver> {
  return gitResolver(servedEnv({ [URL]: repository }));
}

function packOf(resolution: Resolution): ResolvedPack {
  assert.ok(resolution.kind === "pack", resolution.kind);
  return resolution.pack;
}

/** The versions of each name in a listing, newest first. */
function versionsOf(listing: SourceListing): Record<string, string[]> {
  return Object.fromEntries(
    [...listing.versions].map(([name, list]) => [
      name,
      list.map(({ version }) => version),
    ]),
  );
}

/** Rejects unless the promise fails with a CommandError; returns its message, fix and details. */
async function commandError(promise: Promise<unknown>): Promise<string[]> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof CommandError, String(error));
    return [error.message, ...error.details, error.fix];
  }
  assert.fail("no CommandError");
}

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);

describe("parsing the tag listing", () => {
  it("keeps only tags of the exact shape keelson/<name>/v<semver>, newest first", () => {
    const listing = parseTagListing(
      [
        `${A}\trefs/tags/keelson/example-pack/v1.0.0`,
        `${B}\trefs/tags/keelson/example-pack/v1.10.0`,
        `${C}\trefs/tags/keelson/example-pack/v1.2.0-beta.1`,
        `${A}\trefs/tags/keelson/Example/v1.0.0`,
        `${A}\trefs/tags/keelson/example-pack/1.0.0`,
        `${A}\trefs/tags/keelson/example-pack/v1.0`,
        `${A}\trefs/tags/keelson/team/example-pack/v1.0.0`,
        `${A}\trefs/tags/keelson/${"a".repeat(65)}/v1.0.0`,
        `${A}\trefs/tags/keelson/example-pack`,
        `${A}\trefs/tags/v1.0.0`,
        `${A}\trefs/heads/keelson/example-pack/v9.0.0`,
        "",
      ].join("\n"),
    );
    assert.deepEqual(versionsOf(listing), {
      "example-pack": ["1.10.0", "1.2.0-beta.1", "1.0.0"],
    });
    assert.equal(listing.unreadable.size, 0);
  });

  it("peels an annotated tag to the commit its ^{} line names", () => {
    const listing = parseTagListing(
      [
        `${A}\trefs/tags/keelson/example-pack/v1.0.0`,
        `${B}\trefs/tags/keelson/example-pack/v1.0.0^{}`,
      ].join("\n"),
    );
    assert.deepEqual(listing.versions.get("example-pack"), [
      { version: "1.0.0", commit: B },
    ]);
  });
});

describe("choosing a version", () => {
  const offered = (...versions: string[]) =>
    versions.map((version) => ({ version, commit: A }));

  it("picks the newest version that is not a pre-release, of any major", () => {
    assert.equal(
      newestRelease(offered("1.0.0", "3.0.0-rc.1", "2.1.0", "2.0.0"))?.version,
      "2.1.0",
    );
  });

  it("picks none when every version is a pre-release", () => {
    assert.equal(
      newestRelease(offered("1.0.0-beta.1", "2.0.0-rc.1")),
      undefined,
    );
  });

  describe("for an update", () => {
    const versions = (choice: ReturnType<typeof updateChoice>) => ({
      current: choice.current?.version,
      sameMajor: choice.sameMajor?.version,
      major: choice.major?.version,
    });

    it("offers the newest same-major release and the newest release of the newest major, never a pre-release", () => {
      const listed = offered(
        "1.0.0",
        "1.1.0",
        "1.2.0-rc.1",
        "2.0.0",
        "3.0.0",
        "3.1.0",
        "4.0.0-beta.1",
      );
      assert.deepEqual(versions(updateChoice("1.0.0", listed)), {
        current: "1.0.0",
        sameMajor: "1.1.0",
        major: "3.1.0",
      });
    });

    it("below 1.0.0, takes a raised second number as a major version and a raised third as a same-line release (ADR 0097)", () => {
      const listed = offered("0.1.0", "0.1.1", "0.2.0", "0.3.0", "1.0.0");
      assert.deepEqual(versions(updateChoice("0.1.0", listed)), {
        current: "0.1.0",
        sameMajor: "0.1.1",
        major: "1.0.0",
      });
      assert.deepEqual(
        versions(updateChoice("0.2.0", offered("0.2.0", "0.2.1", "0.3.0"))),
        { current: "0.2.0", sameMajor: "0.2.1", major: "0.3.0" },
      );
    });

    it("offers nothing newer for the newest release, and no current version when it is gone", () => {
      assert.deepEqual(
        versions(updateChoice("1.1.0", offered("1.0.0", "1.1.0"))),
        { current: "1.1.0", sameMajor: undefined, major: undefined },
      );
      assert.deepEqual(versions(updateChoice("1.0.0", offered("2.0.0"))), {
        current: undefined,
        sameMajor: undefined,
        major: "2.0.0",
      });
    });

    it("moves an installed pre-release to its release", () => {
      assert.deepEqual(
        versions(updateChoice("2.0.0-rc.1", offered("2.0.0", "2.0.0-rc.1"))),
        { current: "2.0.0-rc.1", sameMajor: "2.0.0", major: undefined },
      );
    });
  });
});

describe("listing a git source", () => {
  it("lists the source's tags with their commits, ignoring other tags and peeling annotated ones", async () => {
    const repository = sourceRepository().copy(
      join(FIXTURE_SOURCE, "packs/example-pack"),
      "packs/example-pack",
    );
    const first = repository.commit();
    repository.tag("example-pack", "1.0.0");
    repository.write({ "packs/example-pack/README.md": "Changed.\n" });
    const second = repository.commit();
    repository
      .tag("example-pack", "1.1.0", { annotated: true })
      .rawTag("keelson/example-pack/1.2.0")
      .rawTag("keelson/Other-Pack/v1.3.0")
      .rawTag("v2.0.0")
      .publish();
    const listing = await resolverOf(repository).list(source);
    assert.deepEqual(listing.versions.get("example-pack"), [
      { version: "1.1.0", commit: second },
      { version: "1.0.0", commit: first },
    ]);
    assert.equal(listing.versions.size, 1);
  });

  it("lists a source once per resolver", async () => {
    const repository = fixtureRepository();
    const resolver = resolverOf(repository);
    const first = await resolver.list(source);
    // Listing again would fail: the repository is no longer where the URL leads.
    renameSync(repository.bare, `${repository.bare}.moved`);
    await assert.rejects(resolverOf(repository).list(source), CommandError);
    assert.equal(await resolver.list(source), first);
  });

  it("says a source that cannot be reached cannot be reached, with git's message", async (t) => {
    const env = servedEnv({ [URL]: join(tempDir(), "missing.git") });
    const said = await commandError(gitResolver(env).list(source));
    assert.match(said[0] ?? "", /acme/);
    assert.ok(said.length > 2, "git's stderr is in the details");
    t.assert.snapshot([said[0], said.at(-1)]);
  });

  it("says git is not installed when it cannot be found", async (t) => {
    const env = { PATH: tempDir() };
    const said = await commandError(gitResolver(env).list(source));
    t.assert.snapshot(said);
  });
});

describe("resolving from a git source", () => {
  const repository = fixtureRepository();

  it("reads a pack's files byte for byte at its tag's commit, with its version and hash", async () => {
    const resolver = resolverOf(repository);
    const pack = packOf(
      await resolver.resolve(source, "example-pack", "1.0.0"),
    );
    assert.equal(pack.version, "1.0.0");
    assert.equal(
      pack.commit,
      repository.commitOf("keelson/example-pack/v1.0.0"),
    );
    for (const [path, bytes] of pack.files) {
      assert.deepEqual(
        Buffer.from(bytes),
        readFileSync(join(FIXTURE_SOURCE, "packs/example-pack", path)),
        path,
      );
    }
    assert.equal(
      pack.hash,
      packOf(resolveLocal(FIXTURE_SOURCE, "fixture", "example-pack")).hash,
    );
  });

  it("reads a bundle's bundle.json at its tag's commit", async () => {
    const resolution = await resolverOf(repository).resolve(
      source,
      "starter",
      "1.0.0",
    );
    assert.ok(resolution.kind === "bundle");
    assert.equal(resolution.bundle.bundle.name, "starter");
    assert.deepEqual(resolution.bundle.bundle.packs, [
      "example-pack",
      "helper-pack",
    ]);
    assert.equal(
      resolution.bundle.commit,
      repository.commitOf("keelson/starter/v1.0.0"),
    );
  });

  it("says a version or name without a tag is not found, without fetching", async () => {
    const resolver = resolverOf(repository);
    for (const [name, version] of [
      ["example-pack", "9.0.0"],
      ["missing-pack", "1.0.0"],
    ] as const) {
      assert.deepEqual(await resolver.resolve(source, name, version), {
        kind: "not-found",
      });
    }
  });

  it("keeps CR bytes and reads packs under the root keelson-source.json names", async () => {
    const crlf = "# Example rule\r\n\r\nWrite tests first.\r\n";
    const rooted = sourceRepository()
      .copy(
        join(FIXTURE_SOURCE, "packs/example-pack"),
        "agents/packs/example-pack",
      )
      .write({
        "keelson-source.json": '{ "schema": 1, "root": "agents" }\n',
        "agents/packs/example-pack/rules/example-rule.md": crlf,
        "README.md": "Not a pack.\n",
      });
    rooted.commit();
    rooted.tag("example-pack", "1.0.0").publish();
    const pack = packOf(
      await resolverOf(rooted).resolve(source, "example-pack", "1.0.0"),
    );
    assert.deepEqual(
      pack.files.get("rules/example-rule.md"),
      Buffer.from(crlf, "utf8"),
    );
  });

  it("returns a pack whose manifest cannot be read as invalid, with the findings", async () => {
    const broken = sourceRepository().write({
      "packs/broken-pack/pack.json": "{ not json\n",
    });
    broken.commit();
    broken.tag("broken-pack", "1.0.0").publish();
    const resolution = await resolverOf(broken).resolve(
      source,
      "broken-pack",
      "1.0.0",
    );
    assert.ok(resolution.kind === "invalid");
    assert.ok(resolution.findings.length > 0);
  });

  it("refuses a manifest whose version is not the tag's, naming both", async (t) => {
    const mismatched = sourceRepository().copy(
      join(FIXTURE_SOURCE, "packs/example-pack"),
      "packs/example-pack",
    );
    mismatched.commit();
    mismatched.tag("example-pack", "1.1.0").publish();
    const said = await commandError(
      resolverOf(mismatched).resolve(source, "example-pack", "1.1.0"),
    );
    assert.ok(said.some((line) => line.includes("1.1.0")));
    assert.ok(said.some((line) => line.includes("1.0.0")));
    t.assert.snapshot(said);
  });

  it("refuses a commit with a path that has a .. part, which git never writes", async (t) => {
    const crafted = sourceRepository();
    const blob = git(crafted.work, ["hash-object", "-w", "--stdin"], "x\n");
    const tree = git(crafted.work, ["mktree"], `100644 blob ${blob}\t..\n`);
    const commit = git(crafted.work, ["commit-tree", tree, "-m", "Crafted"]);
    crafted.tag("example-pack", "1.0.0", { at: commit }).publish();
    t.assert.snapshot(
      await commandError(
        resolverOf(crafted).resolve(source, "example-pack", "1.0.0"),
      ),
    );
  });

  it("refuses a tag whose commit has no pack of its name, or is not a source", async (t) => {
    const empty = sourceRepository().write({
      "packs/other-pack/pack.json": "{}\n",
    });
    empty.commit();
    empty.tag("example-pack", "1.0.0");
    empty.write({ "packs/other-pack": null, "README.md": "Nothing.\n" });
    empty.commit();
    empty.tag("example-pack", "2.0.0").publish();
    for (const version of ["1.0.0", "2.0.0"]) {
      t.assert.snapshot(
        await commandError(
          resolverOf(empty).resolve(source, "example-pack", version),
        ),
      );
    }
  });
});

describe("the temporary repository", () => {
  const repository = fixtureRepository();
  const tag = {
    name: "example-pack",
    version: "1.0.0",
    commit: repository.commitOf("keelson/example-pack/v1.0.0"),
  };
  const env = servedEnv({ [URL]: repository });

  it("is a bare repository under the temp folder, removed after success", async () => {
    const temp = tempDir();
    const seen = await fetchVersion(
      env,
      source,
      tag,
      (tree) => {
        const [dir] = readdirSync(temp);
        assert.match(dir ?? "", /^keelson-fetch-/);
        assert.ok(readdirSync(join(temp, dir ?? "")).includes("HEAD"));
        return tree.exists("packs/example-pack/pack.json");
      },
      temp,
    );
    assert.equal(seen, true);
    assert.deepEqual(readdirSync(temp), []);
  });

  it("is removed after a failure while reading, and after a failed fetch", async () => {
    const temp = tempDir();
    await assert.rejects(
      fetchVersion(
        env,
        source,
        tag,
        () => {
          throw new Error("read failed");
        },
        temp,
      ),
      /read failed/,
    );
    assert.deepEqual(readdirSync(temp), []);
    await assert.rejects(
      fetchVersion(env, source, { ...tag, version: "9.0.0" }, () => 1, temp),
      CommandError,
    );
    assert.deepEqual(readdirSync(temp), []);
  });

  it("refuses a fetched commit other than the listed one, showing both", async (t) => {
    const temp = tempDir();
    const said = await commandError(
      fetchVersion(env, source, { ...tag, commit: A }, () => 1, temp),
    );
    assert.ok(said.some((line) => line.includes(A)));
    assert.ok(said.some((line) => line.includes(tag.commit)));
    t.assert.snapshot(said[0]);
    assert.deepEqual(readdirSync(temp), []);
  });
});

describe("reading a source's default branch", () => {
  it("reads HEAD's files, untagged commits included, and removes the temporary repository", async () => {
    const repository = fixtureRepository();
    repository.write({ "untagged.txt": "new\n" });
    const head = repository.commit("An untagged commit");
    repository.publish();
    const temp = tempDir();
    const seen = await fetchHead(
      servedEnv({ [URL]: repository }),
      source,
      (tree, commit) => ({
        commit,
        untagged: tree.read("untagged.txt").toString("utf8"),
        pack: tree.exists("packs/example-pack/pack.json"),
      }),
      temp,
    );
    assert.deepEqual(seen, { commit: head, untagged: "new\n", pack: true });
    assert.deepEqual(readdirSync(temp), []);
  });

  it("says the source cannot be reached when the fetch fails", async (t) => {
    const temp = tempDir();
    const said = await commandError(
      fetchHead(
        servedEnv({ [URL]: join(tempDir(), "missing.git") }),
        source,
        () => 1,
        temp,
      ),
    );
    t.assert.snapshot(said[0]);
    assert.deepEqual(readdirSync(temp), []);
  });
});

describe("the moved-tag check", () => {
  const listing: SourceListing = {
    versions: new Map([
      ["example-pack", [{ version: "1.0.0", commit: A }]],
      ["starter", [{ version: "1.0.0", commit: B }]],
    ]),
    unreadable: new Map(),
  };
  const lockfile = (
    packs: Record<string, [string, string]>,
    bundles: Record<string, [string, string]> = {},
  ): Lockfile => {
    const entry = ([version, commit]: [string, string]) => ({
      version,
      commit,
      hash: "0".repeat(64),
      files: {},
    });
    return {
      schema: 1,
      writtenBy: "keelson 0.0.0",
      agentTable: "2026-12-15",
      packs: Object.fromEntries(
        Object.entries(packs).map(([name, value]) => [name, entry(value)]),
      ),
      bundles: Object.fromEntries(
        Object.entries(bundles).map(([name, [version, commit]]) => [
          name,
          { version, commit },
        ]),
      ),
    };
  };

  it("passes when every locked version's tag is at the locked commit, or has no tag", () => {
    checkMovedTags(source, listing, undefined);
    checkMovedTags(
      source,
      listing,
      lockfile(
        {
          "acme/example-pack": ["1.0.0", A],
          "acme/helper-pack": ["2.0.0", C],
          "acme/other-pack": ["1.0.0", C],
          "dev/example-pack": ["1.0.0", C],
        },
        { "acme/starter": ["1.0.0", B] },
      ),
    );
  });

  it("stops on a pack or bundle whose tag moved, showing both commits", (t) => {
    try {
      checkMovedTags(
        source,
        listing,
        lockfile(
          { "acme/example-pack": ["1.0.0", C] },
          { "acme/starter": ["1.0.0", C] },
        ),
      );
      assert.fail("a moved tag passed");
    } catch (error) {
      assert.ok(error instanceof CommandError);
      const text = error.details.join("\n");
      for (const commit of [A, B, C]) assert.ok(text.includes(commit));
      t.assert.snapshot([error.message, ...error.details, error.fix]);
    }
  });
});

describe("running git", () => {
  it("passes input to git and returns its output", async () => {
    const out = await runGit(["hash-object", "--stdin"], {
      env: servedEnv({}),
      input: Buffer.from("x\n"),
      failure: { message: "failed", fix: "fix" },
    });
    assert.match(out.toString("utf8"), /^[0-9a-f]{40}\n$/);
  });

  it("fails with the given error and git's stderr as details", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, "empty"));
    const said = await commandError(
      runGit(["rev-parse", "--verify", "HEAD"], {
        env: servedEnv({}),
        cwd: join(dir, "empty"),
        failure: { message: "failed", fix: "fix" },
      }),
    );
    assert.equal(said[0], "failed");
    assert.equal(said.at(-1), "fix");
    assert.ok(said.length > 2);
  });
});
