// Cleaning text keelson did not write before it is printed (ADR 0101,
// "Untrusted text").

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleanText, isSafeIdentifier } from "../src/cli/untrusted-text.ts";
import { NAME } from "../src/formats/primitives.ts";

describe("cleanText", () => {
  it("removes escape sequences in their 7-bit and C1 forms, and C1 controls", () => {
    assert.equal(
      cleanText("\u009b31mred\u009b0m\u0085x\u0090q\u009c", 50),
      "red x",
    );
    assert.equal(cleanText("a\u001b(Bb\u001bPdata\u001b\\c", 50), "abc");
  });

  it("turns line breaks and tabs into one space and trims", () => {
    assert.equal(cleanText("  one\r\n\ttwo  ", 50), "one two");
  });

  it("cuts to the limit in characters, not code units, ending in an ellipsis", () => {
    const cut = cleanText("ab😀😀😀😀", 4);
    assert.equal(cut, "ab😀…");
    assert.equal(Array.from(cut).length, 4);
    assert.equal(cleanText("abcd", 4), "abcd");
  });
});

describe("isSafeIdentifier", () => {
  it("accepts only a string that matches, fits and needs no cleaning", () => {
    assert.equal(isSafeIdentifier("tdd", NAME), true);
    assert.equal(isSafeIdentifier(3, NAME), false);
    assert.equal(isSafeIdentifier("a".repeat(101), /^a+$/), false);
    assert.equal(isSafeIdentifier("a\u202e", /^.+$/), false);
  });
});
