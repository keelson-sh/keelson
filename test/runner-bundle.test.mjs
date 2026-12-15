// Tests the built runner bundle, dist/runner/runner.mjs.
//
// This file is plain JavaScript so it runs unchanged on the runner's Node
// floor (Node 22, ADR 0031): CI runs it there with KEELSON_RUNNER_NODE=22,
// which makes the test fail if it ran on any other major version. Build first
// with `npm run build`.
//
// Hash vectors: see test/fixtures/hash-vectors.json, copied from the skills
// CLI README ("Lock File Content Hash"), vercel-labs/skills commit
// 589a5553fa12fdb489a2b551c3a289f4db7ad4c4.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const bundleUrl = new URL("../dist/runner/runner.mjs", import.meta.url);
const scannerUrl = new URL("../dist/validator/js-imports.js", import.meta.url);

if (!existsSync(bundleUrl) || !existsSync(scannerUrl)) {
  throw new Error("dist/ is missing: run `npm run build` before this test");
}

const vectors = JSON.parse(
  readFileSync(new URL("fixtures/hash-vectors.json", import.meta.url), "utf8"),
).vectors;

describe("runner bundle", () => {
  it("runs on the expected Node major", () => {
    const expected = process.env.KEELSON_RUNNER_NODE;
    if (expected === undefined) return;
    assert.equal(process.versions.node.split(".")[0], expected);
  });

  it("imports only node:* modules", async () => {
    const { findImports } = await import(scannerUrl.href);
    const imports = findImports(readFileSync(bundleUrl, "utf8"));
    assert.ok(imports.length > 0, "expected the bundle to import node:crypto");
    for (const ref of imports) {
      assert.ok(
        ref.specifier !== null && ref.specifier.startsWith("node:"),
        `line ${ref.line}: imports ${String(ref.specifier)}`,
      );
    }
  });

  it("reproduces the published hash vectors", async () => {
    const { hashFiles } = await import(bundleUrl.href);
    assert.equal(vectors.length, 3);
    for (const vector of vectors) {
      assert.equal(hashFiles(vector.files), vector.hash, vector.name);
    }
  });

  it("hashes one file the way the lockfile records it", async () => {
    const { hashFile } = await import(bundleUrl.href);
    assert.equal(
      hashFile(".agents/skills/x/SKILL.md", "# hi\r\n"),
      vectors[1].hash,
    );
  });

  it("normalises CRLF the same way", async () => {
    const { hashFiles } = await import(bundleUrl.href);
    assert.equal(
      hashFiles([{ path: "SKILL.md", content: "# hi\r\n" }]),
      vectors[1].hash,
    );
  });

  it("finds and hashes the .gitattributes block in a CRLF checkout", async () => {
    const { GITATTRIBUTES_MARKERS, GITATTRIBUTES_PATH, hashBlock, hashFiles } =
      await import(bundleUrl.href);
    const block = [
      GITATTRIBUTES_MARKERS.begin,
      ".agents/keelson/runner.mjs text eol=lf",
      GITATTRIBUTES_MARKERS.end,
    ];
    const text = ["*.png binary", ...block, ""].join("\r\n");
    assert.equal(
      hashBlock(GITATTRIBUTES_PATH, text, GITATTRIBUTES_MARKERS),
      hashFiles([{ path: ".gitattributes", content: block.join("\n") }]),
    );
  });
});
