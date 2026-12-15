import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { main } from "../src/cli/main.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (path: string): string => join(root, "test/fixtures", path);

function run(
  args: string[],
  nodeVersion?: string,
): { code: number; out: string; err: string } {
  let out = "";
  let err = "";
  const code = main(
    args,
    {
      out: (text) => (out += text),
      err: (text) => (err += text),
    },
    nodeVersion,
  );
  return { code, out, err };
}

describe("keelson validate", () => {
  it("exits 0 on a clean source and prints the summary", (t) => {
    const result = run(["validate", fixture("source")]);
    assert.equal(result.code, 0);
    assert.equal(result.err, "");
    t.assert.snapshot(result.out);
  });

  it("exits 1 on an error and prints each finding with its fix", (t) => {
    const result = run(["validate", fixture("invalid/stated-command")]);
    assert.equal(result.code, 1);
    t.assert.snapshot(result.out);
  });

  it("exits 0 on warnings only", () => {
    assert.equal(run(["validate", fixture("invalid/stack-name")]).code, 0);
  });

  it("prints data with --json", () => {
    const result = run(["validate", "--json", fixture("invalid/fact-unused")]);
    assert.equal(result.code, 1);
    const data = JSON.parse(result.out) as {
      kind: string;
      errors: number;
      findings: { rule: string; file: string; line: number; fix: string }[];
      packs: { name: string; passiveTokens: number }[];
    };
    assert.equal(data.kind, "pack");
    assert.equal(data.errors, 1);
    assert.deepEqual(
      data.findings.map((f) => [f.rule, f.file, f.line]),
      [["fact-unused", "pack.json", 15]],
    );
    assert.equal(data.packs[0]?.name, "fact-unused");
  });

  it("applies --strict", () => {
    assert.equal(run(["validate", fixture("invalid/trigger-overlap")]).code, 0);
    assert.equal(
      run(["validate", "--strict", fixture("invalid/trigger-overlap")]).code,
      1,
    );
  });

  it("exits 2 for a path that is neither a pack nor a source", () => {
    const result = run(["validate", fixture("files")]);
    assert.equal(result.code, 2);
    assert.match(result.err, /neither a pack/);
  });
});

describe("command line", () => {
  it("prints usage with --help", () => {
    const result = run(["--help"]);
    assert.equal(result.code, 0);
    assert.match(result.out, /Usage: keelson/);
  });

  for (const [args, message] of [
    [[], /Usage: keelson/],
    [["install"], /unknown command "install"/],
    [["validate"], /give exactly one path/],
    [["validate", "a", "b"], /give exactly one path/],
    [["validate", ".", "--colour"], /Unknown option '--colour'/],
  ] as const) {
    it(`exits 2 for: keelson ${args.join(" ")}`, () => {
      const result = run([...args]);
      assert.equal(result.code, 2);
      assert.match(result.err, message);
    });
  }

  it("refuses a Node older than the CLI's floor", () => {
    const result = run(["validate", "."], "22.12.0");
    assert.equal(result.code, 2);
    assert.match(result.err, /needs Node 24 or later; this is Node 22\.12\.0/);
  });
});
