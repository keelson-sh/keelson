// The done criteria of roadmap stage 6, "Project layer, adopt and forks"
// (docs/roadmap.md, "Adopting existing repositories"):
//
//   A small repo, a team repo and a large monorepo with per-workspace
//   commands are adopted, in that order. For each: adopt proposes facts
//   that only need confirming; nothing the repository already had is lost
//   or silently replaced; verify passes in CI; a teammate on Windows, with
//   a default Git for Windows install and no keelson, pulls and finds
//   their agent working as before.
//
// Shown here as far as a test can show it, on three temporary
// repositories built at run time, each adopted with packs from a git
// source served from a local bare repository (ADR 0068, D5: the real runs
// add a git source first), and every other https URL, the official
// catalog's included, unreachable:
// - the small repo (npm, one agent) is adopted in a terminal and picks a
//   suggested pack;
// - the team repo (several agents, its own skills and rules, a CLAUDE.md,
//   a skills-lock.json, an .mcp.json with its own server) is adopted in a
//   terminal, picks a pack that shares a name with a skill the skills CLI
//   installed, and keeps its own;
// - the monorepo (pnpm workspaces, one of them a uv project with its own
//   commands, a symlinked .claude/skills, its own validation tooling) is
//   adopted with --yes, which lists suggestions and installs none.
// For each, every file the repository had is still there with its bytes,
// or is one adopt names in its plan, keeping what it held; keelson's
// verify and the runner's verify pass; and for the monorepo a clone with
// core.autocrlf=true, as Git for Windows sets by default, passes the
// runner's verify, standing in for the Windows teammate.
//
// Only the maintainer's real runs show the rest: that the facts adopt
// proposes on real repositories only need confirming, that verify passes
// in their real CI, that a teammate on real Windows finds their agent
// working, and that each agent loads the result.

import assert from "node:assert/strict";
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { FACTS_PATH } from "../src/formats/facts.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  git,
  released,
  rulePack,
  servedEnv,
  type SourceRepository,
} from "./git-helpers.ts";
import {
  copyRepo,
  run,
  setup,
  spawnRunner,
  tempDir,
  text,
} from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const config = `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL } }, null, 2)}\n`;

/** acme's packs: one for any JavaScript project, one for Python, and one sharing a skill's name. */
function acme(): SourceRepository {
  const skill = (name: string): Record<string, string> => ({
    [`packs/${name}/pack.json`]: `${JSON.stringify({ schema: 1, name, version: "1.0.0", description: `A ${name} skill.`, license: "MIT", skills: [{ name, invocation: "auto" }], detect: [{ anyFile: ["package.json"] }] }, null, 2)}\n`,
    [`packs/${name}/skills/${name}/SKILL.md`]: `---\nname: ${name}\ndescription: The pack's ${name}. Use when asked to ${name}.\n---\n\nDo it.\n`,
  });
  return released({
    ...rulePack("node-notes", { detect: [{ anyFile: ["package.json"] }] }),
    ...rulePack("python-notes", { detect: [{ anyFile: ["pyproject.toml"] }] }),
    ...skill("changelog"),
  });
}

/** The env adopt runs in: acme served locally, every other https URL unreachable. */
function envFor(source: SourceRepository): Record<string, string> {
  return servedEnv({ "https://": join(tempDir(), "offline"), [URL]: source });
}

/** Every file and symlink under `repo`, `.git` aside, to its bytes or `link:` target. */
function snapshot(repo: string, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of readdirSync(join(repo, prefix))) {
    const rel = prefix === "" ? name : `${prefix}/${name}`;
    if (rel === ".git") continue;
    const stat = lstatSync(join(repo, rel));
    if (stat.isSymbolicLink())
      out.set(rel, `link:${readlinkSync(join(repo, rel))}`);
    else if (stat.isDirectory())
      for (const [path, value] of snapshot(repo, rel)) out.set(path, value);
    else out.set(rel, readFileSync(join(repo, rel), "utf8"));
  }
  return out;
}

/**
 * Nothing the repository had is lost or silently replaced: each file is
 * there with the same text, or is one of `kept`, whose check says how it
 * keeps what it held; and each symlink is replaced by real files.
 */
function nothingLost(
  before: ReadonlyMap<string, string>,
  repo: string,
  kept: Readonly<Record<string, (before: string, after: string) => void>>,
): void {
  const after = snapshot(repo);
  for (const [path, was] of before) {
    if (was.startsWith("link:")) {
      assert.ok(!lstatSync(join(repo, path)).isSymbolicLink(), path);
      continue;
    }
    const now = after.get(path);
    assert.notEqual(now, undefined, `${path} is gone`);
    if (now === was) continue;
    const check = kept[path];
    assert.ok(check !== undefined, `${path} changed`);
    check(was, now as string);
  }
}

/** The text of an instruction file is kept, with keelson's block added. */
const keepsText = (was: string, now: string): void => {
  assert.ok(now.startsWith(was.trimEnd()), now);
};

/** keelson's verify and the runner's, as CI runs it, both pass. */
async function verified(repo: string): Promise<void> {
  const result = await run(repo, ["verify", "--json"]);
  assert.deepEqual((JSON.parse(result.out) as VerifyReport).findings, []);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

const json = (repo: string, path: string): Record<string, unknown> =>
  JSON.parse(text(repo, path)) as Record<string, unknown>;

const packsOf = (repo: string): string[] =>
  Object.keys(json(repo, LOCKFILE_PATH).packs as object);

describe("stage 6 done criteria: three repositories adopted in order", () => {
  const source = acme();
  const env = envFor(source);

  it("1. a small repo: facts proposed, a suggested pack picked, verify passes", async () => {
    const repo = setup({
      [CONFIG_PATH]: config,
      "package.json": `${JSON.stringify({ name: "corner-shop", private: true, scripts: { test: "node --test", build: "tsc" } }, null, 2)}\n`,
      "package-lock.json": '{ "lockfileVersion": 3 }\n',
      "CLAUDE.md": "# Corner shop\n\nKeep it small.\n",
      "src/index.js": "export const shop = true;\n",
    });
    const before = snapshot(repo);
    // Use these agents? yes; install which: node-notes; apply? yes.
    const result = await run(repo, ["adopt"], {
      answers: [true, true],
      picked: [["acme/node-notes"]],
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(json(repo, FACTS_PATH).commands, {
      install: "npm ci",
      test: "npm run test",
      build: "npm run build",
    });
    assert.deepEqual(packsOf(repo), ["acme/node-notes"]);
    assert.match(result.out, /Run these commands in your CI:/);
    nothingLost(before, repo, {
      [CONFIG_PATH]: (_, now) => {
        assert.deepEqual((JSON.parse(now) as { sources: unknown }).sources, {
          acme: URL,
        });
      },
      "CLAUDE.md": keepsText,
    });
    await verified(repo);
  });

  it("2. a team repo: several agents, its own skills, rules and MCP server kept, verify passes", async () => {
    const teamServer = { command: "npx", args: ["team-db-server"] };
    const repo = setup({
      [CONFIG_PATH]: config,
      "package.json": `${JSON.stringify({ name: "team-app", private: true, scripts: { test: "vitest", lint: "eslint ." } }, null, 2)}\n`,
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
      "AGENTS.md": "# Team app\n\nUse pnpm.\n",
      "CLAUDE.md": "# Team app for Claude\n\nRead AGENTS.md.\n",
      ".codex/config.toml": 'model = "default"\n',
      ".github/workflows/ci.yml": "on: push\n",
      ".mcp.json": `${JSON.stringify({ mcpServers: { "team-db": teamServer } }, null, 2)}\n`,
      ".agents/skills/changelog/SKILL.md":
        "---\nname: changelog\ndescription: Our changelog skill. Use when writing release notes.\n---\n\nOurs.\n",
      ".agents/skills/deploy/SKILL.md":
        "---\nname: deploy\ndescription: How we deploy. Use when asked to deploy.\n---\n\nDeploy.\n",
      ".claude/skills/review/SKILL.md":
        "---\nname: review\ndescription: How we review. Use when asked to review.\n---\n\nReview.\n",
      ".agents/rules/style.md":
        "---\ndescription: Our code style. Read before any change.\nalways: true\n---\n\nShort functions.\n",
      "skills-lock.json": `${JSON.stringify({ version: 1, skills: { changelog: { source: "acme/skills" } } }, null, 2)}\n`,
    });
    const before = snapshot(repo);
    // Use these agents? yes; install which: changelog; replace the
    // skills CLI's changelog? no; apply? yes.
    const result = await run(repo, ["adopt"], {
      answers: [true, false, true],
      picked: [["acme/changelog"]],
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /skills-lock\.json lists the skill changelog/);
    assert.deepEqual(json(repo, CONFIG_PATH).agents, ["claude-code", "codex"]);
    assert.deepEqual(packsOf(repo), []);
    assert.match(
      result.out,
      /- run: node \.agents\/keelson\/runner\.mjs verify/,
    );
    nothingLost(before, repo, {
      [CONFIG_PATH]: (_, now) => {
        assert.deepEqual((JSON.parse(now) as { sources: unknown }).sources, {
          acme: URL,
        });
      },
      "AGENTS.md": keepsText,
      "CLAUDE.md": keepsText,
    });
    assert.deepEqual(
      (json(repo, ".mcp.json").mcpServers as Record<string, unknown>)[
        "team-db"
      ],
      teamServer,
    );
    // The skill in .claude/skills moved to .agents/skills, and sync copies it back.
    assert.equal(
      text(repo, ".agents/skills/review/SKILL.md"),
      text(repo, ".claude/skills/review/SKILL.md"),
    );
    await verified(repo);
  });

  describe("3. a large monorepo with per-workspace commands", () => {
    let repo = "";
    it("is adopted with --yes: workspaces and managers detected, the symlink replaced, its tooling left alone, verify passes", async () => {
      repo = setup({
        [CONFIG_PATH]: config,
        "package.json": `${JSON.stringify({ name: "acme", private: true, scripts: { build: "pnpm -r build", lint: "eslint .", "validate:skills": "node scripts/validate-skills.mjs" } }, null, 2)}\n`,
        "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
        "pnpm-workspace.yaml": "packages:\n  - 'services/*'\n",
        "services/web/package.json": `${JSON.stringify({ name: "web", scripts: { dev: "vite", test: "vitest" } }, null, 2)}\n`,
        "services/api/package.json": `${JSON.stringify({ name: "api", scripts: { test: "pytest" } }, null, 2)}\n`,
        "services/api/pyproject.toml": '[project]\nname = "api"\n',
        "services/api/uv.lock": "version = 1\n",
        "scripts/validate-skills.mjs": "// Checks our skills' frontmatter.\n",
        "AGENTS.md": "# Acme monorepo\n",
        "CLAUDE.md": "@AGENTS.md\n",
        ".agents/skills/release/SKILL.md":
          "---\nname: release\ndescription: How we release. Use when asked to release.\n---\n\nRelease.\n",
        "skills-lock.json": `${JSON.stringify({ version: 1, skills: {} }, null, 2)}\n`,
      });
      mkdirSync(join(repo, ".claude"));
      symlinkSync("../.agents/skills", join(repo, ".claude/skills"), "dir");
      const before = snapshot(repo);
      const result = await run(repo, ["adopt", "--yes", "--json"], {
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      const report = JSON.parse(result.out) as {
        symlinks: string[];
        suggested: { name: string; matched: string[] }[];
        installed: string[];
      };
      assert.deepEqual(report.symlinks, [".claude/skills"]);
      assert.deepEqual(
        report.suggested.find((item) => item.name === "acme/python-notes")
          ?.matched,
        ["services/api/pyproject.toml"],
      );
      assert.deepEqual(report.installed, []);
      const facts = json(repo, FACTS_PATH) as {
        workspaces: Record<string, { stack?: unknown; commands?: unknown }>;
      };
      assert.deepEqual(facts.workspaces["services/web"]?.commands, {
        dev: "pnpm run dev",
        test: "pnpm run test",
      });
      assert.deepEqual(
        (facts.workspaces["services/api"]?.stack as { packageManager: string })
          .packageManager,
        "uv",
      );
      nothingLost(before, repo, {
        [CONFIG_PATH]: (_, now) => {
          assert.deepEqual((JSON.parse(now) as { sources: unknown }).sources, {
            acme: URL,
          });
        },
        "AGENTS.md": keepsText,
        "CLAUDE.md": keepsText,
      });
      assert.equal(
        text(repo, ".claude/skills/release/SKILL.md"),
        text(repo, ".agents/skills/release/SKILL.md"),
      );
      await verified(repo);
    });

    it("passes the runner's verify in a clone with core.autocrlf=true, as on a Windows teammate's machine", () => {
      const origin = copyRepo(repo);
      rmSync(join(origin, ".git"), { recursive: true, force: true });
      git(origin, ["init", "-q"]);
      git(origin, ["config", "core.autocrlf", "false"]);
      git(origin, ["add", "-A"]);
      git(origin, ["commit", "-q", "-m", "Adopt keelson"]);
      const clone = join(tempDir("keelson-clone-"), "repo");
      git(dirname(clone), [
        "clone",
        "-q",
        "--config",
        "core.autocrlf=true",
        origin,
        clone,
      ]);
      assert.match(text(clone, "AGENTS.md"), /\r\n/);
      assert.doesNotMatch(text(clone, RUNNER_PATH), /\r/);
      const runner = spawnRunner(clone, ["verify"]);
      assert.equal(runner.status, 0, runner.stdout + runner.stderr);
    });
  });
});
