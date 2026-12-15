// The done criteria of roadmap stage 3, "Git sources and update"
// (docs/roadmap.md):
//
//   1. A test source with two versions of a pack and one major bump works
//      end to end.
//   2. A moved tag is caught.
//   3. A pack installs from a throwaway private repository.
//
// The first two are shown here, through the CLI. The source is a git
// repository built at run time, whose versions are tagged by
// `keelson release` itself and published to a local bare repository, which
// a test-only global git configuration puts behind an https URL. Each write
// in the consuming repository is followed by both `keelson verify` and the
// installed runner, `node .agents/keelson/runner.mjs verify`, as CI runs it.
// No test uses the network.
//
// The third needs the network and a real private repository with its
// credentials, so no test can show it. It is run by hand before the stage
// is called done: a throwaway private repository is created on a git host,
// a pack is released into it, and `keelson source add` and `keelson add`
// install the pack from it through the person's own git credentials, after
// which `keelson verify` passes.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import type { KeelsonConfig } from "../src/formats/config.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  bundleFiles,
  git,
  rulePack,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { run, setup, spawnRunner, tree, type Run } from "./repo-helpers.ts";

/** The source's URL, served from a local bare repository. */
const URL = "https://git.example.com/acme/packs.git";

const SKILL = ".agents/skills/notes-skill/SKILL.md";
const RULE = ".agents/rules/notes.md";

/**
 * The files of the pack `notes` at `version`, as a source holds them: a
 * rule whose last line is `rule`, an auto skill unless `skill` is false,
 * and `requires: ["drafts"]`. Files left out are `null`, so writing them
 * into a source deletes them.
 */
function notes(
  version: string,
  rule: string,
  skill = true,
): Record<string, string | null> {
  const manifest = {
    schema: 1,
    name: "notes",
    version,
    description: "Rules and a skill for short meeting notes.",
    license: "MIT",
    ...(skill ? { skills: [{ name: "notes-skill", invocation: "auto" }] } : {}),
    rules: ["rules/notes.md"],
    requires: ["drafts"],
  };
  return {
    "packs/notes/pack.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "packs/notes/rules/notes.md": `---\ndescription: Meeting notes. Read before editing notes files.\napplies-to: ["**/notes/**"]\n---\n\n${rule}\n`,
    "packs/notes/skills/notes-skill/SKILL.md": skill
      ? "---\nname: notes-skill\ndescription: Writes meeting notes as a list of decisions, one per line.\n---\n\n# Notes skill\n\nWrite each decision on its own line.\n"
      : null,
  };
}

/** The environment keelson runs in: the source's URL served from its bare repository. */
function envFor(source: SourceRepository): Record<string, string> {
  return servedEnv({ [URL]: source });
}

/**
 * Commits `files` into `source`, runs `keelson release --yes` in it, and
 * publishes the tags it made. Returns the release's run.
 */
async function released(
  source: SourceRepository,
  files: Readonly<Record<string, string | null>>,
): Promise<Run> {
  source.write(files).commit();
  const result = await run(source.work, ["release", "--yes"], {
    io: { env: servedEnv({}) },
  });
  source.publish();
  return result;
}

/** The keelson tags published in `source`, sorted. */
function tagsOf(source: SourceRepository): string[] {
  const listed = git(source.bare, ["tag", "--list", "keelson/*"]);
  return listed === "" ? [] : listed.split("\n").sort();
}

function lockfileOf(repo: string): Lockfile {
  return JSON.parse(
    readFileSync(join(repo, LOCKFILE_PATH), "utf8"),
  ) as Lockfile;
}

function configOf(repo: string): KeelsonConfig {
  return JSON.parse(
    readFileSync(join(repo, CONFIG_PATH), "utf8"),
  ) as KeelsonConfig;
}

/** Each locked pack's version and the bundle it came through. */
function packsOf(repo: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(lockfileOf(repo).packs).map(([name, entry]) => [
      name,
      entry.via === undefined
        ? entry.version
        : `${entry.version} via ${entry.via}`,
    ]),
  );
}

/** What both verifiers said after one write: exit codes and finding rule ids. */
interface Verified {
  readonly keelson: readonly [code: number, rules: readonly string[]];
  readonly runner: readonly [code: number, rules: readonly string[]];
}

/** Runs `keelson verify --json` and the repository's runner with `verify --json`. */
async function verifyBoth(repo: string): Promise<Verified> {
  const cli = await run(repo, ["verify", "--json"]);
  const runner = spawnRunner(repo, ["verify", "--json"]);
  const rules = (json: string): string[] =>
    (JSON.parse(json) as VerifyReport).findings.map((f) => f.rule);
  return {
    keelson: [cli.code, rules(cli.out)],
    runner: [runner.status ?? -1, rules(runner.stdout)],
  };
}

describe("stage 3 done criteria", () => {
  describe("1. a test source with two versions of a pack and one major bump works end to end", () => {
    const source = sourceRepository();
    let repo = "";
    let env: Record<string, string> = {};
    /** Each step of the story, by name, in order. */
    const steps = new Map<string, Run>();
    /** The lockfile's packs after each write. */
    const packs = new Map<string, Record<string, string>>();
    /** What both verifiers said after each write. */
    const verified = new Map<string, Verified>();
    /** The tags after each release. */
    const tags = new Map<string, string[]>();
    /** The repository's files before and after the first outdated. */
    let aroundOutdated: Map<string, string>[] = [];

    /** The recorded run of the step `name`. */
    function got(name: string): Run {
      const result = steps.get(name);
      assert.ok(result !== undefined, name);
      return result;
    }

    /** Runs one step in the consuming repository and records it. */
    async function step(
      name: string,
      args: string[],
      answers?: boolean[],
    ): Promise<Run> {
      const result = await run(repo, args, {
        io: { env },
        ...(answers === undefined ? {} : { answers }),
      });
      steps.set(name, result);
      return result;
    }

    /** Runs a step that writes, then records the packs and both verifiers. */
    async function write(
      name: string,
      args: string[],
      answers?: boolean[],
    ): Promise<void> {
      await step(name, args, answers);
      packs.set(name, packsOf(repo));
      verified.set(name, await verifyBoth(repo));
    }

    before(async () => {
      env = envFor(source);
      // 1.0.0 of notes, which requires drafts; and the bundle starter,
      // which lists tips. more is in the source, in no bundle yet.
      steps.set(
        "release 1.0.0",
        await released(source, {
          ...notes("1.0.0", "Keep notes short."),
          ...rulePack("drafts"),
          ...rulePack("tips"),
          ...rulePack("more"),
          ...bundleFiles("starter", "1.0.0", ["tips"]),
        }),
      );
      tags.set("release 1.0.0", tagsOf(source));

      repo = setup();
      await step("source add", ["source", "add", "--yes", "acme", URL]);
      await write("add notes", ["add", "--yes", "acme/notes"]);
      await write("add starter", ["add", "--yes", "acme/starter"]);

      // A minor: notes 1.1.0 rewords its rule; starter 1.1.0 adds more.
      steps.set(
        "release 1.1.0",
        await released(source, {
          ...notes("1.1.0", "Keep notes very short."),
          ...bundleFiles("starter", "1.1.0", ["tips", "more"]),
        }),
      );
      tags.set("release 1.1.0", tagsOf(source));

      // A major: notes drops its skill. Under a minor bump release refuses.
      steps.set(
        "release 1.2.0",
        await released(source, notes("1.2.0", "Keep notes very short.", false)),
      );
      tags.set("release 1.2.0", tagsOf(source));
      steps.set(
        "release 2.0.0",
        await released(source, notes("2.0.0", "Keep notes very short.", false)),
      );
      tags.set("release 2.0.0", tagsOf(source));

      aroundOutdated = [tree(repo)];
      await step("outdated, behind", ["outdated"]);
      aroundOutdated.push(tree(repo));
      await write("update --yes", ["update", "--yes"]);
      await write("update in a terminal", ["update"], [true, true, true]);
      await step("outdated, up to date", ["outdated"]);
    });

    it("tags each version with keelson release, and refuses a major-level change under a minor bump", () => {
      for (const name of ["release 1.0.0", "release 1.1.0", "release 2.0.0"]) {
        const result = got(name);
        assert.equal(result.code, 0, `${name}: ${result.out}${result.err}`);
      }
      const notRaised = got("release 1.2.0");
      assert.equal(notRaised.code, 1, notRaised.out);
      assert.match(notRaised.out, /major-not-raised/);
      assert.deepEqual(tags.get("release 1.2.0"), tags.get("release 1.1.0"));
      assert.deepEqual(tags.get("release 2.0.0"), [
        "keelson/drafts/v1.0.0",
        "keelson/more/v1.0.0",
        "keelson/notes/v1.0.0",
        "keelson/notes/v1.1.0",
        "keelson/notes/v2.0.0",
        "keelson/starter/v1.0.0",
        "keelson/starter/v1.1.0",
        "keelson/tips/v1.0.0",
      ]);
    });

    it("adds the source by its https URL", () => {
      assert.equal(got("source add").code, 0, got("source add").err);
    });

    it("adds the newest version with the pack it requires, then subscribes to the bundle", () => {
      for (const name of ["add notes", "add starter"]) {
        assert.equal(got(name).code, 0, got(name).err);
      }
      assert.deepEqual(packs.get("add notes"), {
        "acme/drafts": "1.0.0",
        "acme/notes": "1.0.0",
      });
      assert.deepEqual(packs.get("add starter"), {
        "acme/drafts": "1.0.0",
        "acme/notes": "1.0.0",
        "acme/tips": "1.0.0 via acme/starter",
      });
    });

    it("shows outdated as behind, exiting 1 and writing nothing", (t) => {
      const result = got("outdated, behind");
      assert.equal(result.code, 1, result.err);
      assert.deepEqual(aroundOutdated[1], aroundOutdated[0]);
      t.assert.snapshot(result.out);
    });

    it("applies the minors with update --yes, leaves the major and the newly listed pack undone, and exits 1", (t) => {
      const result = got("update --yes");
      assert.equal(result.code, 1, result.err);
      t.assert.snapshot(result.out);
      assert.deepEqual(packs.get("update --yes"), {
        "acme/drafts": "1.0.0",
        "acme/notes": "1.1.0",
        "acme/tips": "1.0.0 via acme/starter",
      });
    });

    it("applies the major and installs the newly listed pack after a yes to each in a terminal", (t) => {
      const result = got("update in a terminal");
      assert.equal(result.code, 0, result.err);
      assert.equal(result.questions.length, 3);
      t.assert.snapshot(result.questions);
      assert.deepEqual(packs.get("update in a terminal"), {
        "acme/drafts": "1.0.0",
        "acme/more": "1.0.0 via acme/starter",
        "acme/notes": "2.0.0",
        "acme/tips": "1.0.0 via acme/starter",
      });
    });

    it("locks each version at the commit its tag names, and keeps the requires", () => {
      const lock = lockfileOf(repo);
      const locked = lock.packs["acme/notes"];
      assert.ok(locked !== undefined);
      assert.equal(locked.commit, source.commitOf("keelson/notes/v2.0.0"));
      assert.deepEqual(locked.requires, ["acme/drafts"]);
      assert.deepEqual(lock.bundles?.["acme/starter"], {
        version: "1.1.0",
        commit: source.commitOf("keelson/starter/v1.1.0"),
      });
      assert.deepEqual(configOf(repo).packs, ["acme/notes", "acme/drafts"]);
      assert.equal(existsSync(join(repo, SKILL)), false);
      assert.match(readFileSync(join(repo, RULE), "utf8"), /very short/);
    });

    it("shows outdated as up to date afterwards, exiting 0", () => {
      const result = got("outdated, up to date");
      assert.equal(result.code, 0, result.out);
    });

    it("passes keelson verify and the installed runner's verify after every write", () => {
      assert.deepEqual(
        [...verified.keys()],
        ["add notes", "add starter", "update --yes", "update in a terminal"],
      );
      for (const [name, said] of verified) {
        assert.deepEqual(said, { keelson: [0, []], runner: [0, []] }, name);
      }
    });
  });

  describe("2. a moved tag is caught", () => {
    const source = sourceRepository();
    let repo = "";
    let env: Record<string, string> = {};
    let locked = "";
    let moved = "";
    let unchanged = new Map<string, string>();
    const results = new Map<string, Run>();

    before(async () => {
      env = envFor(source);
      const release = await released(source, {
        ...notes("1.0.0", "Keep notes short."),
        ...rulePack("drafts"),
        ...rulePack("tips"),
      });
      assert.equal(release.code, 0, release.out + release.err);
      repo = setup();
      for (const args of [
        ["source", "add", "--yes", "acme", URL],
        ["add", "--yes", "acme/notes"],
      ]) {
        const result = await run(repo, args, { io: { env } });
        assert.equal(result.code, 0, result.err);
      }
      // The tag of the locked version is moved to a new commit, as an
      // annotated tag, and published.
      locked = source.commitOf("keelson/notes/v1.0.0");
      source.write({ "packs/notes/rules/notes.md": "Changed in place.\n" });
      moved = source.commit("Move the tag");
      source.tag("notes", "1.0.0", { annotated: true }).publish();
      unchanged = tree(repo);
      for (const args of [
        ["update", "--yes"],
        ["outdated"],
        ["add", "--yes", "acme/notes"],
        ["add", "--yes", "acme/tips"],
      ]) {
        results.set(args.join(" "), await run(repo, args, { io: { env } }));
      }
    });

    it("stops update, outdated and add with exit 1, showing both commits", (t) => {
      for (const [args, result] of results) {
        assert.equal(result.code, 1, `${args}: ${result.out}`);
        assert.ok(
          result.err.includes(locked) && result.err.includes(moved),
          `${args}: ${result.err}`,
        );
      }
      t.assert.snapshot(
        results
          .get("update --yes")
          ?.err.replaceAll(locked, "<locked>")
          .replaceAll(moved, "<moved>"),
      );
    });

    it("writes nothing", () => {
      assert.deepEqual(tree(repo), unchanged);
    });
  });
});
