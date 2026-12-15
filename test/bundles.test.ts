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
  release,
  rulePack,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { run, setup, text, tree } from "./repo-helpers.ts";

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
