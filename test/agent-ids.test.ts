import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { closestIds, unknownAgent } from "../src/runner/agent-ids.ts";

const ids = SHIPPED_TABLE.agents.map((row) => row.id);

describe("the closest known agent ids", () => {
  const cases: [given: string, expected: string[]][] = [
    ["claude-cod", ["claude-code"]],
    ["Claude-Code", ["claude-code"]],
    ["codx", ["codex"]],
    ["codex-cli", ["codex"]],
    ["kiro", ["kiro-cli", "kiro-ide"]],
    ["gemini", ["gemini-cli", "gemini-android-studio"]],
    ["copilt", ["copilot"]],
    ["example-agent", []],
    ["xy", []],
    ["c", []],
  ];
  for (const [given, expected] of cases) {
    it(`for "${given}" are ${expected.length === 0 ? "none" : expected.join(", ")}`, () => {
      assert.deepEqual(closestIds(given, ids), expected);
    });
  }

  it("names at most three, closest first and in table order on a tie", () => {
    assert.deepEqual(closestIds("abc", ["abcdef", "abx", "abc-x"]), [
      "abx",
      "abc-x",
      "abcdef",
    ]);
    assert.deepEqual(closestIds("abc", ["abz", "abx", "ab", "abd"]), [
      "abz",
      "abx",
      "ab",
    ]);
  });

  it("says the closest ids, or that none is close", (t) => {
    t.assert.snapshot([
      unknownAgent("claude-cod", ids),
      unknownAgent("kiro", ids),
      unknownAgent("example-agent", ids),
    ]);
  });
});
