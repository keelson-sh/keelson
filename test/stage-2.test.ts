// The done criteria of roadmap stage 2, "Install, lock, verify"
// (docs/roadmap.md):
//
//   1. A fixture pack installs.
//   2. An edited pack file fails `verify`.
//   3. The same repository checked out with CRLF line endings still passes.
//
// Each criterion is shown through both `keelson verify` and the installed
// runner, `node .agents/keelson/runner.mjs verify`, as CI runs it.
//
// The packs come from sources the keelson file names by git URL. A test
// resolver serves them from the fixture source and reports a fixed commit,
// as stage 3's git resolver will (ADR 0038). The CRLF checkouts are real git
// clones of a local repository, made with an isolated git configuration. No
// test uses the network.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, describe, it } from "node:test";
import { resolveLocal } from "../src/cli/local-source.ts";
import type { Resolution, Resolver } from "../src/cli/resolver.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  installFromLocalFolder,
  root,
  run,
  setup,
  spawnRunner,
  tempDir,
  type Run,
} from "./repo-helpers.ts";

const FIXTURE_SOURCE = join(root, "test/fixtures/source");
/** A non-official git source. */
const ACME_URL = "https://git.example.com/acme/packs.git";
/** The official catalog. */
const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";
/** The commit the test resolver reports, standing in for a fetched tag's. */
const TEST_COMMIT = "5e3c1a9f0b7d2e4c6a8f1b3d5e7c9a0b2d4f6e81";

const SKILL = ".agents/skills/example-skill/SKILL.md";

/** Each installed file of the two packs, to its file in the fixture source. */
const INSTALLED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "acme/example-pack": {
    [SKILL]: "packs/example-pack/skills/example-skill/SKILL.md",
    ".agents/skills/example-skill/reference.md":
      "packs/example-pack/skills/example-skill/reference.md",
    ".agents/rules/example-rule.md": "packs/example-pack/rules/example-rule.md",
  },
  "official/helper-pack": {
    ".agents/skills/helper-skill/SKILL.md":
      "packs/helper-pack/skills/helper-skill/SKILL.md",
    ".agents/skills/helper-skill/agents/openai.yaml":
      "packs/helper-pack/skills/helper-skill/agents/openai.yaml",
    ".agents/rules/helper-always.md":
      "packs/helper-pack/rules/helper-always.md",
    ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs":
      "packs/helper-pack/hooks/warn-on-edit.mjs",
    ".agents/keelson/checks/helper-pack/has-readme.mjs":
      "packs/helper-pack/checks/has-readme.mjs",
  },
};

/**
 * The test resolver: serves every git URL source from the fixture source,
 * as a git resolver would serve a fetched tag, and reports TEST_COMMIT.
 */
const testResolver: Resolver = {
  resolve(source, name) {
    return Promise.resolve().then((): Resolution => {
      const resolution = resolveLocal(FIXTURE_SOURCE, source.location, name);
      if (resolution.kind !== "pack") return resolution;
      return {
        kind: "pack",
        pack: { ...resolution.pack, commit: TEST_COMMIT },
      };
    });
  },
};

/** The keelson file, written by hand: `source add` refuses git URLs until stage 3. */
const gitConfig = `${JSON.stringify(
  {
    schema: 1,
    agents: [],
    sources: { acme: ACME_URL, official: OFFICIAL_URL },
  },
  null,
  2,
)}\n`;

function readLockfile(repo: string): Lockfile {
  return JSON.parse(
    readFileSync(join(repo, LOCKFILE_PATH), "utf8"),
  ) as Lockfile;
}

function bytes(repo: string, path: string): Buffer {
  return readFileSync(join(repo, path));
}

/** What one verifier said: its exit code and its findings. */
interface Outcome {
  readonly code: number;
  readonly findings: readonly (readonly [rule: string, file: string])[];
}

function outcome(code: number | null, json: string): Outcome {
  const report = JSON.parse(json) as VerifyReport;
  return {
    code: code ?? -1,
    findings: report.findings.map((f) => [f.rule, f.file] as const),
  };
}

/**
 * Runs `keelson verify --json` and the repository's own runner with
 * `verify --json`, and returns what each said.
 */
async function verifyBoth(
  repo: string,
): Promise<{ keelson: Outcome; runner: Outcome }> {
  const cli = await run(repo, ["verify", "--json"]);
  assert.equal(cli.err, "");
  const runner = spawnRunner(repo, ["verify", "--json"]);
  assert.equal(runner.stderr, "");
  return {
    keelson: outcome(cli.code, cli.out),
    runner: outcome(runner.status, runner.stdout),
  };
}

/** Asserts that both verifiers exit with `code` and report exactly `findings`. */
async function assertVerify(
  repo: string,
  code: number,
  findings: Outcome["findings"],
): Promise<void> {
  for (const [who, said] of Object.entries(await verifyBoth(repo))) {
    assert.equal(said.code, code, `${who}: ${JSON.stringify(said.findings)}`);
    assert.deepEqual(said.findings, findings, who);
  }
}

let emptyGitConfig = "";

/**
 * An empty file in a temporary folder, made on first use, that git reads as
 * its global configuration. A real file rather than the null device, because
 * Git for Windows cannot open `\\.\nul` as a configuration file.
 */
function globalGitConfig(): string {
  if (emptyGitConfig === "") {
    emptyGitConfig = join(tempDir("keelson-git-"), "gitconfig");
    writeFileSync(emptyGitConfig, "");
  }
  return emptyGitConfig;
}

/**
 * The environment git runs in: the machine's system and global git
 * configuration are ignored, and no GIT_* variable of the caller leaks in,
 * so the machine's settings cannot change the checkouts.
 */
function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.toUpperCase().startsWith("GIT_")) env[key] = value;
  }
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: globalGitConfig(),
  };
}

const GIT_IDENTITY = [
  "-c",
  "user.name=keelson tests",
  "-c",
  "user.email=tests@example.com",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "init.defaultBranch=main",
];

/** Runs git in `cwd` without a shell; fails the test when git is missing or fails. */
function git(cwd: string, args: readonly string[]): void {
  const result = spawnSync("git", [...GIT_IDENTITY, ...args], {
    cwd,
    encoding: "utf8",
    env: gitEnv(),
  });
  if (result.error !== undefined) {
    throw new Error(
      `git could not be started (${result.error.message}). The CRLF done criterion needs git on PATH.`,
    );
  }
  assert.equal(result.status, 0, `git ${args.join(" ")}\n${result.stderr}`);
}

/** A copy of `repo` made a git repository, with everything committed with LF endings. */
function commitAll(repo: string): string {
  const origin = copyRepo(repo);
  git(origin, ["init", "-q"]);
  git(origin, ["config", "core.autocrlf", "false"]);
  git(origin, ["add", "-A"]);
  git(origin, ["commit", "-q", "-m", "Install packs"]);
  return origin;
}

/** A new, empty path for a clone. */
function clonePath(): string {
  return join(tempDir("keelson-clone-"), "repo");
}

describe("stage 2 done criteria", () => {
  /** example-pack from acme, then helper-pack from official, both from git URL sources. */
  let repo = "";
  const notRun: Run = { code: -1, out: "", err: "", questions: [] };
  let acme = notRun;
  let official = notRun;
  before(async () => {
    repo = setup({ [CONFIG_PATH]: gitConfig });
    const io = { gitResolver: testResolver };
    acme = await run(repo, ["add", "--yes", "acme/example-pack"], { io });
    official = await run(repo, ["add", "official/helper-pack"], {
      answers: [true],
      io,
    });
  });

  describe("1. a fixture pack installs", () => {
    it("adds skills and rules from a non-official git source with --yes", () => {
      assert.equal(acme.code, 0, acme.err);
      assert.deepEqual(acme.questions, []);
    });

    it("adds hooks and checks from the official source after one yes, with no script consent", () => {
      assert.equal(official.code, 0, official.err);
      assert.equal(official.questions.length, 1);
      assert.equal(
        readLockfile(repo).packs["official/helper-pack"]?.consent,
        undefined,
      );
    });

    it("installs every file byte for byte as the source holds it, and locks the resolved commit", () => {
      const lock = readLockfile(repo);
      assert.deepEqual(Object.keys(lock.packs).sort(), Object.keys(INSTALLED));
      for (const [pack, files] of Object.entries(INSTALLED)) {
        const locked = lock.packs[pack];
        assert.equal(locked?.commit, TEST_COMMIT, pack);
        assert.deepEqual(
          Object.keys(locked.files).sort(),
          Object.keys(files).sort(),
          pack,
        );
        for (const [installed, fixture] of Object.entries(files)) {
          assert.deepEqual(
            bytes(repo, installed),
            readFileSync(join(FIXTURE_SOURCE, fixture)),
            installed,
          );
        }
      }
    });

    it("passes keelson verify and the installed runner's verify with no findings", async () => {
      await assertVerify(repo, 0, []);
    });

    it("fails both verifiers with only the local-folder finding when installed from a local folder", async () => {
      const local = await installFromLocalFolder();
      await assertVerify(local, 1, [["source-local-folder", LOCKFILE_PATH]]);
    });
  });

  describe("2. an edited pack file fails verify", () => {
    it("fails both verifiers on one changed byte, naming the file", async () => {
      const edited = copyRepo(repo);
      const content = bytes(edited, SKILL);
      content[0] = content[0] === 0x2b ? 0x2d : 0x2b;
      writeFileSync(join(edited, SKILL), content);
      await assertVerify(edited, 1, [["pack-file-edited", SKILL]]);
    });
  });

  describe("3. the same repository checked out with CRLF line endings still passes", () => {
    let origin = "";
    before(() => {
      origin = commitAll(repo);
    });

    it("passes in a clone with core.autocrlf=true, where .gitattributes keeps pack files LF", async () => {
      const clone = clonePath();
      git(dirname(clone), [
        "clone",
        "-q",
        "--config",
        "core.autocrlf=true",
        origin,
        clone,
      ]);
      assert.doesNotMatch(bytes(clone, SKILL).toString("utf8"), /\r/);
      assert.doesNotMatch(bytes(clone, RUNNER_PATH).toString("utf8"), /\r/);
      assert.match(bytes(clone, CONFIG_PATH).toString("utf8"), /\r\n/);
      assert.match(bytes(clone, LOCKFILE_PATH).toString("utf8"), /\r\n/);
      await assertVerify(clone, 0, []);
    });

    it("passes in a clone that checks out every file the block covers with CRLF", async () => {
      const clone = clonePath();
      git(dirname(clone), [
        "clone",
        "-q",
        "--no-checkout",
        "--config",
        "core.autocrlf=false",
        origin,
        clone,
      ]);
      // .git/info/attributes overrides the committed .gitattributes.
      mkdirSync(join(clone, ".git", "info"), { recursive: true });
      writeFileSync(
        join(clone, ".git", "info", "attributes"),
        "* text eol=crlf\n",
      );
      git(clone, ["reset", "-q", "--hard"]);
      for (const path of [SKILL, RUNNER_PATH, CONFIG_PATH, LOCKFILE_PATH]) {
        assert.match(bytes(clone, path).toString("utf8"), /\r\n/, path);
      }
      await assertVerify(clone, 0, []);
    });
  });
});
