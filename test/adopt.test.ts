import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { withoutLinks } from "../src/cli/links.ts";
import { FACTS_PATH } from "../src/formats/facts.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import { ciSteps } from "../src/cli/adopt-suggest.ts";
import {
  bundleFiles,
  release,
  released,
  rulePack,
  servedEnv,
  type SourceRepository,
} from "./git-helpers.ts";
import {
  root,
  run as runKeelson,
  setup,
  spawnRunner,
  tempDir,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const FIXTURES = join(root, "test/fixtures/adopt");

/**
 * The environment adopt reads its sources in: each URL of `sources` served
 * from its local repository, and every other https URL sent to a folder
 * that does not exist, so a source such as the official catalog cannot be
 * reached and no test uses the network.
 */
function envFor(
  sources: Readonly<Record<string, SourceRepository | string>> = {},
): Record<string, string> {
  return servedEnv({ "https://": join(tempDir(), "offline"), ...sources });
}

/** Runs keelson as repo-helpers does, offline unless `options.io` says otherwise. */
function run(
  repo: string,
  args: readonly string[],
  options: Parameters<typeof runKeelson>[2] = {},
): ReturnType<typeof runKeelson> {
  return runKeelson(repo, args, {
    ...options,
    io: { env: envFor(), ...options.io },
  });
}

/** A repository holding a copy of the adopt fixture `name`. */
function fixture(name: string, files: Record<string, string> = {}): string {
  const repo = setup();
  cpSync(join(FIXTURES, name), repo, { recursive: true });
  for (const [path, content] of Object.entries(files))
    write(repo, path, content);
  return repo;
}

const json = (repo: string, path: string): unknown =>
  JSON.parse(text(repo, path));

interface Report {
  readonly outcome: string;
  readonly changes: readonly { action: string; path: string }[];
  readonly detected: {
    readonly agents: readonly { id: string; from: readonly string[] }[];
    readonly skillsLock: boolean;
  };
  readonly undecided: readonly {
    key: string;
    workspace?: string;
    reason: string;
    candidates?: readonly string[];
  }[];
  readonly symlinks: readonly string[];
  readonly moved: readonly { from: string; to: string }[];
}

async function adoptYes(repo: string): Promise<Report> {
  const result = await run(repo, ["adopt", "--yes", "--json"]);
  assert.equal(result.code, 0, result.err);
  return JSON.parse(result.out) as Report;
}

/** verify finds nothing but that a pack came from a local folder. */
async function verifiedFromFolder(repo: string): Promise<void> {
  const result = await run(repo, ["verify", "--json"]);
  assert.deepEqual(
    (JSON.parse(result.out) as VerifyReport).findings.filter(
      (finding) => finding.rule !== "source-local-folder",
    ),
    [],
  );
}

async function verified(repo: string): Promise<void> {
  const result = await run(repo, ["verify", "--json"]);
  assert.deepEqual((JSON.parse(result.out) as VerifyReport).findings, []);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

const undecidedKeys = (report: Report): string[] =>
  report.undecided.map((entry) =>
    entry.workspace === undefined
      ? entry.key
      : `${entry.workspace}: ${entry.key}`,
  );

describe("keelson adopt: detection", () => {
  it("reads a small npm repository's manager, scripts and agents", async () => {
    const repo = fixture("npm-small");
    const report = await adoptYes(repo);
    assert.deepEqual(json(repo, FACTS_PATH), {
      schema: 1,
      stack: { packageManager: "npm", manifests: ["package.json"] },
      commands: {
        install: "npm ci",
        build: "npm run build",
        lint: "npm run lint",
        format: "npm run format",
      },
    });
    assert.deepEqual(report.detected.agents, [
      { id: "claude-code", from: ["CLAUDE.md"] },
    ]);
    // Two scripts fit commands.test, so it is left out and named (D7).
    assert.deepEqual(
      report.undecided.find((entry) => entry.key === "commands.test"),
      {
        key: "commands.test",
        reason: "test and test:unit both fit",
        candidates: ["npm run test", "npm run test:unit"],
      },
    );
    assert.deepEqual(undecidedKeys(report), [
      "commands.dev",
      "commands.test",
      "tracker.type",
    ]);
  });

  it("reads a pnpm workspace monorepo, its patterns and each workspace's own facts", async () => {
    const repo = fixture("pnpm-monorepo");
    const report = await adoptYes(repo);
    assert.deepEqual(json(repo, FACTS_PATH), {
      schema: 1,
      stack: { packageManager: "pnpm", manifests: ["package.json"] },
      commands: {
        install: "pnpm install --frozen-lockfile",
        build: "pnpm run build",
        test: "pnpm run test",
        lint: "pnpm run lint",
      },
      workspaces: {
        "packages/api": {
          stack: { manifests: ["packages/api/package.json"] },
        },
        "packages/web": {
          stack: { manifests: ["packages/web/package.json"] },
          commands: { dev: "pnpm run dev" },
        },
      },
    });
    assert.deepEqual(report.detected.agents, [
      { id: "codex", from: [".codex/config.toml"] },
    ]);
    assert.deepEqual(undecidedKeys(report), [
      "commands.dev",
      "commands.format",
      "packages/api: commands.test",
      "tracker.type",
    ]);
  });

  it("reads a yarn workspace monorepo from package.json workspaces", async () => {
    const repo = fixture("yarn-workspaces");
    await adoptYes(repo);
    assert.deepEqual(json(repo, FACTS_PATH), {
      schema: 1,
      stack: { packageManager: "yarn", manifests: ["package.json"] },
      commands: { install: "yarn install", build: "yarn run build" },
      workspaces: {
        "apps/docs": { stack: { manifests: ["apps/docs/package.json"] } },
        "apps/site": {
          stack: { manifests: ["apps/site/package.json"] },
          commands: { dev: "yarn run dev", lint: "yarn run lint" },
        },
      },
    });
  });

  it("reads a uv workspace, leaving out its excluded member", async () => {
    const repo = fixture("uv-workspace");
    const report = await adoptYes(repo);
    assert.deepEqual(json(repo, FACTS_PATH), {
      schema: 1,
      stack: { packageManager: "uv", manifests: ["pyproject.toml"] },
      workspaces: {
        "services/api": {
          stack: { manifests: ["services/api/pyproject.toml"] },
        },
      },
    });
    // uv sync is a conventional command: it needs a yes in a terminal.
    assert.ok(undecidedKeys(report).includes("commands.install"));
  });

  it("offers Cargo's conventional commands for confirmation", async () => {
    const repo = fixture("cargo-workspace");
    const report = await adoptYes(repo);
    assert.deepEqual(json(repo, FACTS_PATH), {
      schema: 1,
      stack: { packageManager: "cargo", manifests: ["Cargo.toml"] },
      workspaces: {
        "crates/cli": { stack: { manifests: ["crates/cli/Cargo.toml"] } },
        "crates/core": { stack: { manifests: ["crates/core/Cargo.toml"] } },
      },
    });
    assert.deepEqual(undecidedKeys(report), [
      "commands.install",
      "commands.dev",
      "commands.build",
      "commands.test",
      "commands.lint",
      "commands.format",
      "tracker.type",
    ]);

    const asked = fixture("cargo-workspace");
    const result = await run(asked, ["adopt"], {
      // No agent is detected, so it asks which; then each conventional
      // command: build, test, lint (no), format; then the plan.
      picked: [[]],
      answers: [true, true, false, true, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      (json(asked, FACTS_PATH) as { commands: unknown }).commands,
      { build: "cargo build", test: "cargo test", format: "cargo fmt" },
    );
  });

  it("names the package manager when two lockfiles fit, and leaves the script commands out", async () => {
    const repo = fixture("npm-small", { "yarn.lock": "# yarn lockfile v1\n" });
    const report = await adoptYes(repo);
    assert.deepEqual(report.undecided[0], {
      key: "stack.packageManager",
      reason: "npm and yarn both fit",
      candidates: ["npm", "yarn"],
    });
    assert.deepEqual(json(repo, FACTS_PATH), {
      schema: 1,
      stack: { manifests: ["package.json"] },
    });

    const asked = fixture("npm-small", { "yarn.lock": "# yarn lockfile v1\n" });
    const result = await run(asked, ["adopt"], {
      answers: [true, true],
      picked: ["yarn", "yarn run test"],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      (json(asked, FACTS_PATH) as { commands: unknown }).commands,
      {
        install: "yarn install",
        build: "yarn run build",
        test: "yarn run test",
        lint: "yarn run lint",
        format: "yarn run format",
      },
    );
  });

  it("asks which script fills a fact two scripts fit, in a terminal", async (t) => {
    const repo = fixture("npm-small");
    // Use these agents? yes; which test command: the second; the plan: yes.
    const result = await run(repo, ["adopt"], {
      answers: [true, true],
      picked: ["npm run test:unit"],
    });
    assert.equal(result.code, 0, result.err);
    assert.equal(
      (json(repo, FACTS_PATH) as { commands: { test: string } }).commands.test,
      "npm run test:unit",
    );
    t.assert.snapshot(result.questions);
  });

  it("takes the tracker from the git remote, and asks about a host it does not know", async () => {
    const github = fixture("npm-small", {
      ".git/config":
        '[core]\n\tbare = false\n[remote "origin"]\n\turl = git@github.com:acme/shop.git\n',
    });
    await adoptYes(github);
    assert.deepEqual(
      (json(github, FACTS_PATH) as { tracker: unknown }).tracker,
      {
        type: "github",
        cli: "gh",
      },
    );

    const other = fixture("npm-small", {
      ".git/config":
        '[remote "upstream"]\n\turl = https://git.example.com/acme/shop.git\n',
    });
    const report = await adoptYes(other);
    assert.equal(
      report.undecided.find((entry) => entry.key === "tracker.type")?.reason,
      "the git remote's host git.example.com is not one adopt knows",
    );
    const asked = fixture("npm-small", {
      ".git/config":
        '[remote "origin"]\n\turl = https://git.example.com/acme/shop.git\n',
    });
    const result = await run(asked, ["adopt"], {
      answers: [true, true],
      picked: [""],
      typed: ["gitlab"],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      (json(asked, FACTS_PATH) as { tracker: unknown }).tracker,
      {
        type: "gitlab",
      },
    );
  });
});

describe("keelson adopt: writing", () => {
  it("writes the facts file, the keelson file, the lockfile and sync's files, and verify passes", async (t) => {
    const repo = fixture("npm-small");
    const nested = text(repo, "docs/AGENTS.md");
    const own = text(repo, ".agents/skills/notes/SKILL.md");
    const report = await adoptYes(repo);
    assert.deepEqual(json(repo, CONFIG_PATH), {
      schema: 1,
      agents: ["claude-code"],
      sources: { official: "https://github.com/keelson-sh/keelson-catalog" },
    });
    assert.deepEqual(
      (json(repo, LOCKFILE_PATH) as { packs: unknown }).packs,
      {},
    );
    // The project's skill in .claude/skills moves to .agents/skills, and
    // sync copies it back.
    assert.deepEqual(report.moved, [
      { from: ".claude/skills/review", to: ".agents/skills/review" },
    ]);
    assert.equal(
      text(repo, ".agents/skills/review/SKILL.md"),
      text(repo, ".claude/skills/review/SKILL.md"),
    );
    // The existing CLAUDE.md keeps its text and gets the pointer block.
    assert.match(text(repo, "CLAUDE.md"), /^# Notes for Claude\n/);
    assert.match(text(repo, "CLAUDE.md"), /@AGENTS\.md/);
    assert.match(text(repo, "AGENTS.md"), /^# Acme shop\n/);
    // Nested instruction files and existing skills are left as they were.
    assert.equal(text(repo, "docs/AGENTS.md"), nested);
    assert.equal(text(repo, ".agents/skills/notes/SKILL.md"), own);
    await verified(repo);
    t.assert.snapshot(
      report.changes.map((change) => `${change.action} ${change.path}`),
    );
  });

  it("shows what it found, then the plan, and writes nothing without a terminal", async (t) => {
    const repo = fixture("npm-small");
    const before = tree(repo);
    const result = await run(repo, ["adopt"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.out);
  });

  it("asks which agents the project uses when the person does not take the detected ones", async () => {
    const repo = fixture("npm-small");
    const result = await run(repo, ["adopt"], {
      answers: [false, true],
      picked: [["codex"], ""],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual((json(repo, CONFIG_PATH) as { agents: unknown }).agents, [
      "codex",
    ]);
    // Codex reads .agents/skills, so .claude/skills is left alone.
    assert.ok(!existsSync(join(repo, ".agents/skills/review")));
  });

  it("writes no agents, with a note, when none is detected and there is no terminal", async () => {
    const repo = fixture("uv-workspace");
    const result = await run(repo, ["adopt", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      (json(repo, CONFIG_PATH) as { agents: unknown }).agents,
      [],
    );
    assert.match(result.out, /keelson agents add/);
    await verified(repo);
  });

  it("keeps an existing facts file's values and the keelson file's sources", async () => {
    const repo = fixture("npm-small", {
      [FACTS_PATH]: `${JSON.stringify({ schema: 1, commands: { lint: "make lint" } }, null, 2)}\n`,
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: "https://git.example.com/acme/packs.git" } }, null, 2)}\n`,
    });
    const result = await run(repo, ["adopt", "--yes", "--json"]);
    assert.equal(result.code, 0, result.err);
    const facts = json(repo, FACTS_PATH) as { commands: { lint: string } };
    assert.equal(facts.commands.lint, "make lint");
    assert.deepEqual(json(repo, CONFIG_PATH), {
      schema: 1,
      agents: ["claude-code"],
      sources: { acme: "https://git.example.com/acme/packs.git" },
    });
    const notes = (JSON.parse(result.out) as { notes: string[] }).notes;
    assert.ok(notes.some((note) => note.startsWith("commands.lint is")));
  });

  it("refuses a repository that already has a lockfile", async () => {
    const repo = fixture("npm-small");
    await adoptYes(repo);
    const result = await run(repo, ["adopt", "--yes"]);
    assert.equal(result.code, 1);
    assert.match(result.err, /lockfile/);
  });

  it("stops, writing nothing, when a skill in a second folder differs from .agents/skills", async () => {
    const repo = fixture("npm-small", {
      ".agents/skills/review/SKILL.md":
        "---\nname: review\ndescription: Another review.\n---\n",
    });
    const before = tree(repo);
    const result = await run(repo, ["adopt", "--yes"]);
    assert.equal(result.code, 1);
    assert.match(
      result.err,
      /differs from \.agents\/skills\/review: \.claude\/skills\/review/,
    );
    assert.deepEqual(tree(repo), before);
  });

  it("takes no arguments", async () => {
    const result = await run(setup(), ["adopt", "now"]);
    assert.equal(result.code, 2);
  });
});

describe("keelson adopt: symlinks", () => {
  /** npm-small with CLAUDE.md and .claude/skills as symlinks, as many repositories have them. */
  function linked(): string {
    const repo = fixture("npm-small");
    rmSync(join(repo, "CLAUDE.md"));
    rmSync(join(repo, ".claude/skills"), { recursive: true });
    symlinkSync("AGENTS.md", join(repo, "CLAUDE.md"), "file");
    symlinkSync("../.agents/skills", join(repo, ".claude/skills"), "dir");
    return repo;
  }

  it("stops without a terminal, naming each symlink, and writes nothing", async () => {
    const repo = linked();
    const result = await run(repo, ["adopt"]);
    assert.equal(result.code, 1);
    assert.match(result.err, /symlink: \.claude\/skills/);
    assert.match(result.err, /symlink: CLAUDE\.md/);
    assert.ok(lstatSync(join(repo, "CLAUDE.md")).isSymbolicLink());
    assert.ok(!existsSync(join(repo, CONFIG_PATH)));
  });

  it("stops when the person answers no", async () => {
    const repo = linked();
    const result = await run(repo, ["adopt"], { answers: [false] });
    assert.equal(result.code, 1);
    assert.deepEqual(result.questions, [
      "Replace these symlinks with real copies?",
    ]);
    assert.ok(lstatSync(join(repo, ".claude/skills")).isSymbolicLink());
  });

  it("replaces them with --yes: a pointer-only CLAUDE.md and sync's skill copies", async () => {
    const repo = linked();
    const report = await adoptYes(repo);
    assert.deepEqual(report.symlinks, [".claude/skills", "CLAUDE.md"]);
    assert.ok(!lstatSync(join(repo, "CLAUDE.md")).isSymbolicLink());
    assert.equal(text(repo, "CLAUDE.md"), "@AGENTS.md\n");
    assert.ok(!lstatSync(join(repo, ".claude/skills")).isSymbolicLink());
    assert.equal(
      text(repo, ".claude/skills/notes/SKILL.md"),
      text(repo, ".agents/skills/notes/SKILL.md"),
    );
    assert.match(text(repo, "AGENTS.md"), /^# Acme shop\n/);
    await verified(repo);
  });

  it("stops on a link that points outside the repository", async () => {
    const repo = fixture("npm-small");
    const outside = join(repo, "..", "elsewhere");
    mkdirSync(outside);
    write(outside, "rule.md", "# Elsewhere\n");
    mkdirSync(join(repo, ".agents/rules"), { recursive: true });
    symlinkSync(
      join(outside, "rule.md"),
      join(repo, ".agents/rules/elsewhere.md"),
    );
    const result = await run(repo, ["adopt", "--yes"]);
    assert.equal(result.code, 1);
    assert.match(
      result.err,
      /points outside the repository: \.agents\/rules\/elsewhere\.md/,
    );
  });
});

describe("removing links for a plan", () => {
  it("makes every removed link again when the writing fails", () => {
    const repo = setup({ "AGENTS.md": "# Project\n" });
    symlinkSync("AGENTS.md", join(repo, "CLAUDE.md"), "file");
    assert.throws(() => {
      withoutLinks(repo, ["CLAUDE.md"], () => {
        assert.ok(!existsSync(join(repo, "CLAUDE.md")));
        throw new Error("disk full");
      });
    }, /disk full/);
    assert.ok(lstatSync(join(repo, "CLAUDE.md")).isSymbolicLink());
    assert.throws(
      () => {
        withoutLinks(repo, ["AGENTS.md"], () => {
          throw new Error("not reached");
        });
      },
      (error: Error) =>
        error.message === "AGENTS.md is no longer a symbolic link.",
    );
  });
});

describe("keelson adopt: suggestions and packs", () => {
  const URL = "https://git.example.com/acme/packs.git";
  const GONE = "https://git.example.com/acme/gone.git";
  const configWith = (more: Record<string, unknown> = {}): string =>
    `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL }, ...more }, null, 2)}\n`;

  /**
   * A git source with node-notes, which a package.json suggests and which
   * needs commands.test; python-notes, which a pyproject.toml suggests;
   * a bundle listing both; and discover and find-packs packs without hints.
   */
  function acme(): SourceRepository {
    return released({
      ...rulePack("node-notes", {
        detect: [{ anyFile: ["package.json"] }],
        facts: { requires: ["commands.test"] },
      }),
      "packs/node-notes/rules/node-notes.md":
        '---\ndescription: Notes about node. Read before editing node files.\napplies-to: ["**/*.js"]\n---\n\nRun `commands.test` before a commit.\n',
      ...rulePack("python-notes", {
        detect: [{ anyFile: ["pyproject.toml"] }],
      }),
      ...bundleFiles("notes", "1.0.0", ["node-notes", "python-notes"]),
      ...rulePack("discover"),
      ...rulePack("find-packs"),
    });
  }

  interface PackReport extends Report {
    readonly suggested: readonly {
      name: string;
      kind: string;
      matched: readonly string[];
      shared: readonly string[];
    }[];
    readonly unreachable: readonly { source: string }[];
    readonly installed: readonly string[];
    readonly collisions: readonly { pack: string; choice: string }[];
    readonly ci: readonly { kind: string; lines: readonly string[] }[];
    readonly notes: readonly string[];
  }

  async function adoptJson(
    repo: string,
    env: Record<string, string>,
  ): Promise<PackReport> {
    const result = await run(repo, ["adopt", "--yes", "--json"], {
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    return JSON.parse(result.out) as PackReport;
  }

  it("suggests a pack whose detect matches, and a bundle that lists it, but not a pack whose detect does not", async () => {
    const source = acme();
    const repo = fixture("npm-small", { [CONFIG_PATH]: configWith() });
    const report = await adoptJson(repo, envFor({ [URL]: source }));
    assert.deepEqual(
      report.suggested.map(({ name, kind, matched }) => ({
        name,
        kind,
        matched,
      })),
      [
        { name: "acme/notes", kind: "bundle", matched: ["acme/node-notes"] },
        { name: "acme/node-notes", kind: "pack", matched: ["package.json"] },
      ],
    );
    // Without a terminal, suggestions are listed and none is installed.
    assert.deepEqual(report.installed, []);
    assert.deepEqual(
      (json(repo, LOCKFILE_PATH) as { packs: unknown }).packs,
      {},
    );
    assert.ok(
      report.notes.some((note) =>
        note.startsWith("Suggested: acme/node-notes"),
      ),
    );
  });

  it("checks detect in each workspace as well as at the root", async () => {
    const repo = fixture("pnpm-monorepo", {
      [CONFIG_PATH]: configWith(),
      "packages/api/pyproject.toml": '[project]\nname = "api"\n',
    });
    const report = await adoptJson(repo, envFor({ [URL]: acme() }));
    assert.deepEqual(
      report.suggested.find((item) => item.name === "acme/python-notes")
        ?.matched,
      ["packages/api/pyproject.toml"],
    );
  });

  it("names a source it cannot reach in one line and goes on", async () => {
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL, gone: GONE } }, null, 2)}\n`,
    });
    const env = envFor({ [URL]: acme() });
    const report = await adoptJson(repo, env);
    assert.deepEqual(
      report.unreachable.map((entry) => entry.source),
      ["gone"],
    );
    assert.ok(report.suggested.length > 0);

    const shown = fixture("npm-small", {
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL, gone: GONE } }, null, 2)}\n`,
    });
    const result = await run(shown, ["adopt", "--yes"], { io: { env } });
    assert.equal(result.code, 0, result.err);
    assert.equal(
      result.out.split("\n").filter((line) => line.includes("gone")).length,
      1,
    );
  });

  it("installs a pack picked in a terminal in the same plan, with the collision question and the facts check", async (t) => {
    const env = envFor({ [URL]: acme() });
    const ownRule =
      "---\ndescription: Our node notes. Read before any change.\nalways: true\n---\n\nOurs.\n";
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: configWith(),
      ".agents/rules/node-notes.md": ownRule,
    });
    // Use these agents? yes; commands.test: left out; install suggestion 2;
    // replace your rule? yes; enter the missing facts? yes, npm test;
    // apply the plan? yes.
    const result = await run(repo, ["adopt"], {
      answers: [true, true, true, true],
      picked: ["", ["acme/node-notes"]],
      typed: ["npm test"],
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(
      Object.keys((json(repo, LOCKFILE_PATH) as { packs: object }).packs),
      ["acme/node-notes"],
    );
    assert.deepEqual((json(repo, CONFIG_PATH) as { packs: unknown }).packs, [
      "acme/node-notes",
    ]);
    assert.notEqual(text(repo, ".agents/rules/node-notes.md"), ownRule);
    assert.equal(
      (json(repo, FACTS_PATH) as { commands: { test: string } }).commands.test,
      "npm test",
    );
    await verified(repo);
    t.assert.snapshot(result.questions);

    // No, the default, keeps the rule and leaves the pack out.
    const kept = fixture("npm-small", {
      [CONFIG_PATH]: configWith(),
      ".agents/rules/node-notes.md": ownRule,
    });
    const keep = await run(kept, ["adopt"], {
      answers: [true, false, true],
      picked: ["", ["acme/node-notes"]],
      io: { env },
    });
    assert.equal(keep.code, 0, keep.err);
    assert.equal(text(kept, ".agents/rules/node-notes.md"), ownRule);
    assert.deepEqual(
      (json(kept, LOCKFILE_PATH) as { packs: unknown }).packs,
      {},
    );
  });

  it("subscribes to a bundle picked in a terminal, installing its packs through it", async () => {
    const repo = fixture("npm-small", { [CONFIG_PATH]: configWith() });
    // Use these agents? yes; commands.test left out; install the bundle;
    // enter the missing facts? no; apply yes.
    const result = await run(repo, ["adopt"], {
      answers: [true, false, true],
      picked: ["", ["acme/notes"]],
      io: { env: envFor({ [URL]: acme() }) },
    });
    assert.equal(result.code, 0, result.err);
    const packs = (
      json(repo, LOCKFILE_PATH) as {
        packs: Record<string, { via?: string }>;
      }
    ).packs;
    assert.deepEqual(
      Object.entries(packs).map(([name, entry]) => [name, entry.via]),
      [
        ["acme/node-notes", "acme/notes"],
        ["acme/python-notes", "acme/notes"],
      ],
    );
    assert.deepEqual(
      (json(repo, CONFIG_PATH) as { bundles: unknown }).bundles,
      {
        "acme/notes": {},
      },
    );
    await verified(repo);
  });

  it("installs the packs the keelson file lists, leaving out one whose name the project uses without a terminal", async () => {
    const env = envFor({ [URL]: acme() });
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: configWith({ packs: ["acme/python-notes"] }),
    });
    const report = await adoptJson(repo, env);
    assert.deepEqual(report.installed, ["acme/python-notes"]);
    await verified(repo);

    const ownRule =
      "---\ndescription: Our python notes. Read before any change.\nalways: true\n---\n\nOurs.\n";
    const kept = fixture("npm-small", {
      [CONFIG_PATH]: configWith({ packs: ["acme/python-notes"] }),
      ".agents/rules/python-notes.md": ownRule,
    });
    const left = await adoptJson(kept, env);
    assert.deepEqual(left.installed, []);
    assert.deepEqual(left.collisions, [
      {
        pack: "acme/python-notes",
        kind: "rule",
        name: "python-notes",
        path: ".agents/rules/python-notes.md",
        choice: "keep",
      },
    ]);
    assert.equal(text(kept, ".agents/rules/python-notes.md"), ownRule);
  });

  it("replaces such a name without a terminal with --collisions replace (ADR 0107)", async () => {
    const env = envFor({ [URL]: acme() });
    const ownRule =
      "---\ndescription: Our python notes. Read before any change.\nalways: true\n---\n\nOurs.\n";
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: configWith({ packs: ["acme/python-notes"] }),
      ".agents/rules/python-notes.md": ownRule,
    });
    const result = await run(
      repo,
      ["adopt", "--yes", "--json", "--collisions", "replace"],
      { io: { env } },
    );
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as PackReport;
    assert.deepEqual(report.installed, ["acme/python-notes"]);
    assert.deepEqual(
      report.collisions.map(({ pack, choice }) => [pack, choice]),
      [["acme/python-notes", "replace"]],
    );
    assert.notEqual(text(repo, ".agents/rules/python-notes.md"), ownRule);
    await verified(repo);
  });

  it("asks about a pack's skill of the same name as one it moves from a second skills folder", async () => {
    const source = released(
      rulePack("review", {
        rules: [],
        skills: [{ name: "review", invocation: "auto" }],
        detect: [{ anyFile: ["package.json"] }],
      }),
    );
    source.write({
      "packs/review/rules/review.md": null,
      "packs/review/skills/review/SKILL.md":
        "---\nname: review\ndescription: The pack's review. Use when asked to review.\n---\n\nReview.\n",
    });
    release(source, {
      "packs/review/pack.json": `${JSON.stringify({ schema: 1, name: "review", version: "1.1.0", description: "A review skill.", license: "MIT", skills: [{ name: "review", invocation: "auto" }], detect: [{ anyFile: ["package.json"] }] }, null, 2)}\n`,
    });
    const env = envFor({ [URL]: source });
    const repo = fixture("npm-small", { [CONFIG_PATH]: configWith() });
    const ours = text(repo, ".claude/skills/review/SKILL.md");
    // Use these agents? yes; commands.test left out; install 1; replace? no.
    const result = await run(repo, ["adopt"], {
      answers: [true, false, true],
      picked: ["", ["acme/review"]],
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    assert.match(result.questions.join("\n"), /\.claude\/skills\/review\//);
    assert.equal(text(repo, ".agents/skills/review/SKILL.md"), ours);
    assert.deepEqual(
      (json(repo, LOCKFILE_PATH) as { packs: unknown }).packs,
      {},
    );
  });

  it("prints the discover and find-packs suggestions only when a source has those packs", async () => {
    const env = envFor({ [URL]: acme() });
    const repo = fixture("npm-small", { [CONFIG_PATH]: configWith() });
    const result = await run(repo, ["adopt", "--yes"], { io: { env } });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /Add acme\/discover with keelson add/);
    assert.match(result.out, /Add acme\/find-packs with keelson add/);
    const none = fixture("npm-small");
    const plain = await run(none, ["adopt", "--yes"]);
    assert.doesNotMatch(plain.out, /discover|find-packs/);
  });

  it("says to run find-packs when the plan installs it", async () => {
    const env = envFor({ [URL]: acme() });
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: configWith({ packs: ["acme/find-packs"] }),
    });
    const result = await run(repo, ["adopt", "--yes"], { io: { env } });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /Run the find-packs skill in your agent/);
    assert.doesNotMatch(result.out, /Add acme\/find-packs/);
  });
});

describe("keelson adopt: MCP servers and hook lines keelson did not write", () => {
  const helperConfig = `${JSON.stringify({ schema: 1, agents: ["claude-code"], sources: { dev: "../catalog" }, packs: ["dev/helper-pack"] }, null, 2)}\n`;

  /** What adopt writes for helper-pack into the files at `paths`, read from a scratch adopt. */
  async function written(
    paths: readonly string[],
  ): Promise<Map<string, string>> {
    const repo = fixture("npm-small", { [CONFIG_PATH]: helperConfig });
    // commands.test left out; helper-pack's content yes; apply yes.
    const result = await run(repo, ["adopt"], {
      answers: [true, true],
      picked: [""],
    });
    assert.equal(result.code, 0, result.err);
    return new Map(paths.map((path) => [path, text(repo, path)]));
  }

  it("takes a server or hook line that holds what keelson writes as keelson's", async () => {
    const files = await written([".mcp.json", ".claude/settings.json"]);
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: helperConfig,
      ...Object.fromEntries(files),
    });
    const result = await run(repo, ["adopt"], {
      answers: [true, true],
      picked: [""],
    });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /takes it as its own/);
    await verifiedFromFolder(repo);
  });

  it("asks about a server of the pack's name that differs, and keeps it by default", async () => {
    const own = `${JSON.stringify({ mcpServers: { "example-server": { command: "npx", args: ["our-server"] } } }, null, 2)}\n`;
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: helperConfig,
      ".mcp.json": own,
    });
    // Replace your server? no; apply yes.
    const result = await run(repo, ["adopt"], {
      answers: [false, true],
      picked: [""],
    });
    assert.equal(result.code, 0, result.err);
    assert.match(
      result.questions.join("\n"),
      /MCP server example-server of dev\/helper-pack/,
    );
    assert.equal(text(repo, ".mcp.json"), own);
    assert.deepEqual(
      (json(repo, LOCKFILE_PATH) as { packs: unknown }).packs,
      {},
    );

    const replaced = fixture("npm-small", {
      [CONFIG_PATH]: helperConfig,
      ".mcp.json": own,
    });
    // Replace? yes; helper-pack's content yes; apply yes.
    const yes = await run(replaced, ["adopt"], {
      answers: [true, true, true],
      picked: [""],
    });
    assert.equal(yes.code, 0, yes.err);
    assert.doesNotMatch(text(replaced, ".mcp.json"), /our-server/);
    await verifiedFromFolder(replaced);
  });

  it("stops on keelson's hook line that differs from what keelson writes", async () => {
    const files = await written([".claude/settings.json"]);
    const settings = JSON.parse(
      files.get(".claude/settings.json") as string,
    ) as { hooks: Record<string, { matcher?: string }[]> };
    for (const list of Object.values(settings.hooks))
      for (const entry of list) entry.matcher = "Bash";
    const repo = fixture("npm-small", {
      [CONFIG_PATH]: helperConfig,
      ".claude/settings.json": `${JSON.stringify(settings, null, 2)}\n`,
    });
    const before = tree(repo);
    const result = await run(repo, ["adopt"], { answers: [], picked: [""] });
    assert.equal(result.code, 1);
    assert.match(result.err, /differ from what keelson writes/);
    assert.deepEqual(tree(repo), before);
  });
});

describe("adopt's CI step", () => {
  it("prints a GitHub step, the GitLab script lines, both, or the plain commands", () => {
    const github = setup({ ".github/workflows/ci.yml": "on: push\n" });
    const gitlab = setup({ ".gitlab-ci.yml": "test:\n  script: []\n" });
    const both = setup({
      ".github/workflows/ci.yml": "on: push\n",
      ".gitlab-ci.yml": "test:\n  script: []\n",
    });
    const plain = setup();
    assert.deepEqual(ciSteps(github), [
      {
        kind: "github",
        lines: [
          "- run: node .agents/keelson/runner.mjs verify",
          "- run: node .agents/keelson/runner.mjs checks",
        ],
      },
    ]);
    assert.deepEqual(ciSteps(gitlab), [
      {
        kind: "gitlab",
        lines: [
          "- node .agents/keelson/runner.mjs verify",
          "- node .agents/keelson/runner.mjs checks",
        ],
      },
    ]);
    assert.deepEqual(
      ciSteps(both).map((step) => step.kind),
      ["github", "gitlab"],
    );
    assert.deepEqual(ciSteps(plain), [
      {
        kind: "plain",
        lines: [
          "node .agents/keelson/runner.mjs verify",
          "node .agents/keelson/runner.mjs checks",
        ],
      },
    ]);
  });

  it("is printed once adopt has written", async (t) => {
    const repo = fixture("npm-small", {
      ".github/workflows/ci.yml": "on: push\n",
    });
    const result = await run(repo, ["adopt", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out.slice(result.out.indexOf("Done.")));
  });
});
