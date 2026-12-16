import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  gitFolder,
  HOOK_WARNINGS_FILE,
  readHookWarnings,
  recordHookMismatch,
  type HookMismatch,
} from "../src/runner/hook-warnings.ts";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-hook-warnings-"));
  temps.push(dir);
  return dir;
}

/** A repository root with a `.git` folder. */
function repository(): string {
  const root = tempDir();
  mkdirSync(join(root, ".git"));
  return root;
}

const MISMATCH: HookMismatch = {
  agent: "claude-code",
  event: "before-shell-command",
  missing: "the command at tool_input.command",
  time: "2026-12-16T10:00:00.000Z",
};

describe("the record of hook payload mismatches (ADR 0058)", () => {
  it("is written in the git folder, and read back", () => {
    const root = repository();
    assert.equal(recordHookMismatch(root, MISMATCH), true);
    const path = join(root, ".git", HOOK_WARNINGS_FILE);
    assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), {
      mismatches: [MISMATCH],
    });
    assert.deepEqual(readHookWarnings(root), {
      state: "found",
      path,
      mismatches: [MISMATCH],
    });
  });

  it("keeps one entry per agent, event and missing field, with the latest time", () => {
    const root = repository();
    const other = { ...MISMATCH, agent: "codex" };
    const later = { ...MISMATCH, time: "2026-12-16T11:00:00.000Z" };
    for (const mismatch of [MISMATCH, other, later])
      recordHookMismatch(root, mismatch);
    const read = readHookWarnings(root);
    assert.equal(read.state, "found");
    assert.deepEqual(read.mismatches, [other, later]);
  });

  it("follows a .git file to a worktree's git folder", () => {
    const main = repository();
    const gitdir = join(main, ".git", "worktrees", "feature");
    mkdirSync(gitdir, { recursive: true });
    const worktree = tempDir();
    writeFileSync(join(worktree, ".git"), `gitdir: ${gitdir}\n`);
    assert.equal(gitFolder(worktree), gitdir);
    assert.equal(recordHookMismatch(worktree, MISMATCH), true);
    assert.deepEqual(
      JSON.parse(readFileSync(join(gitdir, HOOK_WARNINGS_FILE), "utf8")),
      { mismatches: [MISMATCH] },
    );
  });

  it("resolves a relative gitdir from the repository root", () => {
    const root = tempDir();
    writeFileSync(join(root, ".git"), "gitdir: ../elsewhere/.git\n");
    assert.equal(gitFolder(root), join(root, "..", "elsewhere", ".git"));
  });

  it("writes nothing without a git folder, or with a .git file without gitdir", () => {
    const root = tempDir();
    assert.equal(recordHookMismatch(root, MISMATCH), false);
    assert.deepEqual(readHookWarnings(root), { state: "none" });
    writeFileSync(join(root, ".git"), "not a pointer\n");
    assert.equal(gitFolder(root), undefined);
    assert.equal(recordHookMismatch(root, MISMATCH), false);
  });

  it("never throws when the record cannot be written", () => {
    const root = repository();
    // A file where the record's folder should be.
    writeFileSync(join(root, ".git", "keelson"), "");
    assert.equal(recordHookMismatch(root, MISMATCH), false);
  });

  it("replaces a record it cannot read", () => {
    const root = repository();
    mkdirSync(join(root, ".git", "keelson"));
    const path = join(root, ".git", HOOK_WARNINGS_FILE);
    for (const text of ["not json", '{"mismatches":[{"agent":1}]}', "[]"]) {
      writeFileSync(path, text);
      assert.deepEqual(readHookWarnings(root), { state: "unreadable", path });
    }
    assert.equal(recordHookMismatch(root, MISMATCH), true);
    assert.equal(readHookWarnings(root).state, "found");
  });

  it("reads a record it is not allowed to open as unreadable", (t) => {
    if (process.platform === "win32" || process.getuid?.() === 0) {
      t.skip("file modes do not stop this user from reading");
      return;
    }
    const root = repository();
    mkdirSync(join(root, ".git", "keelson"));
    const path = join(root, ".git", HOOK_WARNINGS_FILE);
    writeFileSync(path, '{"mismatches":[]}');
    chmodSync(path, 0o000);
    assert.deepEqual(readHookWarnings(root), { state: "unreadable", path });
    chmodSync(path, 0o600);
  });
});
