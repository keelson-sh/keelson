import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  codeSpans,
  findExemptions,
  jaccard,
  markdownLines,
  markdownLinks,
  namePattern,
  sentenceAround,
  words,
} from "../src/validator/text.ts";

const doc = [
  "# Title", // 1
  "", // 2
  "Use `commands.test` and [a link](a.md).", // 3
  "````sh", // 4: opens a four-backtick fence
  "`not.code` [no](b.md)", // 5
  "```", // 6: shorter, does not close it
  "~~~", // 7: other character, does not close it
  "````", // 8: closes it
  "![image](img/x.png) and `[no](c.md)`", // 9
  "[ref]: <d e.md>", // 10
  '[t](e.md "title") <!-- [no](f.md) -->', // 11
].join("\n");

describe("markdown helpers", () => {
  it("tracks fenced code, closed only by a matching fence", () => {
    const lines = markdownLines(doc);
    assert.deepEqual(
      lines.filter((l) => l.inFence).map((l) => l.number),
      [4, 5, 6, 7, 8],
    );
  });

  it("finds inline code outside fences", () => {
    assert.deepEqual(codeSpans(markdownLines(doc)), [
      { line: 3, value: "commands.test" },
      { line: 9, value: "[no](c.md)" },
    ]);
  });

  it("finds links, images and reference definitions outside code and comments", () => {
    assert.deepEqual(
      markdownLinks(markdownLines(doc)).map((l) => [l.line, l.target]),
      [
        [3, "a.md"],
        [9, "img/x.png"],
        [10, "d e.md"],
        [11, "e.md"],
      ],
    );
  });

  it("finds the sentence around a link", () => {
    const lines = markdownLines(
      "Intro line.\nRead this first. If the helper is\ninstalled, see [it](x.md). Then stop.\n\nNext paragraph.",
    );
    assert.equal(
      sentenceAround(lines, 3, "[it](x.md)"),
      "If the helper is installed, see [it](x.md).",
    );
    assert.equal(
      sentenceAround(lines, 5, "[missing](y.md)"),
      "Next paragraph.",
    );
  });
});

describe("findExemptions", () => {
  it("reads Markdown, script and shell forms", () => {
    const text = [
      "<!-- keelson-ignore stack-name: about React -->",
      "Use React.",
      "Ship it. <!-- keelson-ignore product-name: upstream host -->",
      "// keelson-ignore secret: test value",
      "const value = 'x'; # keelson-ignore secret: trailing",
      "<!-- keelson-ignore stack-name -->",
      "<!-- keelson-ignore: no rule -->",
    ].join("\n");
    const { exemptions, malformed } = findExemptions(text);
    assert.deepEqual(
      exemptions.map((e) => [e.commentLine, e.line, e.rule, e.reason]),
      [
        [1, 2, "stack-name", "about React"],
        [3, 3, "product-name", "upstream host"],
        [4, 5, "secret", "test value"],
        [5, 5, "secret", "trailing"],
      ],
    );
    assert.deepEqual(
      malformed.map((m) => m.line),
      [6, 7],
    );
  });
});

describe("word comparison", () => {
  it("measures Jaccard similarity without common words", () => {
    const stop = new Set(["the", "a"]);
    const a = words("Review the code for bugs", stop);
    const b = words("Review a diff for bugs", stop);
    assert.deepEqual([...a], ["review", "code", "for", "bugs"]);
    assert.equal(jaccard(a, b), 3 / 5);
    assert.equal(jaccard(new Set(), new Set()), 0);
  });

  it("matches names as whole words", () => {
    assert.ok(namePattern("react").test("Use React here."));
    assert.ok(!namePattern("react").test("Be reactive."));
    assert.ok(!namePattern("react").test("Install react-dom."));
    assert.ok(namePattern("next.js").test("A Next.js app."));
    assert.ok(!namePattern("next.js").test("next.jsx"));
    assert.ok(namePattern("github issues").test("File it in GitHub  Issues."));
    assert.ok(!namePattern("npm").test("see example.com/npm"));
  });

  it("matches a name in its own casing only when asked to", () => {
    assert.ok(namePattern("Slack", { caseSensitive: true }).test("In Slack."));
    assert.ok(!namePattern("Slack", { caseSensitive: true }).test("No slack."));
    assert.ok(namePattern("Slack").test("No slack."));
  });
});
