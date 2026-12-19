import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FACTS_PATH } from "../src/formats/facts.ts";
import { run, setup, text, write } from "./repo-helpers.ts";

const facts = (repo: string): unknown => JSON.parse(text(repo, FACTS_PATH));

/** A repository whose facts file holds `value`. */
function withFacts(value: unknown, files: Record<string, string> = {}): string {
  return setup({
    [FACTS_PATH]: `${JSON.stringify(value, null, 2)}\n`,
    ...files,
  });
}

describe("keelson facts set", () => {
  it("creates the facts file with its format number when it is missing", async (t) => {
    const repo = setup();
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
    });
    t.assert.snapshot(result.out);
  });

  it("sets a string key and keeps the rest of the file", async () => {
    const repo = withFacts({
      schema: 1,
      project: { name: "Corner Shop" },
      commands: { test: "npm test", lint: "npm run lint" },
    });
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm run test:all",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      project: { name: "Corner Shop" },
      commands: { test: "npm run test:all", lint: "npm run lint" },
    });
  });

  it("takes each argument after the list key as one item", async () => {
    const repo = withFacts({ schema: 1, stack: { manifests: ["old.json"] } });
    const result = await run(repo, [
      "facts",
      "set",
      "stack.manifests",
      "package.json",
      "services/api/package.json",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      stack: { manifests: ["package.json", "services/api/package.json"] },
    });
  });

  it("sets the path of a long fact", async () => {
    const repo = withFacts({ schema: 1 });
    const result = await run(repo, [
      "facts",
      "set",
      "docs.glossary",
      "docs/glossary.md",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      docs: { glossary: "docs/glossary.md" },
    });
  });

  it("sets a value under a workspace that is a folder", async () => {
    const repo = withFacts(
      { schema: 1, commands: { test: "npm test" } },
      { "services/api/pyproject.toml": "" },
    );
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "uv run pytest",
      "--workspace",
      "services/api",
      "--yes",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(facts(repo), {
      schema: 1,
      commands: { test: "npm test" },
      workspaces: { "services/api": { commands: { test: "uv run pytest" } } },
    });
  });

  it("refuses a workspace that is not a folder in the repository", async (t) => {
    const repo = withFacts({ schema: 1 }, { "services/api.txt": "" });
    for (const workspace of ["services/api.txt", "services/web", "../x"]) {
      const result = await run(repo, [
        "facts",
        "set",
        "commands.test",
        "npm test",
        "--workspace",
        workspace,
        "--yes",
      ]);
      assert.equal(result.code, 1, workspace);
      t.assert.snapshot(result.err);
    }
    assert.deepEqual(facts(repo), { schema: 1 });
  });

  it("refuses schema, workspaces and keys outside the fixed set", async (t) => {
    const repo = withFacts({ schema: 1 });
    for (const key of [
      "schema",
      "workspaces",
      "docs",
      "commands",
      "commands.deploy",
      "docs.Bad_Name",
    ]) {
      const result = await run(repo, ["facts", "set", key, "x", "--yes"]);
      assert.equal(result.code, 1, key);
      t.assert.snapshot(result.err);
    }
    assert.deepEqual(facts(repo), { schema: 1 });
  });

  it("refuses a value the facts file does not allow", async (t) => {
    const repo = withFacts({ schema: 1 });
    const result = await run(repo, [
      "facts",
      "set",
      "docs.glossary",
      "../glossary.md",
      "--yes",
    ]);
    assert.equal(result.code, 1);
    t.assert.snapshot(result.err);
    assert.deepEqual(facts(repo), { schema: 1 });
  });

  it("is a usage error without exactly one value for a key that is not a list", async () => {
    const repo = setup();
    for (const args of [
      ["facts", "set", "commands.test"],
      ["facts", "set", "commands.test", "npm", "test"],
      ["facts", "set"],
      ["facts", "set", "stack.manifests"],
    ]) {
      const result = await run(repo, args);
      assert.equal(result.code, 2, args.join(" "));
    }
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
  });

  it("refuses an invalid facts file and writes nothing", async () => {
    const repo = setup();
    write(repo, FACTS_PATH, "{ not json");
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
      "--yes",
    ]);
    assert.equal(result.code, 1);
    assert.equal(text(repo, FACTS_PATH), "{ not json");
  });

  it("shows the plan and writes nothing without a terminal and --yes", async () => {
    const repo = setup();
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
    ]);
    assert.equal(result.code, 1);
    assert.equal(existsSync(join(repo, FACTS_PATH)), false);
  });

  it("changes nothing when the value is already set", async () => {
    const repo = withFacts({ schema: 1, commands: { test: "npm test" } });
    const before = text(repo, FACTS_PATH);
    const result = await run(repo, [
      "facts",
      "set",
      "commands.test",
      "npm test",
      "--json",
    ]);
    assert.equal(result.code, 0);
    assert.equal(
      (JSON.parse(result.out) as { outcome: string }).outcome,
      "unchanged",
    );
    assert.equal(text(repo, FACTS_PATH), before);
  });
});
