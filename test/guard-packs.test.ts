// The official guard packs, git-guard and read-only-guard, as copied into
// test/fixtures/catalog/packs/ from the local catalog folder (ADR 0063),
// with the core bundle and the other packs it lists, working-agreements and
// the kickoff packs (kickoff, grilling, first-backlog, discover), copied
// from the catalog for init's tests (ADR 0077). docs/catalog.md names the
// catalog commit the copies match.
// The catalog has no CI until roadmap stage 7, so their hook modules are
// tested here: the copies validate with no finding, git-guard blocks the
// lose-work set and nothing else (docs/catalog.md, "git-guard's lose-work
// set"), and read-only-guard gives feedback for an edit of a pack-owned
// file (docs/spec/lockfile-and-updates.md, "Preventing violations early").
// test/stage-5.test.ts runs both through every mapped agent's hook line.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { CLI_VERSION } from "../src/cli/version.ts";
import { validatePath } from "../src/validator/index.ts";
import { root, tempDir } from "./repo-helpers.ts";

const CATALOG = join(root, "test/fixtures/catalog");
const GIT_GUARD = join(
  CATALOG,
  "packs/git-guard/hooks/block-destructive-git.mjs",
);
const READ_ONLY_GUARD = join(
  CATALOG,
  "packs/read-only-guard/hooks/flag-pack-owned-edit.mjs",
);

/** A hook module's decision. */
interface Decision {
  readonly decision: string;
  readonly reason?: string;
  readonly message?: string;
}

type HookFunction = (input: unknown) => Decision;

/** The default export of the hook module at `file`. */
async function hookModule(file: string): Promise<HookFunction> {
  const module = (await import(pathToFileURL(file).href)) as {
    readonly default: HookFunction;
  };
  return module.default;
}

describe("the official packs' fixture copies", () => {
  it("validate as a source with no finding", () => {
    const result = validatePath(CATALOG, CLI_VERSION, { strict: true });
    assert.equal(result.kind, "source");
    assert.deepEqual(result.findings, []);
    assert.deepEqual(
      result.packs.map((pack) => pack.name),
      [
        "code-review",
        "discover",
        "engineering-quality",
        "find-packs",
        "first-backlog",
        "fix-bug",
        "git-guard",
        "grilling",
        "implement-feature",
        "kickoff",
        "read-only-guard",
        "tdd",
        "working-agreements",
      ],
    );
  });
});

/** Commands from the lose-work set, as an agent may write them. */
const BLOCKED: readonly string[] = [
  // push --force, -f, --force-with-lease, and a `+` refspec
  "git push --force",
  "git push -f origin main",
  "git push origin main --force",
  "git push --force-with-lease",
  "git push --force-with-lease=main:abc123 origin main",
  "git push -uf origin main",
  "git push origin +main",
  "git push origin +HEAD:refs/heads/main",
  // push --delete, -d, and a `:branch` refspec
  "git push --delete origin feature",
  "git push -d origin feature",
  "git push origin :feature",
  "git push origin --delete v1.0.0",
  // reset --hard
  "git reset --hard",
  "git reset --hard HEAD~1",
  "git reset --hard origin/main",
  "git reset --har",
  // clean -f, alone or combined
  "git clean -f",
  "git clean -fd",
  "git clean -xdf",
  "git clean --force -d",
  "git clean -df -e keep.txt",
  // checkout -- <path>, checkout .
  "git checkout -- src/app.ts",
  "git checkout .",
  "git checkout HEAD -- .",
  "git checkout main -- README.md",
  // restore without --staged, or with --worktree
  "git restore src/app.ts",
  "git restore .",
  "git restore --worktree src/app.ts",
  "git restore --staged --worktree src/app.ts",
  "git restore -SW src/app.ts",
  "git restore --source=HEAD~2 src/app.ts",
  // branch -D, or --delete with --force
  "git branch -D feature",
  "git branch --delete --force feature",
  "git branch -d -f feature",
  "git branch -df feature",
  // stash drop, stash clear
  "git stash drop",
  "git stash drop stash@{0}",
  "git stash clear",
  // filter-branch, reflog expire, gc --prune=now
  "git filter-branch --tree-filter 'rm -f secrets.txt' HEAD",
  "git reflog expire --expire=now --all",
  "git gc --prune=now",
  // push to the default branch, whatever branch is checked out
  "git push origin main",
  "git push origin master",
  "git push origin main:main",
  "git push origin HEAD:main",
  "git push origin feature:refs/heads/master",
  "git push -u origin feature main",
  "git push --force-if-includes origin main",
  "git push -o ci.skip origin main",
  "git push origin -- main",
  "git push --all",
  "git push --all origin",
  "git push --branches origin",
  "git push --mirror",
  // Chained, piped, on a new line, in a subshell or a substitution
  "cd services/api && git reset --hard",
  "git status; git reset --hard",
  "git fetch || git reset --hard origin/main",
  "git status | cat & git clean -fd",
  "git status\ngit reset --hard",
  "git reset \\\n  --hard",
  "(cd services/api && git reset --hard)",
  "echo $(git stash drop)",
  "echo `git stash clear`",
  'echo "$(git reset --hard)"',
  "if true; then git reset --hard; fi",
  "{ git reset --hard; }",
  // git's own options before the subcommand
  "git -C services/api reset --hard",
  "git -c core.pager=cat push --force",
  "git --no-pager --git-dir .git reset --hard",
  "git --work-tree=. reset --hard",
  // Prefixes, paths and quotes
  "GIT_TRACE=1 git reset --hard",
  "sudo git clean -fdx",
  "sudo -u builder git reset --hard",
  "env GIT_DIR=.git git reset --hard",
  "command git reset --hard",
  "time git reset --hard",
  "/usr/bin/git reset --hard",
  "git.exe reset --hard",
  '"C:\\Program Files\\Git\\cmd\\git.exe" reset --hard',
  '& "C:\\Program Files\\Git\\cmd\\git.exe" reset --hard',
  '"git" "reset" "--hard"',
  "git reset '--hard'",
  // Shells and eval
  'bash -c "git reset --hard"',
  "bash -lc 'cd app && git push -f'",
  "sh -c 'git clean -fd'",
  "bash -o pipefail -c 'git reset --hard | tail -1'",
  'eval "git reset --hard"',
  // Redirections
  "git reset --hard 2>&1 | tail -1",
  "git reset --hard > /dev/null",
  "git reset --hard &>/dev/null",
];

/** Commands an agent may run: outside the set, or only mentioning it. */
const ALLOWED: readonly string[] = [
  "git push",
  "git push origin",
  "git push origin HEAD",
  "git push -u origin feature",
  "git push --follow-tags",
  "git push origin feature:feature",
  "git push origin main-menu",
  "git push --force-if-includes origin feature",
  "git push origin v1.2.0",
  "git push origin refs/tags/main",
  "git push --tags",
  "git push -o ci.skip origin feature",
  "git reset",
  "git reset --soft HEAD~1",
  "git reset --mixed",
  "git reset HEAD src/app.ts",
  "git clean -n",
  "git clean -nd",
  "git clean -fn",
  "git clean --dry-run -fd",
  "git checkout main",
  "git checkout -b feature",
  "git checkout -",
  "git checkout feature/login",
  "git restore --staged src/app.ts",
  "git restore -S .",
  "git branch -d feature",
  "git branch feature",
  "git branch --list",
  "git stash",
  "git stash list",
  "git stash pop",
  "git stash apply",
  "git stash push -m wip",
  "git reflog",
  "git reflog show",
  "git gc",
  "git gc --auto",
  "git status",
  "git log --oneline | head -5",
  "git diff -- src/app.ts",
  'git commit -m "Stop using git reset --hard"',
  "git commit -m \"$(cat <<'EOF'\nStop running git push --force.\n\nUse git reset --soft instead.\nEOF\n)\"",
  "cat <<'EOF'\ngit reset --hard\nEOF",
  "cat <<-EOF\n\tgit clean -fd\n\tEOF",
  'echo "git push --force"',
  "grep -rn 'git clean -f' docs",
  "# git reset --hard",
  "npm test",
  "gitk --all",
  "bash -c 'git status'",
  "bash script.sh --force",
];

describe("git-guard", async () => {
  const guard = await hookModule(GIT_GUARD);
  // The lists run in a repository whose checked-out branch is not a default
  // branch, so a push without a refspec is one an agent may run.
  const onFeature = gitRepository("feature");
  const decide = (command: unknown, cwd: string = onFeature): Decision =>
    guard({ event: "before-shell-command", command, cwd });

  for (const command of BLOCKED) {
    it(`blocks ${JSON.stringify(command)}`, () => {
      const decision = decide(command);
      assert.equal(decision.decision, "block");
      assert.equal(typeof decision.reason, "string");
    });
  }

  for (const command of ALLOWED) {
    it(`allows ${JSON.stringify(command)}`, () => {
      assert.deepEqual(decide(command), { decision: "allow" });
    });
  }

  it("allows an input without a command", () => {
    assert.deepEqual(decide(undefined), { decision: "allow" });
    assert.deepEqual(guard(undefined), { decision: "allow" });
  });

  it("names each blocked command as written, and says the person can run it", (t) => {
    const one = decide("git status && git reset --hard HEAD~1");
    assert.ok(one.reason?.includes("`git reset --hard HEAD~1`"));
    const two = decide("git push -f origin main; bash -c 'git clean -fd'");
    assert.ok(two.reason?.includes("`git push -f origin main`"));
    assert.ok(two.reason?.includes("`git clean -fd`"));
    t.assert.snapshot([one.reason, two.reason]);
  });

  it("blocks a push without a refspec while a default branch is checked out", (t) => {
    for (const branch of ["main", "master"]) {
      const repo = gitRepository(branch);
      assert.equal(decide("git push", repo).decision, "block");
      assert.equal(decide("git push origin", repo).decision, "block");
      assert.equal(decide("git push -u origin HEAD", repo).decision, "block");
      assert.deepEqual(decide("git push origin feature", repo), {
        decision: "allow",
      });
      // With --tags and no refspec, git sends the tags alone.
      assert.deepEqual(decide("git push --tags", repo), { decision: "allow" });
    }
    const repo = gitRepository("main");
    t.assert.snapshot([
      decide("git push", repo).reason,
      decide("git push origin feature:master", repo).reason,
      decide("git push --all", repo).reason,
    ]);
  });

  it("takes the branch the remote's HEAD names as a default branch", () => {
    const repo = gitRepository("trunk");
    assert.deepEqual(decide("git push", repo), { decision: "allow" });
    git(repo, "symbolic-ref", "refs/remotes/origin/HEAD", ORIGIN_TRUNK);
    assert.equal(decide("git push", repo).decision, "block");
    assert.equal(decide("git push origin trunk", repo).decision, "block");
    assert.equal(decide("git push origin HEAD:trunk", repo).decision, "block");
    // Another remote records no HEAD, so only main and master count there.
    assert.deepEqual(decide("git push fork trunk", repo), {
      decision: "allow",
    });
  });

  it("reads the branch in the folder the push runs in", () => {
    const main = gitRepository("main");
    const feature = gitRepository("feature");
    // Single quotes keep a Windows path's backslashes as they are.
    assert.equal(decide(`cd '${main}' && git push`, feature).decision, "block");
    assert.equal(decide(`git -C '${main}' push`, feature).decision, "block");
    assert.equal(
      decide(`bash -c "cd '${main}'; git push"`, feature).decision,
      "block",
    );
    assert.deepEqual(decide(`cd '${feature}' && git push`, main), {
      decision: "allow",
    });
    assert.deepEqual(decide(`git -C '${feature}' push`, main), {
      decision: "allow",
    });
  });

  it("allows a push without a refspec when git cannot name the branch", () => {
    const main = gitRepository("main");
    const outside = tempDir("keelson-no-repo-");
    assert.deepEqual(decide("git push", outside), { decision: "allow" });
    assert.deepEqual(decide("git push", join(outside, "missing")), {
      decision: "allow",
    });
    // A folder the guard cannot follow is unknown, not the hook's own.
    assert.deepEqual(decide('cd "$WORK" && git push', main), {
      decision: "allow",
    });
    assert.deepEqual(decide("cd - && git push", main), { decision: "allow" });
    assert.deepEqual(decide("pushd elsewhere && git push", main), {
      decision: "allow",
    });
    // A refspec that names a default branch needs no lookup.
    assert.equal(decide("git push origin main", outside).decision, "block");
  });
});

/** The ref a remote's HEAD points at when its default branch is `trunk`. */
const ORIGIN_TRUNK = "refs/remotes/origin/trunk";

/** Runs git with `args` in `repo`, without the user's or the system's config. */
function git(repo: string, ...args: string[]): void {
  execFileSync("git", ["-C", repo, ...args], {
    stdio: "ignore",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: devNull,
      GIT_CONFIG_NOSYSTEM: "1",
    },
  });
}

/** A new, empty git repository with `branch` checked out and no commit. */
function gitRepository(branch: string): string {
  const repo = tempDir("keelson-guard-");
  git(repo, "init", "--quiet", `--initial-branch=${branch}`);
  return repo;
}

/**
 * A repository with read-only-guard's module installed where install puts
 * it, `.agents/keelson/hooks/read-only-guard/`, and `lockfile` as its
 * lockfile when given. Returns the repository and the installed module.
 */
async function guardedRepository(
  lockfile?: string,
): Promise<{ repo: string; guard: HookFunction }> {
  const repo = tempDir("keelson-read-only-");
  const installed = join(
    repo,
    ".agents/keelson/hooks/read-only-guard/flag-pack-owned-edit.mjs",
  );
  mkdirSync(dirname(installed), { recursive: true });
  cpSync(READ_ONLY_GUARD, installed);
  if (lockfile !== undefined)
    writeFileSync(join(repo, ".agents/keelson/lock.json"), lockfile);
  return { repo, guard: await hookModule(installed) };
}

const LOCKFILE = `${JSON.stringify(
  {
    schema: 1,
    writtenBy: "keelson 0.0.0",
    agentTable: "2026-12-16",
    packs: {
      "official/example-pack": {
        version: "1.0.0",
        commit: "0".repeat(40),
        hash: "a".repeat(64),
        files: {
          ".agents/skills/example/SKILL.md": "b".repeat(64),
          ".agents/rules/example.md": "c".repeat(64),
        },
      },
      "official/read-only-guard": {
        version: "1.0.0",
        commit: "0".repeat(40),
        hash: "d".repeat(64),
        files: {
          ".agents/keelson/hooks/read-only-guard/flag-pack-owned-edit.mjs":
            "e".repeat(64),
        },
      },
    },
    adapters: { ".claude/skills/example/SKILL.md": "b".repeat(64) },
  },
  null,
  2,
)}\n`;

describe("read-only-guard", () => {
  it("gives feedback for an edit of a pack-owned file, naming the file and how to fork its pack", async (t) => {
    const { repo, guard } = await guardedRepository(LOCKFILE);
    const decision = guard({
      event: "after-file-edit",
      files: [join(repo, ".agents/skills/example/SKILL.md")],
      cwd: repo,
    });
    assert.equal(decision.decision, "feedback");
    assert.ok(decision.message?.includes(".agents/skills/example/SKILL.md"));
    assert.ok(decision.message?.includes("keelson fork official/example-pack"));
    t.assert.snapshot(decision.message);
  });

  it("finds the root from where it is installed, whatever folder the session runs in", async () => {
    const { repo, guard } = await guardedRepository(LOCKFILE);
    const decision = guard({
      event: "after-file-edit",
      files: [join(repo, ".agents/rules/example.md")],
      cwd: join(repo, "services/api"),
    });
    assert.equal(decision.decision, "feedback");
  });

  it("finds a pack-owned file given through a linked folder, as macOS's temp folder is, even once deleted", async () => {
    // Node loads the module by its real path, so the root it finds is real;
    // the agent may name the file through a symbolic link, as through
    // macOS's /var, a link to /private/var, and a deleted file has no real
    // path of its own.
    const { repo } = await guardedRepository(LOCKFILE);
    const linked = join(tempDir("keelson-read-only-link-"), "repo");
    symlinkSync(repo, linked, "junction");
    const guard = await hookModule(
      join(
        linked,
        ".agents/keelson/hooks/read-only-guard/flag-pack-owned-edit.mjs",
      ),
    );
    const decision = guard({
      event: "after-file-edit",
      files: [join(linked, ".agents/rules/example.md")],
      cwd: linked,
    });
    assert.equal(decision.decision, "feedback");
    assert.ok(decision.message?.startsWith(".agents/rules/example.md "));
  });

  it("gives one line per pack-owned file, and none for the others", async () => {
    const { repo, guard } = await guardedRepository(LOCKFILE);
    const decision = guard({
      event: "after-file-edit",
      files: [
        join(repo, "src/app.ts"),
        join(repo, ".agents/rules/example.md"),
        join(
          repo,
          ".agents/keelson/hooks/read-only-guard/flag-pack-owned-edit.mjs",
        ),
      ],
      cwd: repo,
    });
    assert.equal(decision.decision, "feedback");
    const lines = decision.message?.split("\n") ?? [];
    assert.equal(lines.length, 2);
    assert.ok(lines[0]?.includes("official/example-pack"));
    assert.ok(lines[1]?.includes("official/read-only-guard"));
  });

  it("allows an edit of a project file, a generated copy or a file outside the repository", async () => {
    const { repo, guard } = await guardedRepository(LOCKFILE);
    for (const file of [
      join(repo, "src/app.ts"),
      join(repo, "constructor"),
      join(repo, ".claude/skills/example/SKILL.md"),
      join(dirname(repo), "elsewhere/.agents/rules/example.md"),
    ]) {
      assert.deepEqual(
        guard({ event: "after-file-edit", files: [file], cwd: repo }),
        { decision: "allow" },
        file,
      );
    }
  });

  it("allows without a lockfile, with one that is not JSON, and without files", async () => {
    for (const lockfile of [undefined, "{ not json", "[]"]) {
      const { repo, guard } = await guardedRepository(lockfile);
      assert.deepEqual(
        guard({
          event: "after-file-edit",
          files: [join(repo, ".agents/rules/example.md")],
          cwd: repo,
        }),
        { decision: "allow" },
      );
    }
    const { guard } = await guardedRepository(LOCKFILE);
    assert.deepEqual(guard({ event: "after-file-edit" }), {
      decision: "allow",
    });
  });
});
