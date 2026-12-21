// keelson's own agent setup (ADR 0036, ADR 0052): the repository is in
// sync with keelson's own sync, the facts file is valid, and the
// repository's skills and rules pass the validator's structural checks,
// the lighter set for project-owned content
// (docs/spec/validator.md#project-owned-content).

import assert from "node:assert/strict";
import { appendFileSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parseFrontmatter } from "../src/formats/frontmatter.ts";
import { checkText } from "../src/formats/document.ts";
import { FORMATS } from "../src/formats/index.ts";
import { filesUnder } from "../src/runner/installed-files.ts";
import { CLI_VERSION } from "../src/cli/version.ts";
import { validatePath } from "../src/validator/index.ts";
import { RULES_BY_ID } from "../src/validator/rules.ts";
import { root, run, spawnRunner, tempDir } from "./repo-helpers.ts";

/** Folders of the checkout that are not part of the repository's content. */
const NOT_CONTENT = new Set([".git", "coverage", "dist", "node_modules"]);

/**
 * Whether the repository at `dir` is in sync: its committed runner's
 * `verify` passes, and the sync plan keelson would show there is empty.
 * Sync runs without a terminal and without --yes, so it writes nothing.
 */
async function inSync(
  dir: string,
): Promise<{ verify: number | null; outcome: string }> {
  const verify = spawnRunner(dir, ["verify"]).status;
  const sync = await run(dir, ["sync", "--json"]);
  return {
    verify,
    outcome: (JSON.parse(sync.out) as { outcome: string }).outcome,
  };
}

/** A copy of this repository's content in a new temporary folder. */
function copyOfRepository(): string {
  const dir = join(tempDir("keelson-own-"), "repo");
  cpSync(root, dir, {
    recursive: true,
    filter: (path) =>
      !NOT_CONTENT.has(path.slice(root.length).split(/[\\/]/)[0] ?? ""),
  });
  return dir;
}

describe("keelson's own agent setup", () => {
  it("is in sync: the runner's verify passes and a sync plan is empty (run npm run agents)", async () => {
    assert.deepEqual(await inSync(root), { verify: 0, outcome: "unchanged" });
  });

  const edits: [label: string, path: string][] = [
    ["a skill", ".agents/skills/record-decision/SKILL.md"],
    ["a scoped rule", ".agents/rules/testing.md"],
  ];
  for (const [label, path] of edits) {
    it(`is out of sync when ${label} changes without npm run agents`, async () => {
      const dir = copyOfRepository();
      assert.deepEqual(await inSync(dir), { verify: 0, outcome: "unchanged" });
      appendFileSync(join(dir, path), "\nOne more line.\n");
      const after = await inSync(dir);
      assert.equal(after.outcome, "needs-yes");
    });
  }

  it("has a valid facts file", () => {
    const result = checkText(
      FORMATS.facts.kind,
      readFileSync(join(root, ".agents/project/facts.json"), "utf8"),
    );
    assert.deepEqual(result.issues, []);
  });

  it("has skills and rules that pass the structural checks", () => {
    const dir = tempDir("keelson-own-agents-");
    cpSync(join(root, ".agents/skills"), join(dir, "skills"), {
      recursive: true,
    });
    cpSync(join(root, ".agents/rules"), join(dir, "rules"), {
      recursive: true,
    });
    const skills = filesUnder(dir, "skills")
      .filter((path) => path.endsWith("/SKILL.md"))
      .map((path) => {
        const name = path.split("/")[1] ?? "";
        const parsed = parseFrontmatter(readFileSync(join(dir, path), "utf8"));
        const manual =
          parsed.ok &&
          parsed.frontmatter.data["disable-model-invocation"] === true;
        return { name, invocation: manual ? "manual" : "auto" };
      });
    const rules = filesUnder(dir, "rules");
    writeFileSync(
      join(dir, "pack.json"),
      JSON.stringify({
        schema: 1,
        name: "keelson-own",
        version: "0.0.0",
        description: "keelson's own skills and rules, checked as a pack.",
        license: "MIT",
        skills,
        rules,
      }),
    );
    const groups = new Set(["format", "structure", "size"]);
    const findings = validatePath(dir, CLI_VERSION).findings.filter((f) =>
      groups.has(RULES_BY_ID.get(f.rule)?.group ?? ""),
    );
    assert.deepEqual(findings, []);
    assert.equal(skills.length, 3);
  });
});
