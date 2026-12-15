// Content hash tests.
//
// The published test vectors come from the skills CLI's README, section
// "Lock File Content Hash", at vercel-labs/skills commit
// 589a5553fa12fdb489a2b551c3a289f4db7ad4c4 (skills@1.11.0):
// https://github.com/vercel-labs/skills/blob/589a5553fa12fdb489a2b551c3a289f4db7ad4c4/README.md#lock-file-content-hash
// They are copied verbatim into test/fixtures/hash-vectors.json, which also
// records the source. The remaining cases follow the algorithm's documented
// steps (CRLF to LF in files without a NUL byte, `/` separators, sort by raw
// UTF-8 path bytes, length after normalisation).

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  hashFile,
  hashFiles,
  normalizeLineEndings,
} from "../src/hash/content-hash.ts";

interface Vector {
  name: string;
  files: { path: string; content: string }[];
  hash: string;
}

const vectors = (
  JSON.parse(
    readFileSync(
      new URL("fixtures/hash-vectors.json", import.meta.url),
      "utf8",
    ),
  ) as { vectors: Vector[] }
).vectors;

function sha256(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("hashFiles: published skills CLI vectors", () => {
  it("has the three published vectors", () => {
    assert.equal(vectors.length, 3);
  });
  for (const vector of vectors) {
    it(`reproduces ${vector.name}`, () => {
      assert.equal(hashFiles(vector.files), vector.hash);
    });
    it(`reproduces ${vector.name} with Buffer content and shuffled order`, () => {
      const files = [...vector.files].reverse().map((f) => ({
        path: f.path,
        content: Buffer.from(f.content, "utf8"),
      }));
      assert.equal(hashFiles(files), vector.hash);
    });
  }

  it("matches the README's printf form of the last vector", () => {
    // printf 'SKILL.md\0002\000a\ndocs/b.md\0002\000b\n' | sha256sum
    assert.equal(
      sha256("SKILL.md\u00002\u0000a\ndocs/b.md\u00002\u0000b\n"),
      vectors[2]?.hash,
    );
  });
});

describe("hashFiles: line endings", () => {
  it("hashes CRLF text the same as LF text", () => {
    assert.equal(
      hashFiles([{ path: "SKILL.md", content: "a\r\nb\r\n" }]),
      hashFiles([{ path: "SKILL.md", content: "a\nb\n" }]),
    );
  });

  it("frames the length after normalisation", () => {
    assert.equal(
      hashFiles([{ path: "SKILL.md", content: "# hi\r\n" }]),
      vectors[1]?.hash,
    );
  });

  it("leaves a lone CR alone", () => {
    assert.notEqual(
      hashFiles([{ path: "a.md", content: "a\rb" }]),
      hashFiles([{ path: "a.md", content: "a\nb" }]),
    );
  });

  it("leaves binary files (with a NUL byte) unchanged", () => {
    const binary = Buffer.from([0x00, 0x0d, 0x0a, 0x41]);
    const expected = sha256(
      Buffer.concat([Buffer.from("x.bin\u00004\u0000"), binary]),
    );
    assert.equal(hashFiles([{ path: "x.bin", content: binary }]), expected);
  });

  it("normalizeLineEndings returns the same bytes when there is nothing to do", () => {
    const lf = Buffer.from("a\nb\n");
    assert.equal(normalizeLineEndings(lf), lf);
    assert.deepEqual(
      Buffer.from(normalizeLineEndings(Buffer.from("a\r\n\r\n"))),
      Buffer.from("a\n\n"),
    );
  });

  it("keeps non-ASCII bytes intact while normalising", () => {
    const content = Buffer.from("é\r\n日本\r\n", "utf8");
    assert.deepEqual(
      Buffer.from(normalizeLineEndings(content)),
      Buffer.from("é\n日本\n", "utf8"),
    );
  });
});

describe("hashFiles: paths and order", () => {
  it("writes paths with /", () => {
    assert.equal(
      hashFiles([
        { path: "SKILL.md", content: "a\n" },
        { path: "docs\\b.md", content: "b\n" },
      ]),
      vectors[2]?.hash,
    );
  });

  it("sorts by raw UTF-8 bytes, not locale", () => {
    // Byte order: "B.md" (0x42) < "b.md" (0x62) < "ä.md" (0xc3 0xa4).
    const expected = sha256(
      Buffer.concat([
        Buffer.from("B.md\u00001\u00002"),
        Buffer.from("b.md\u00001\u00001"),
        Buffer.from("ä.md\u00001\u00003", "utf8"),
      ]),
    );
    const files = [
      { path: "ä.md", content: "3" },
      { path: "b.md", content: "1" },
      { path: "B.md", content: "2" },
    ];
    assert.equal(hashFiles(files), expected);
    assert.equal(hashFiles([...files].reverse()), expected);
  });

  it("refuses two files with the same path", () => {
    assert.throws(
      () =>
        hashFiles([
          { path: "a/b.md", content: "1" },
          { path: "a\\b.md", content: "2" },
        ]),
      /duplicate path a\/b\.md/,
    );
  });
});

describe("hashFile", () => {
  it("is the content hash of the file alone, under its base name", () => {
    // The lockfile example in the spec: SKILL.md = "# hi\n" hashes to 93c3....
    assert.equal(
      hashFile(".agents/skills/grilling/SKILL.md", "# hi\n"),
      vectors[1]?.hash,
    );
    assert.equal(hashFile("SKILL.md", "# hi\r\n"), vectors[1]?.hash);
    assert.equal(
      hashFile(".claude\\skills\\x\\SKILL.md", "# hi\n"),
      vectors[1]?.hash,
    );
  });

  it("changes when the file is renamed", () => {
    assert.notEqual(hashFile("README.md", "# hi\n"), vectors[1]?.hash);
  });
});
