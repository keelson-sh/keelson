// keelson's own agent setup (ADR 0036): generated files are current, the
// facts file is valid, and the repository's skills and rules pass the
// validator's structural checks, the lighter set for project-owned content
// (docs/spec/validator.md#project-owned-content).

import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parseFrontmatter } from "../src/formats/frontmatter.ts";
import { checkText } from "../src/formats/document.ts";
import { FORMATS } from "../src/formats/index.ts";
import { validatePath } from "../src/validator/index.ts";
import { RULES_BY_ID } from "../src/validator/rules.ts";
import { readTree, renderAgentsMd } from "../scripts/agent-files.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

describe("keelson's own agent setup", () => {
  it("has a current keelson block in AGENTS.md (run npm run agents)", async () => {
    assert.equal(
      readFileSync(join(root, "AGENTS.md"), "utf8"),
      await renderAgentsMd(root),
    );
  });

  it("has .claude/skills identical to .agents/skills (run npm run agents)", () => {
    const original = readTree(join(root, ".agents/skills"));
    const copy = readTree(join(root, ".claude/skills"));
    assert.deepEqual([...copy.keys()].sort(), [...original.keys()].sort());
    for (const [path, bytes] of original) {
      assert.ok(
        copy.get(path)?.equals(bytes),
        `.claude/skills/${path} differs`,
      );
    }
  });

  it("points CLAUDE.md at AGENTS.md", () => {
    assert.equal(readFileSync(join(root, "CLAUDE.md"), "utf8"), "@AGENTS.md\n");
  });

  it("has a valid facts file", () => {
    const result = checkText(
      FORMATS.facts.kind,
      readFileSync(join(root, ".agents/project/facts.json"), "utf8"),
    );
    assert.deepEqual(result.issues, []);
  });

  it("has skills and rules that pass the structural checks", () => {
    const dir = mkdtempSync(join(tmpdir(), "keelson-own-agents-"));
    temps.push(dir);
    cpSync(join(root, ".agents/skills"), join(dir, "skills"), {
      recursive: true,
    });
    cpSync(join(root, ".agents/rules"), join(dir, "rules"), {
      recursive: true,
    });
    const skills = [...readTree(join(dir, "skills")).keys()]
      .filter((path) => path.endsWith("/SKILL.md"))
      .map((path) => {
        const name = path.split("/")[0] ?? "";
        const parsed = parseFrontmatter(
          readFileSync(join(dir, "skills", path), "utf8"),
        );
        const manual =
          parsed.ok &&
          parsed.frontmatter.data["disable-model-invocation"] === true;
        return { name, invocation: manual ? "manual" : "auto" };
      });
    const rules = [...readTree(join(dir, "rules")).keys()].map(
      (name) => `rules/${name}`,
    );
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
    const findings = validatePath(dir).findings.filter((f) =>
      groups.has(RULES_BY_ID.get(f.rule)?.group ?? ""),
    );
    assert.deepEqual(findings, []);
    assert.equal(skills.length, 3);
  });
});
