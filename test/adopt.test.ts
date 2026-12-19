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
import {
  root,
  run,
  setup,
  spawnRunner,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const FIXTURES = join(root, "test/fixtures/adopt");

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
      // No agent is detected, so it asks which; then each conventional command.
      answers: [true],
      typed: ["", "", "", "n", ""],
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
      typed: ["2", "1"],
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
      typed: ["2"],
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
      typed: ["", "gitlab"],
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
      typed: ["codex nobody", "codex", "1"],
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
    assert.throws(
      () =>
        withoutLinks(repo, ["CLAUDE.md"], () => {
          assert.ok(!existsSync(join(repo, "CLAUDE.md")));
          throw new Error("disk full");
        }),
      /disk full/,
    );
    assert.ok(lstatSync(join(repo, "CLAUDE.md")).isSymbolicLink());
    assert.throws(
      () =>
        withoutLinks(repo, ["AGENTS.md"], () => {
          throw new Error("not reached");
        }),
      (error: Error) =>
        error.message === "AGENTS.md is no longer a symbolic link.",
    );
  });
});
