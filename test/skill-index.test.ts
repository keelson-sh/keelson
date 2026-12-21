import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { skillIndex, whenToUse } from "../src/cli/skill-index.ts";
import { entryBlock } from "../src/formats/entry-block.ts";

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

const skill = (name: string, description: string, manual: boolean): string =>
  `---\nname: ${name}\ndescription: ${description}\n${manual ? "disable-model-invocation: true\n" : ""}---\n\nBody.\n`;

describe("the skill index of the entry block (ADR 0093)", () => {
  it("lists the manual skills only, with the sentence that says when to use each", () => {
    const index = skillIndex(
      new Map([
        [
          ".agents/skills/kickoff/SKILL.md",
          encode(
            skill(
              "kickoff",
              "Runs the kickoff interview. Use when the user starts a new project.",
              true,
            ),
          ),
        ],
        [".agents/skills/kickoff/phase-1.md", encode("# Phase 1\n")],
        [
          ".agents/skills/fix-bug/SKILL.md",
          encode(
            skill(
              "fix-bug",
              "Fixes a bug. Use when something is broken.",
              false,
            ),
          ),
        ],
      ]),
    );
    assert.deepEqual(index, {
      any: true,
      manual: [
        { name: "kickoff", when: "Use when the user starts a new project." },
      ],
    });
  });

  it("takes the whole description when no sentence starts with Use", () => {
    assert.equal(
      whenToUse("Writes a limerick.\n  Runs only when called."),
      "Writes a limerick. Runs only when called.",
    );
  });

  it("leaves out a manual skill whose frontmatter cannot be read", () => {
    const index = skillIndex(
      new Map([[".agents/skills/broken/SKILL.md", encode("---\n: [\n---\n")]]),
    );
    assert.deepEqual(index, { any: true, manual: [] });
  });

  it("has no Skills section without skills, and the use line without manual skills", () => {
    assert.doesNotMatch(entryBlock([], []), /## Skills/);
    const block = entryBlock([], [], { any: true, manual: [] });
    assert.match(block, /## Skills/);
    assert.doesNotMatch(block, /run only when the user asks/);
  });
});
