import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { CommandError } from "../src/cli/command.ts";
import {
  applyChanges,
  writeChange,
  type FileChange,
} from "../src/cli/writer.ts";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function repo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-writer-"));
  temps.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

/** Every folder and file under dir, with each file's bytes and mode. */
function tree(dir: string, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      out.set(`${rel}/`, "folder");
      for (const [path, value] of tree(dir, rel)) out.set(path, value);
    } else {
      const mode = statSync(join(dir, rel)).mode.toString(8);
      out.set(rel, `${mode} ${readFileSync(join(dir, rel), "hex")}`);
    }
  }
  return out;
}

describe("applyChanges", () => {
  it("creates files with their folders, changes and deletes files", () => {
    const dir = repo({ "keep.md": "old\n", "gone.md": "bye\n" });
    applyChanges(dir, [
      { action: "create", path: "a/b/new.md", content: "new\n" },
      { action: "change", path: "keep.md", content: Buffer.from("changed\n") },
      { action: "delete", path: "gone.md" },
    ]);
    assert.equal(readFileSync(join(dir, "a/b/new.md"), "utf8"), "new\n");
    assert.equal(readFileSync(join(dir, "keep.md"), "utf8"), "changed\n");
    assert.equal(existsSync(join(dir, "gone.md")), false);
  });

  it("restores every file and removes created folders when a step fails", () => {
    const dir = repo({
      "keep.md": "old\n",
      "gone.md": "bye\n",
      "existing/inner.md": "inner\n",
    });
    if (process.platform !== "win32") chmodSync(join(dir, "gone.md"), 0o755);
    const before = tree(dir);
    const changes: FileChange[] = [
      { action: "create", path: "new/deep/a.md", content: "a\n" },
      { action: "create", path: "existing/more/b.md", content: "b\n" },
      { action: "change", path: "keep.md", content: "changed\n" },
      { action: "delete", path: "gone.md" },
      // Fails part-way: keep.md is a file, so it cannot hold another file.
      { action: "create", path: "keep.md/c.md", content: "c\n" },
    ];
    assert.throws(
      () => {
        applyChanges(dir, changes);
      },
      (error) =>
        error instanceof CommandError && error.message.includes("keep.md/c.md"),
    );
    assert.deepEqual(tree(dir), before);
  });

  it("removes an empty folder, and fails on one that still holds a file", () => {
    const dir = repo({ "a/b/gone.md": "bye\n", "kept/stay.md": "stay\n" });
    applyChanges(dir, [
      { action: "delete", path: "a/b/gone.md" },
      { action: "remove-folder", path: "a/b" },
      { action: "remove-folder", path: "a" },
    ]);
    assert.equal(existsSync(join(dir, "a")), false);
    assert.throws(() => {
      applyChanges(dir, [{ action: "remove-folder", path: "kept" }]);
    }, CommandError);
    assert.equal(readFileSync(join(dir, "kept/stay.md"), "utf8"), "stay\n");
  });

  it("restores removed folders and the files in them when a later step fails", () => {
    const dir = repo({
      "a/b/gone.md": "bye\n",
      "a/other.md": "other\n",
      "keep.md": "old\n",
    });
    if (process.platform !== "win32") chmodSync(join(dir, "a/b"), 0o750);
    const before = tree(dir);
    assert.throws(
      () => {
        applyChanges(dir, [
          { action: "delete", path: "a/b/gone.md" },
          { action: "remove-folder", path: "a/b" },
          { action: "delete", path: "a/other.md" },
          { action: "remove-folder", path: "a" },
          // Fails: keep.md is a file, so it cannot hold another file.
          { action: "create", path: "keep.md/c.md", content: "c\n" },
        ]);
      },
      (error) => error instanceof CommandError,
    );
    assert.deepEqual(tree(dir), before);
    if (process.platform !== "win32")
      assert.equal(statSync(join(dir, "a/b")).mode & 0o777, 0o750);
  });

  for (const path of ["../outside.md", "/abs.md", "a/../b.md", "a\\b.md", ""]) {
    it(`refuses the path ${JSON.stringify(path)} before writing anything`, () => {
      const dir = repo({ "keep.md": "old\n" });
      const before = tree(dir);
      assert.throws(() => {
        applyChanges(dir, [
          { action: "create", path: "first.md", content: "x" },
          { action: "create", path, content: "x" },
        ]);
      }, /not a relative path/);
      assert.deepEqual(tree(dir), before);
    });
  }

  it("refuses the same path twice before writing anything", () => {
    const dir = repo({});
    assert.throws(() => {
      applyChanges(dir, [
        { action: "create", path: "a.md", content: "x" },
        { action: "delete", path: "a.md" },
      ]);
    }, /more than once/);
    assert.equal(existsSync(join(dir, "a.md")), false);
  });
});

describe("writeChange", () => {
  const dir = repo({ "same.md": "same\n", "other.md": "old\n" });

  it("creates a missing file", () => {
    assert.deepEqual(writeChange(dir, "new.md", "x"), {
      action: "create",
      path: "new.md",
      content: "x",
    });
  });

  it("changes a file with other content", () => {
    assert.equal(writeChange(dir, "other.md", "new\n")?.action, "change");
  });

  it("leaves a file with the same bytes alone", () => {
    assert.equal(writeChange(dir, "same.md", Buffer.from("same\n")), undefined);
  });
});
