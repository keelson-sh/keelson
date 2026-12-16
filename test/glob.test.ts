import assert from "node:assert/strict";
import { join, posix, win32 } from "node:path";
import { describe, it } from "node:test";
import { matchesGlob, repositoryPath } from "../src/runner/glob.ts";

describe("a hook's match pattern (ADR 0058)", () => {
  for (const [pattern, matching, other] of [
    [
      "**/*.ts",
      ["app.ts", "src/app.ts", "src/a/b/app.ts"],
      ["app.tsx", "src/app.js"],
    ],
    ["*.ts", ["app.ts"], ["src/app.ts"]],
    [
      "**/*.yml",
      [".github/workflows/ci.yml", ".env.yml", "a/.hidden/b.yml"],
      ["ci.yaml"],
    ],
    ["src/?env", ["src/.env"], ["src/env"]],
    ["src/*.ts", ["src/app.ts"], ["src/a/app.ts", "app.ts", "lib/src/app.ts"]],
    ["src/**", ["src/a", "src/a/b.ts"], ["lib/a", "src"]],
    [
      "src/**/test.ts",
      ["src/test.ts", "src/a/b/test.ts"],
      ["test.ts", "srcx/test.ts"],
    ],
    [
      "file?.md",
      ["file1.md", "fileA.md"],
      ["file.md", "file12.md", "file/.md"],
    ],
    ["**/*.{ts,tsx}", ["a.ts", "b/c.tsx"], ["a.js", "a.ts.bak"]],
    ["{src,lib}/**/*.ts", ["src/a.ts", "lib/x/y.ts"], ["test/a.ts"]],
    ["{**/*.md,docs/*}", ["README.md", "a/b.md", "docs/x"], ["docs/a/x"]],
    ["a{b,{c,d}}e", ["abe", "ace", "ade"], ["ae", "abde"]],
    ["a**b", ["ab", "axxb"], ["a/b"]],
    ["{unclosed", ["{unclosed"], ["unclosed"]],
    ["a.(b)+c$", ["a.(b)+c$"], ["aX(b)+c$", "a.bc"]],
    ["src/[x].ts", ["src/[x].ts"], ["src/x.ts"]],
    ["Src/*.ts", ["Src/a.ts"], ["src/a.ts"]],
  ] as const) {
    it(`${pattern} matches ${matching.join(", ")} and not ${other.join(", ")}`, () => {
      for (const path of matching) assert.ok(matchesGlob(path, pattern), path);
      for (const path of other) assert.ok(!matchesGlob(path, pattern), path);
    });
  }
});

describe("a file's path in the repository", () => {
  it("is relative to the root, with /", () => {
    assert.equal(
      repositoryPath("/repo", "/repo/src/app.ts", posix),
      "src/app.ts",
    );
  });

  it("turns Windows separators into /", () => {
    assert.equal(
      repositoryPath("C:\\repo", "C:\\repo\\src\\app.ts", win32),
      "src/app.ts",
    );
  });

  it("is undefined for a file outside the root, on another drive, or the root itself", () => {
    assert.equal(repositoryPath("/repo", "/other/app.ts", posix), undefined);
    assert.equal(repositoryPath("/repo", "/repo-two/app.ts", posix), undefined);
    assert.equal(repositoryPath("/repo/sub", "/repo", posix), undefined);
    assert.equal(
      repositoryPath("C:\\repo", "D:\\repo\\a.ts", win32),
      undefined,
    );
    assert.equal(repositoryPath("/repo", "/repo", posix), undefined);
  });

  it("keeps a file whose name starts with two dots", () => {
    assert.equal(repositoryPath("/repo", "/repo/..notes", posix), "..notes");
  });

  it("uses the platform's paths unless given others", () => {
    const root = process.cwd();
    assert.equal(repositoryPath(root, join(root, "a", "b.ts")), "a/b.ts");
  });
});
