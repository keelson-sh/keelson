import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { unifiedDiff } from "../src/cli/unified-diff.ts";

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

/** The lines `from` to `to`, each ending with a newline. */
function lines(from: number, to: number): string {
  let text = "";
  for (let i = from; i <= to; i++) text += `line ${i}\n`;
  return text;
}

function diff(before: string | undefined, after: string | undefined): string[] {
  return unifiedDiff(
    {
      label: "run.py (1.0.0)",
      content: before === undefined ? undefined : encode(before),
    },
    {
      label: "run.py (1.1.0)",
      content: after === undefined ? undefined : encode(after),
    },
  );
}

describe("unifiedDiff", () => {
  it("is empty for equal content, CRLF counting as LF", () => {
    assert.deepEqual(diff(lines(1, 3), lines(1, 3)), []);
    assert.deepEqual(diff("a\r\nb\r\n", "a\nb\n"), []);
  });

  it("shows a changed line with three lines of context on each side", () => {
    const after = lines(1, 10).replace("line 5\n", "line five\n");
    assert.deepEqual(diff(lines(1, 10), after), [
      "--- run.py (1.0.0)",
      "+++ run.py (1.1.0)",
      "@@ -2,7 +2,7 @@",
      " line 2",
      " line 3",
      " line 4",
      "-line 5",
      "+line five",
      " line 6",
      " line 7",
      " line 8",
    ]);
  });

  it("joins changes whose context overlaps into one hunk, and keeps changes far apart in two", () => {
    const near = lines(1, 20)
      .replace("line 5\n", "line V\n")
      .replace("line 10\n", "line X\n");
    assert.deepEqual(
      diff(lines(1, 20), near).filter((line) => line.startsWith("@@")),
      ["@@ -2,12 +2,12 @@"],
    );
    const far = lines(1, 20)
      .replace("line 2\n", "line II\n")
      .replace("line 18\n", "line XVIII\n");
    assert.deepEqual(
      diff(lines(1, 20), far).filter((line) => line.startsWith("@@")),
      ["@@ -1,5 +1,5 @@", "@@ -15,6 +15,6 @@"],
    );
  });

  it("shows inserted and deleted lines", () => {
    assert.deepEqual(diff("a\nb\nc\n", "a\nc\nd\n"), [
      "--- run.py (1.0.0)",
      "+++ run.py (1.1.0)",
      "@@ -1,3 +1,3 @@",
      " a",
      "-b",
      " c",
      "+d",
    ]);
  });

  it("shows a new file as all added lines, and a removed one as all removed", () => {
    assert.deepEqual(diff(undefined, "print(1)\nprint(2)\n"), [
      "--- run.py (1.0.0)",
      "+++ run.py (1.1.0)",
      "@@ -0,0 +1,2 @@",
      "+print(1)",
      "+print(2)",
    ]);
    assert.deepEqual(diff("print(1)\n", undefined), [
      "--- run.py (1.0.0)",
      "+++ run.py (1.1.0)",
      "@@ -1 +0,0 @@",
      "-print(1)",
    ]);
  });

  it("marks a last line without a newline", () => {
    assert.deepEqual(diff("a\nb\n", "a\nb"), [
      "--- run.py (1.0.0)",
      "+++ run.py (1.1.0)",
      "@@ -1,2 +1,2 @@",
      " a",
      "-b",
      "+b",
      "\\ No newline at end of file",
    ]);
  });

  it("rebuilds both sides from a diff with full context, for many pairs of files", () => {
    let seed = 7;
    const next = (): number => (seed = (seed * 48271) % 2147483647);
    const file = (): string => {
      const count = next() % 12;
      let text = "";
      for (let i = 0; i < count; i++) text += `${"abcd"[next() % 4]}\n`;
      return text;
    };
    for (let round = 0; round < 300; round++) {
      const before = file();
      const after = file();
      const shown = unifiedDiff(
        { label: "a", content: encode(before) },
        { label: "b", content: encode(after) },
        1000,
      ).slice(3);
      const side = (keep: string): string =>
        shown
          .filter((line) => line.startsWith(" ") || line.startsWith(keep))
          .map((line) => `${line.slice(1)}\n`)
          .join("");
      if (before === after) continue;
      assert.equal(side("-"), before, `${before} -> ${after}`);
      assert.equal(side("+"), after, `${before} -> ${after}`);
    }
  });

  it("says in one line that a binary file changed", () => {
    assert.deepEqual(diff("a\n", "a\0b\n"), [
      "Binary file run.py (1.1.0) differs from run.py (1.0.0).",
    ]);
  });
});
