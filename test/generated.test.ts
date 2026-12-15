import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { AGENT_TABLE, generatedFiles } from "../src/cli/generated.ts";
import { CLI_WRITTEN_BY } from "../src/cli/version.ts";
import { RUNNER_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import { hashFile } from "../src/hash/content-hash.ts";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

const H = (c: string): string => c.repeat(64);

const earlier: Lockfile = {
  schema: 1,
  writtenBy: "keelson 0.0.1",
  agentTable: "2026-01-01",
  packs: {
    "dev/gone": {
      version: "1.0.0",
      commit: "0".repeat(40),
      hash: H("1"),
      files: {},
    },
  },
  bundles: { "dev/starter": { version: "1.0.0", commit: "0".repeat(40) } },
  forks: {
    tdd: {
      from: "dev/tdd",
      version: "1.0.0",
      commit: "0".repeat(40),
      hash: H("2"),
    },
  },
  adapters: { "AGENTS.md#keelson": H("3"), [RUNNER_PATH]: H("4") },
  notInstalled: { aider: ["hooks"] },
};

describe("keelson's generated files", () => {
  it("keep the earlier bundles, forks and notInstalled, and rebuild adapters with the runner and block hashes", () => {
    const root = mkdtempSync(join(tmpdir(), "keelson-generated-"));
    temps.push(root);
    writeFileSync(join(root, "logo.png"), Buffer.from([1, 0, 2]));
    const runner = Buffer.from("// runner\n");
    const packs = {
      "dev/example-pack": {
        version: "1.0.0",
        commit: "0".repeat(40),
        hash: H("5"),
        // logo.png is read from disk; missing.md does not exist.
        files: { "logo.png": H("6"), "missing.md": H("7"), "new.md": H("8") },
      },
    };
    const { lockfile, changes } = generatedFiles({
      root,
      lockfile: earlier,
      config: undefined,
      packs,
      changes: [{ action: "create", path: "new.md", content: "new\n" }],
      runner,
    });
    const block = [
      "# keelson:begin — generated, edit outside this block",
      ".agents/keelson/runner.mjs text eol=lf",
      "logo.png -text",
      "missing.md text eol=lf",
      "new.md text eol=lf",
      "# keelson:end",
    ].join("\n");
    const agents = changes.find((change) => change.path === "AGENTS.md") as {
      content: string;
    };
    assert.deepEqual(lockfile, {
      schema: 1,
      writtenBy: CLI_WRITTEN_BY,
      agentTable: AGENT_TABLE,
      packs,
      bundles: earlier.bundles,
      forks: earlier.forks,
      adapters: {
        [RUNNER_PATH]: hashFile(RUNNER_PATH, runner),
        ".gitattributes#keelson": hashFile(".gitattributes", block),
        "AGENTS.md#keelson": hashFile("AGENTS.md", agents.content.trimEnd()),
      },
      notInstalled: earlier.notInstalled,
    });
    assert.deepEqual(
      changes.map((change) => [change.action, change.path]),
      [
        ["create", "AGENTS.md"],
        ["create", RUNNER_PATH],
        ["create", ".gitattributes"],
        ["create", ".agents/keelson/lock.json"],
      ],
    );
    assert.equal((changes[2] as { content: string }).content, `${block}\n`);
  });
});
