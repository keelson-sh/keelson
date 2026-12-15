// Bundles as subscriptions (docs/spec/lockfile-and-updates.md#bundles-as-subscriptions):
// `add <bundle>`, `remove` of a bundle's pack and of a bundle, and the
// bundle's update. Each source is a local bare repository that the keelson
// file names by an https URL, built release by release.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { KeelsonConfig } from "../src/formats/config.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import {
  bundleFiles,
  fixtureRepository,
  git,
  release,
  rulePack,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { copyRepo, run, setup, text, tree } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const config = `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL } }, null, 2)}\n`;

/** A repository whose keelson file names `repository` as acme, and the env that serves it. */
function consumer(repository: SourceRepository): {
  repo: string;
  env: Record<string, string>;
} {
  return {
    repo: setup({ [CONFIG_PATH]: config }),
    env: servedEnv({ [URL]: repository }),
  };
}

function lockfileOf(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

function configOf(repo: string): KeelsonConfig {
  return JSON.parse(text(repo, CONFIG_PATH)) as KeelsonConfig;
}

/** Runs keelson in `repo` with `env`, answering `answers` when given. */
function runIn(
  repo: string,
  env: Record<string, string>,
  args: string[],
  answers?: boolean[],
) {
  return run(repo, args, {
    io: { env },
    ...(answers === undefined ? {} : { answers }),
  });
}

/** Runs keelson's verify in `repo` and checks it passes. */
async function verifies(repo: string): Promise<void> {
  const verify = await run(repo, ["verify"]);
  assert.equal(verify.code, 0, verify.out + verify.err);
}

/** Runs `args` with --yes and checks it passed. */
async function yes(
  repo: string,
  env: Record<string, string>,
  ...args: string[]
): Promise<void> {
  const result = await runIn(repo, env, [
    args[0] as string,
    "--yes",
    ...args.slice(1),
  ]);
  assert.equal(result.code, 0, result.err);
}

/** The lockfile's packs as name, version and via. */
function installed(repo: string): [string, string, string | undefined][] {
  return Object.entries(lockfileOf(repo).packs).map(([name, entry]) => [
    name,
    entry.version,
    entry.via,
  ]);
}

/** A source with p1, p2 and p3 at 1.0.0, and basics 1.0.0 listing p1 and p2. */
function basics(): SourceRepository {
  return release(sourceRepository(), {
    ...rulePack("p1"),
    ...rulePack("p2"),
    ...rulePack("p3"),
    ...bundleFiles("basics", "1.0.0", ["p1", "p2"]),
  });
}

/** A repository subscribed to acme/basics 1.0.0, with the source and env. */
async function subscribed(): Promise<{
  repository: SourceRepository;
  repo: string;
  env: Record<string, string>;
}> {
  const repository = basics();
  const { repo, env } = consumer(repository);
  await yes(repo, env, "add", "acme/basics");
  return { repository, repo, env };
}

describe("keelson add <bundle>", () => {
  it("subscribes and installs each listed pack through the bundle, and verify passes", async (t) => {
    const repository = basics();
    const { repo, env } = consumer(repository);
    const result = await runIn(repo, env, ["add", "--yes", "acme/basics"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
    ]);
    assert.deepEqual(lockfileOf(repo).bundles, {
      "acme/basics": {
        version: "1.0.0",
        commit: repository.commitOf("keelson/basics/v1.0.0"),
      },
    });
    assert.deepEqual(configOf(repo), {
      schema: 1,
      agents: [],
      sources: { acme: URL },
      bundles: { "acme/basics": {} },
    });
    await verifies(repo);
  });

  it("follows the newest bundle version that is not a pre-release, and installs each pack at its newest", async () => {
    const repository = basics();
    release(repository, {
      ...rulePack("p1", { version: "2.0.0" }),
      ...bundleFiles("basics", "1.1.0", ["p1", "p2", "p3"]),
    });
    release(repository, bundleFiles("basics", "2.0.0-rc.1", ["p3"]));
    const { repo, env } = consumer(repository);
    await yes(repo, env, "add", "acme/basics");
    assert.equal(lockfileOf(repo).bundles?.["acme/basics"]?.version, "1.1.0");
    assert.deepEqual(installed(repo), [
      ["acme/p1", "2.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
      ["acme/p3", "1.0.0", "acme/basics"],
    ]);
  });

  it("leaves a listed pack installed directly as a direct pack, at its version", async (t) => {
    const repository = basics();
    const { repo, env } = consumer(repository);
    await yes(repo, env, "add", "acme/p2");
    release(repository, rulePack("p2", { version: "1.1.0" }));
    const result = await runIn(repo, env, ["add", "--yes", "acme/basics"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", undefined],
    ]);
    assert.deepEqual(configOf(repo).packs, ["acme/p2"]);
  });

  it("leaves a listed pack installed through another bundle with that bundle", async () => {
    const repository = basics();
    release(repository, bundleFiles("extras", "1.0.0", ["p2", "p3"]));
    const { repo, env } = consumer(repository);
    await yes(repo, env, "add", "acme/basics");
    await yes(repo, env, "add", "acme/extras");
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
      ["acme/p3", "1.0.0", "acme/extras"],
    ]);
    assert.deepEqual(Object.keys(configOf(repo).bundles ?? {}), [
      "acme/basics",
      "acme/extras",
    ]);
  });

  it("writes a pack a bundle's pack requires into packs, saying which requires it", async (t) => {
    const repository = release(sourceRepository(), {
      ...rulePack("p1", { requires: ["p4"] }),
      ...rulePack("p2"),
      ...rulePack("p4"),
      ...bundleFiles("basics", "1.0.0", ["p1", "p2"]),
    });
    const { repo, env } = consumer(repository);
    const result = await runIn(repo, env, ["add", "--yes", "acme/basics"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
      ["acme/p4", "1.0.0", undefined],
    ]);
    assert.deepEqual(configOf(repo).packs, ["acme/p4"]);
    assert.deepEqual(lockfileOf(repo).packs["acme/p1"]?.requires, ["acme/p4"]);
  });

  it("installs a listed pack that another listed pack requires through the bundle", async () => {
    const repository = release(sourceRepository(), {
      ...rulePack("p1", { requires: ["p2"] }),
      ...rulePack("p2"),
      ...bundleFiles("basics", "1.0.0", ["p1", "p2"]),
    });
    const { repo, env } = consumer(repository);
    await yes(repo, env, "add", "acme/basics");
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
    ]);
    assert.equal(configOf(repo).packs, undefined);
  });

  it("offers the suggestions of the bundle's packs in a terminal", async () => {
    const repository = release(sourceRepository(), {
      ...rulePack("p1", { suggests: ["p3"] }),
      ...rulePack("p2"),
      ...rulePack("p3"),
      ...bundleFiles("basics", "1.0.0", ["p1", "p2"]),
    });
    const { repo, env } = consumer(repository);
    const result = await runIn(repo, env, ["add", "acme/basics"], [true, true]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions, [
      "Install acme/p3 too, which acme/p1 suggests?",
      "Apply this plan?",
    ]);
    assert.deepEqual(configOf(repo).packs, ["acme/p3"]);
    assert.equal(lockfileOf(repo).packs["acme/p3"]?.via, undefined);
  });

  it("leaves out a pack declined for the bundle in the keelson file", async () => {
    const repository = basics();
    const repo = setup({
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL }, bundles: { "acme/basics": { declined: ["acme/p2"] } } }, null, 2)}\n`,
    });
    const env = servedEnv({ [URL]: repository });
    await yes(repo, env, "add", "acme/basics");
    assert.deepEqual(installed(repo), [["acme/p1", "1.0.0", "acme/basics"]]);
    assert.deepEqual(configOf(repo).bundles, {
      "acme/basics": { declined: ["acme/p2"] },
    });
  });

  describe("refuses, exits 1 and writes nothing for", () => {
    /** Runs `add --yes <name>` in `repo`, checks it changed nothing, and returns stderr. */
    async function refused(
      repo: string,
      env: Record<string, string>,
      name: string,
    ): Promise<string> {
      const before = tree(repo);
      const result = await runIn(repo, env, ["add", "--yes", name]);
      assert.equal(result.code, 1, result.out);
      assert.deepEqual(tree(repo), before);
      return result.err;
    }

    it("a bundle with a pack that has hooks, from a git source that is not official", async (t) => {
      const { repo, env } = consumer(fixtureRepository());
      t.assert.snapshot(await refused(repo, env, "acme/starter"));
    });

    it("a bundle named with a version", async (t) => {
      const { repo, env } = consumer(basics());
      t.assert.snapshot(await refused(repo, env, "acme/basics@1.0.0"));
    });

    it("a subscribed bundle named with a version, without reading the source", async () => {
      const { repo } = await subscribed();
      const err = await refused(repo, { PATH: "" }, "acme/basics@1.0.0");
      assert.match(err, /a bundle is always followed/);
    });

    it("a bundle with only pre-release versions", async (t) => {
      const repository = release(sourceRepository(), {
        ...rulePack("p1"),
        ...bundleFiles("basics", "1.0.0-rc.1", ["p1"]),
      });
      const { repo, env } = consumer(repository);
      t.assert.snapshot(await refused(repo, env, "acme/basics"));
    });

    it("a bundle that lists a bundle", async (t) => {
      const repository = release(sourceRepository(), {
        ...rulePack("p1"),
        ...bundleFiles("inner", "1.0.0", ["p1"]),
        ...bundleFiles("basics", "1.0.0", ["p1", "inner"]),
      });
      const { repo, env } = consumer(repository);
      t.assert.snapshot(await refused(repo, env, "acme/basics"));
    });
  });
});

describe("keelson remove", () => {
  it("removes a pack that came through a bundle and records it as declined, and verify passes", async (t) => {
    const { repo, env } = await subscribed();
    const result = await runIn(repo, env, ["remove", "--yes", "acme/p2"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [["acme/p1", "1.0.0", "acme/basics"]]);
    assert.deepEqual(configOf(repo).bundles, {
      "acme/basics": { declined: ["acme/p2"] },
    });
    await verifies(repo);
  });

  it("removes a bundle with every pack that came through it, leaves direct packs, and verify passes", async (t) => {
    const { repo, env } = await subscribed();
    await yes(repo, env, "add", "acme/p3");
    const result = await runIn(repo, env, ["remove", "--yes", "acme/basics"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [["acme/p3", "1.0.0", undefined]]);
    assert.equal(lockfileOf(repo).bundles, undefined);
    assert.deepEqual(configOf(repo), {
      schema: 1,
      agents: [],
      sources: { acme: URL },
      packs: ["acme/p3"],
    });
    await verifies(repo);
  });

  it("removes a subscription the lockfile does not have from the keelson file only", async () => {
    const repo = setup({
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL }, bundles: { "acme/basics": { declined: ["acme/p2"] } } }, null, 2)}\n`,
    });
    const result = await run(repo, ["remove", "--yes", "acme/basics"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(configOf(repo), {
      schema: 1,
      agents: [],
      sources: { acme: URL },
    });
    assert.deepEqual(tree(repo).has(LOCKFILE_PATH), false);
  });

  it("refuses a bundle as a whole, writing nothing, when a pack that stays requires one of its packs or one has an edited file", async (t) => {
    const repository = release(sourceRepository(), {
      ...rulePack("p1"),
      ...rulePack("p2"),
      ...rulePack("p3", { requires: ["p1"] }),
      ...bundleFiles("basics", "1.0.0", ["p1", "p2"]),
    });
    const { repo, env } = consumer(repository);
    await yes(repo, env, "add", "acme/basics");
    await yes(repo, env, "add", "acme/p3");
    writeFileSync(join(repo, ".agents/rules/p2.md"), "Edited.\n");
    const before = tree(repo);
    const result = await runIn(repo, env, ["remove", "--yes", "acme/basics"]);
    assert.equal(result.code, 1);
    assert.equal(result.out, "");
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.err);
  });
});

/** Releases basics 1.1.0, which adds p3, into `repository`. */
function releaseMinor(repository: SourceRepository): void {
  release(repository, bundleFiles("basics", "1.1.0", ["p1", "p2", "p3"]));
}

/** Releases basics 2.0.0, which drops p1, into `repository`. */
function releaseMajor(repository: SourceRepository): void {
  release(repository, bundleFiles("basics", "2.0.0", ["p2", "p3"]));
}

/** A repository subscribed to basics 1.1.0, with p1, p2 and p3 through it, and 2.0.0 released. */
async function beforeMajor(): Promise<{
  repository: SourceRepository;
  repo: string;
  env: Record<string, string>;
}> {
  const repository = basics();
  releaseMinor(repository);
  const { repo, env } = consumer(repository);
  await yes(repo, env, "add", "acme/basics");
  releaseMajor(repository);
  return { repository, repo, env };
}

describe("keelson update of a bundle", () => {
  it("moves the bundle to a newer minor version, and reports a newly listed pack as left undone with --yes, exiting 1", async (t) => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(lockfileOf(repo).bundles?.["acme/basics"], {
      version: "1.1.0",
      commit: repository.commitOf("keelson/basics/v1.1.0"),
    });
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
    ]);
    await verifies(repo);
  });

  it("installs a newly listed pack through the bundle after a yes in a terminal", async (t) => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    await runIn(repo, env, ["update", "--yes"]);
    const result = await runIn(repo, env, ["update"], [true, true]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions, [
      "Install acme/p3, which the bundle acme/basics now lists?",
      "Apply this plan?",
    ]);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
      ["acme/p3", "1.0.0", "acme/basics"],
    ]);
    assert.equal(configOf(repo).packs, undefined);
    await verifies(repo);
  });

  it("records a newly listed pack as declined after a no, and never offers it again", async (t) => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    const result = await runIn(repo, env, ["update"], [false, true]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(configOf(repo).bundles, {
      "acme/basics": { declined: ["acme/p3"] },
    });
    assert.equal(lockfileOf(repo).bundles?.["acme/basics"]?.version, "1.1.0");
    const again = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(again.code, 0, again.err);
    assert.doesNotMatch(again.out, /p3/);
  });

  it("ignores pre-release bundle versions", async () => {
    const { repository, repo, env } = await subscribed();
    release(
      repository,
      bundleFiles("basics", "1.1.0-rc.1", ["p1", "p2", "p3"]),
    );
    const before = tree(repo);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(tree(repo), before);
  });

  it("leaves a newer major version undone with --yes, exiting 1", async (t) => {
    const { repo, env } = await beforeMajor();
    const before = tree(repo);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo), before);
  });

  it("moves to a newer major after a yes, and removes a pack it no longer lists after a yes", async (t) => {
    const { repo, env } = await beforeMajor();
    const result = await runIn(repo, env, ["update"], [true, true, true]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions, [
      "Update the bundle acme/basics from 1.1.0 to 2.0.0, a new major version?",
      "Remove acme/p1, which the bundle acme/basics no longer lists?",
      "Apply this plan?",
    ]);
    t.assert.snapshot(result.out);
    assert.equal(lockfileOf(repo).bundles?.["acme/basics"]?.version, "2.0.0");
    assert.deepEqual(installed(repo), [
      ["acme/p2", "1.0.0", "acme/basics"],
      ["acme/p3", "1.0.0", "acme/basics"],
    ]);
    assert.equal(tree(repo).has(".agents/rules/p1.md"), false);
    await verifies(repo);
  });

  it("keeps a pack the bundle no longer lists after a no, as a direct pack", async (t) => {
    const { repo, env } = await beforeMajor();
    const result = await runIn(repo, env, ["update"], [true, false, true]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", undefined],
      ["acme/p2", "1.0.0", "acme/basics"],
      ["acme/p3", "1.0.0", "acme/basics"],
    ]);
    assert.deepEqual(configOf(repo).packs, ["acme/p1"]);
    await verifies(repo);
  });

  it("does not remove a pack the bundle no longer lists when one of its files was edited, exiting 1", async (t) => {
    const { repo, env } = await beforeMajor();
    writeFileSync(join(repo, ".agents/rules/p1.md"), "Edited.\n");
    const result = await runIn(repo, env, ["update"], [true, true, true]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    assert.equal(lockfileOf(repo).bundles?.["acme/basics"]?.version, "2.0.0");
    assert.equal(lockfileOf(repo).packs["acme/p1"]?.via, "acme/basics");
  });

  it("does not remove a pack the bundle no longer lists while a pack that stays requires it", async () => {
    const repository = basics();
    releaseMinor(repository);
    release(repository, rulePack("p4", { requires: ["p1"] }));
    const { repo, env } = consumer(repository);
    await yes(repo, env, "add", "acme/basics");
    await yes(repo, env, "add", "acme/p4");
    releaseMajor(repository);
    const result = await runIn(repo, env, ["update"], [true, true, true]);
    assert.equal(result.code, 1, result.err);
    assert.match(result.out, /required by acme\/p4/);
    assert.equal(lockfileOf(repo).packs["acme/p1"]?.via, "acme/basics");
  });

  it("leaves a pack the bundle no longer lists as it is with --yes, exiting 1", async (t) => {
    const { repository, repo, env } = await subscribed();
    release(repository, bundleFiles("basics", "1.1.0", ["p2"]));
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.0.0", "acme/basics"],
    ]);
  });

  it("add on a subscribed bundle does what update of the bundle does", async () => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    const copy = copyRepo(repo);
    const added = await runIn(repo, env, ["add", "--yes", "acme/basics"]);
    const updated = await runIn(copy, env, ["update", "--yes", "acme/basics"]);
    assert.equal(added.code, 1, added.err);
    assert.deepEqual([added.code, added.out], [updated.code, updated.out]);
    assert.match(added.out, /acme\/p3/);
    assert.deepEqual(tree(repo), tree(copy));
  });

  it("update of a bundle leaves packs that did not come through it alone", async () => {
    const { repository, repo, env } = await subscribed();
    await yes(repo, env, "add", "acme/p3");
    release(repository, {
      ...rulePack("p2", { version: "1.1.0" }),
      ...rulePack("p3", { version: "1.1.0" }),
    });
    await yes(repo, env, "update", "acme/basics");
    assert.deepEqual(installed(repo), [
      ["acme/p1", "1.0.0", "acme/basics"],
      ["acme/p2", "1.1.0", "acme/basics"],
      ["acme/p3", "1.0.0", undefined],
    ]);
  });

  it("reports a locked bundle version gone from its source, and exits 0", async (t) => {
    const { repository, repo, env } = await subscribed();
    git(repository.work, ["tag", "-d", "keelson/basics/v1.0.0"]);
    git(repository.bare, ["tag", "-d", "keelson/basics/v1.0.0"]);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
  });

  it("stops add, update and outdated on a moved bundle tag, showing both commits", async (t) => {
    const { repository, repo, env } = await subscribed();
    const locked = repository.commitOf("keelson/basics/v1.0.0");
    repository.write({ "bundles/basics/README.md": "Moved.\n" });
    const moved = repository.commit("Move the tag");
    repository.tag("basics", "1.0.0").publish();
    const before = tree(repo);
    const errors = new Set<string>();
    for (const args of [
      ["add", "--yes", "acme/basics"],
      ["add", "--yes", "acme/p3"],
      ["update", "--yes"],
      ["outdated"],
    ]) {
      const result = await runIn(repo, env, args);
      assert.equal(result.code, 1, args.join(" "));
      assert.ok(
        result.err.includes(locked) && result.err.includes(moved),
        result.err,
      );
      errors.add(
        result.err.replaceAll(locked, "<locked>").replaceAll(moved, "<moved>"),
      );
    }
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot([...errors]);
  });
});

describe("keelson outdated with a bundle", () => {
  it("counts a bundle with a newer version as behind, and puts bundles in --json", async (t) => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    const result = await runIn(repo, env, ["outdated"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    const json = await runIn(repo, env, ["outdated", "--json"]);
    assert.equal(json.code, 1, json.err);
    const report = JSON.parse(json.out) as {
      behind: boolean;
      bundles: {
        name: string;
        installed: string;
        version?: string;
        offered: string[];
      }[];
    };
    assert.equal(report.behind, true);
    assert.deepEqual(
      report.bundles.map(({ name, installed: at, version, offered }) => ({
        name,
        installed: at,
        version,
        offered,
      })),
      [
        {
          name: "acme/basics",
          installed: "1.0.0",
          version: "1.1.0",
          offered: ["acme/p3"],
        },
      ],
    );
  });

  it("counts a newer major version of a bundle as behind", async () => {
    const { repo, env } = await beforeMajor();
    const result = await runIn(repo, env, ["outdated", "--json"]);
    assert.equal(result.code, 1, result.err);
    const report = JSON.parse(result.out) as {
      bundles: { major?: string }[];
    };
    assert.equal(report.bundles[0]?.major, "2.0.0");
  });

  it("counts a pack the bundle still offers as behind, with the bundle at its newest version", async (t) => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    await runIn(repo, env, ["update", "--yes"]);
    assert.equal(lockfileOf(repo).bundles?.["acme/basics"]?.version, "1.1.0");
    const result = await runIn(repo, env, ["outdated"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    const json = JSON.parse(
      (await runIn(repo, env, ["outdated", "--json"])).out,
    ) as { behind: boolean };
    assert.equal(json.behind, true);
  });

  it("is not behind once the offered pack is declined", async () => {
    const { repository, repo, env } = await subscribed();
    releaseMinor(repository);
    const declined = await runIn(repo, env, ["update"], [false, true]);
    assert.equal(declined.code, 0, declined.err);
    const result = await runIn(repo, env, ["outdated"]);
    assert.equal(result.code, 0, result.out);
  });

  it("is not behind when the bundle is at its newest version", async () => {
    const { repo, env } = await subscribed();
    const result = await runIn(repo, env, ["outdated"]);
    assert.equal(result.code, 0, result.err);
  });
});

describe("keelson list and why with a bundle", () => {
  it("show the bundle a pack came through", async (t) => {
    const { repo, env } = await subscribed();
    await yes(repo, env, "add", "acme/p3");
    const list = await run(repo, ["list"]);
    assert.equal(list.code, 0, list.err);
    const listed = JSON.parse((await run(repo, ["list", "--json"])).out) as {
      packs: { name: string; via: string | null }[];
      bundles: { name: string; version: string }[];
    };
    assert.deepEqual(
      listed.packs.map(({ name, via }) => [name, via]),
      [
        ["acme/p1", "acme/basics"],
        ["acme/p2", "acme/basics"],
        ["acme/p3", null],
      ],
    );
    assert.deepEqual(listed.bundles, [
      { name: "acme/basics", version: "1.0.0" },
    ]);
    const why = await run(repo, ["why", ".agents/rules/p1.md"]);
    const whyJson = JSON.parse(
      (await run(repo, ["why", "--json", ".agents/rules/p1.md"])).out,
    ) as { via?: string };
    assert.equal(whyJson.via, "acme/basics");
    t.assert.snapshot({ list: list.out, why: why.out });
  });
});
