import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GITATTRIBUTES_MARKERS,
  gitattributesBlock,
} from "../src/formats/gitattributes.ts";
import {
  findBlock,
  hashBlock,
  replaceBlock,
} from "../src/formats/keelson-block.ts";
import { hashFiles } from "../src/hash/content-hash.ts";

const BEGIN = "# keelson:begin — generated, edit outside this block";
const END = "# keelson:end";
const block = [BEGIN, "a.md text eol=lf", END].join("\n");

describe("the .gitattributes block", () => {
  it("has one line per file, sorted by path bytes, binary files marked -text", () => {
    const files = new Map<string, Uint8Array>([
      ["b/logo.png", new Uint8Array([0x89, 0x50, 0x00, 0x01])],
      ["a/SKILL.md", Buffer.from("# hi\r\n")],
      ["B/rule.md", Buffer.from("text\n")],
    ]);
    assert.equal(
      gitattributesBlock(files),
      [
        BEGIN,
        "B/rule.md text eol=lf",
        "a/SKILL.md text eol=lf",
        "b/logo.png -text",
        END,
      ].join("\n"),
    );
  });

  it("marks the generated files, such as adapter copies, as generated on GitHub and GitLab", () => {
    const files = new Map<string, Uint8Array>([
      [".claude/skills/a/SKILL.md", Buffer.from("# hi\n")],
      [".claude/skills/a/logo.png", new Uint8Array([0x00])],
      [".agents/skills/a/SKILL.md", Buffer.from("# hi\n")],
    ]);
    const generated = new Set([
      ".claude/skills/a/SKILL.md",
      ".claude/skills/a/logo.png",
    ]);
    assert.equal(
      gitattributesBlock(files, generated),
      [
        BEGIN,
        ".agents/skills/a/SKILL.md text eol=lf",
        ".claude/skills/a/SKILL.md text eol=lf linguist-generated=true gitlab-generated=true",
        ".claude/skills/a/logo.png -text linguist-generated=true gitlab-generated=true",
        END,
      ].join("\n"),
    );
  });
});

describe("a keelson block", () => {
  it("is found from the begin-marker line through the end-marker line", () => {
    const text = `before\n${block}\nafter\n`;
    const span = findBlock(text, GITATTRIBUTES_MARKERS);
    assert.ok(span !== undefined);
    assert.equal(text.slice(span.start, span.end), block);
  });

  it("is found in a file checked out with CRLF, without the last CR", () => {
    const crlf = `before\r\n${block.split("\n").join("\r\n")}\r\nafter\r\n`;
    const span = findBlock(crlf, GITATTRIBUTES_MARKERS);
    assert.ok(span !== undefined);
    assert.equal(
      crlf.slice(span.start, span.end),
      block.split("\n").join("\r\n"),
    );
  });

  for (const [label, text] of [
    ["no begin marker", `a\n${END}\n`],
    ["no end marker", `${BEGIN}\na\n`],
    ["an end marker only before the begin marker", `${END}\n${BEGIN}\n`],
    ["markers that are not whole lines", `x ${BEGIN}\n${END} x\n`],
  ]) {
    it(`is not found with ${label}`, () => {
      assert.equal(findBlock(text as string, GITATTRIBUTES_MARKERS), undefined);
    });
  }

  it("replaces only the block and keeps the rest byte for byte", () => {
    const old = [BEGIN, "old text eol=lf", END].join("\r\n");
    const text = `*.png binary\r\n${old}\r\nlast`;
    assert.equal(
      replaceBlock(text, block, GITATTRIBUTES_MARKERS),
      `*.png binary\r\n${block}\r\nlast`,
    );
  });

  it("is added at the end, on lines of its own, when its markers are missing", () => {
    assert.equal(
      replaceBlock("*.png binary", block, GITATTRIBUTES_MARKERS),
      `*.png binary\n${block}\n`,
    );
    assert.equal(
      replaceBlock("*.png binary\n", block, GITATTRIBUTES_MARKERS),
      `*.png binary\n${block}\n`,
    );
  });

  it("makes a new file of the block alone", () => {
    assert.equal(
      replaceBlock(undefined, block, GITATTRIBUTES_MARKERS),
      `${block}\n`,
    );
    assert.equal(replaceBlock("", block, GITATTRIBUTES_MARKERS), `${block}\n`);
  });

  it("hashes its text, markers included, as a one-file set named by the base name", () => {
    const expected = hashFiles([{ path: ".gitattributes", content: block }]);
    const text = `x\n${block}\ny\n`;
    assert.equal(
      hashBlock(".gitattributes", text, GITATTRIBUTES_MARKERS),
      expected,
    );
    assert.equal(
      hashBlock("sub/.gitattributes", text.split("\n").join("\r\n"), {
        ...GITATTRIBUTES_MARKERS,
      }),
      expected,
    );
  });

  it("has a different hash when a line inside it changes, and none without markers", () => {
    const edited = block.replace("a.md", "b.md");
    assert.notEqual(
      hashBlock(".gitattributes", edited, GITATTRIBUTES_MARKERS),
      hashBlock(".gitattributes", block, GITATTRIBUTES_MARKERS),
    );
    assert.equal(
      hashBlock(
        ".gitattributes",
        block.replace(END, "# keelson:stop"),
        GITATTRIBUTES_MARKERS,
      ),
      undefined,
    );
  });
});
