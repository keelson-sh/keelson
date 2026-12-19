// What the npm package holds (ADR 0081): the built CLI, the runner bundle,
// the agent table, the schemas and the license files, and nothing from the
// source, tests, fixtures or docs. Source maps stay out: they point at
// src/, which does not ship. Reads `npm pack --dry-run`, so the build must
// run first; `npm run check` does that in order.

import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { root } from "./repo-helpers.ts";

/** The paths `npm pack` would put in the tarball. */
function packedPaths(): string[] {
  const output = execSync("npm pack --dry-run --json --ignore-scripts", {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const [pack] = JSON.parse(output) as { files: { path: string }[] }[];
  assert.ok(pack);
  return pack.files.map((file) => file.path);
}

describe("the npm package", () => {
  const paths = packedPaths();

  it("holds what the CLI and the runner need at run time", () => {
    const bin = (
      JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
        bin: { keelson: string };
      }
    ).bin.keelson;
    for (const path of [
      "package.json",
      "README.md",
      "LICENSE",
      "NOTICE",
      bin,
      "dist/runner/runner.mjs",
      "dist/formats/agent-table.json",
      "schemas/pack.schema.json",
    ]) {
      assert.ok(paths.includes(path), path);
    }
  });

  it("holds no source, tests, docs or source maps", () => {
    const unwanted = paths.filter(
      (path) =>
        /^(src|test|docs|scripts|\.agents|\.github)\//.test(path) ||
        path.endsWith(".map") ||
        path.endsWith(".ts"),
    );
    assert.deepEqual(unwanted, []);
  });
});
