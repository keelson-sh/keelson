import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readRule } from "../src/formats/rule-file.ts";

const PATH = ".agents/rules/example.md";
const bytes = (text: string): Buffer => Buffer.from(text, "utf8");

describe("a rule file", () => {
  it("gives an always rule its name and description, without patterns", () => {
    const result = readRule(
      PATH,
      bytes(
        "---\ndescription: >\n  Folded\n  text.\nalways: true\n---\nBody.\n",
      ),
    );
    assert.ok(result.ok);
    assert.deepEqual(
      { ...result.rule, body: Buffer.from(result.rule.body).toString() },
      {
        path: PATH,
        name: "example",
        description: "Folded text.",
        body: "Body.\n",
      },
    );
  });

  it("keeps the body after the closing line byte for byte, with CRLF and a BOM", () => {
    const text =
      '﻿---\r\napplies-to: ["src/**"]\r\ndescription: Ünïcode.\r\n---\r\n\r\nBody.\r\n';
    const result = readRule(PATH, bytes(text));
    assert.ok(result.ok);
    assert.deepEqual(result.rule.appliesTo, ["src/**"]);
    assert.deepEqual(Buffer.from(result.rule.body), bytes("\r\nBody.\r\n"));
  });

  it("has an empty body when the closing line ends the file", () => {
    const result = readRule(
      PATH,
      bytes("---\ndescription: D.\nalways: true\n---"),
    );
    assert.ok(result.ok);
    assert.equal(result.rule.body.length, 0);
  });

  const unreadable: [label: string, text: string][] = [
    ["no frontmatter", "Body.\n"],
    ["no description", "---\nalways: true\n---\n"],
    [
      "a description of two lines",
      '---\ndescription: "One.\\nTwo."\nalways: true\n---\n',
    ],
    [
      "both always and applies-to",
      '---\ndescription: D.\nalways: true\napplies-to: ["a"]\n---\n',
    ],
    ["neither always nor applies-to", "---\ndescription: D.\n---\n"],
    ["an empty applies-to", "---\ndescription: D.\napplies-to: []\n---\n"],
    ["always set to false", "---\ndescription: D.\nalways: false\n---\n"],
    [
      "always false beside applies-to",
      '---\ndescription: D.\nalways: false\napplies-to: ["a"]\n---\n',
    ],
  ];
  for (const [label, text] of unreadable) {
    it(`cannot be read with ${label}`, () => {
      assert.equal(readRule(PATH, bytes(text)).ok, false);
    });
  }
});
