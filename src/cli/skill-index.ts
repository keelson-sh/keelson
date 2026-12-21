// What the entry block says about the project's skills (ADR 0093): whether
// there are any, and the manual ones with when to suggest each, read from
// the frontmatter of each skill in `.agents/skills/`.

import { Buffer } from "node:buffer";
import { parseFrontmatter } from "../formats/frontmatter.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import type { ManualSkill, SkillIndex } from "../formats/entry-block.ts";

/**
 * The sentence of `description` that says when to use the skill: the last
 * one that starts with "Use ", as skill descriptions end by convention;
 * the whole description, on one line, when no sentence does.
 */
export function whenToUse(description: string): string {
  const text = description.replace(/\s+/g, " ").trim();
  const sentences = text.split(/(?<=\.)\s+/);
  return sentences.filter((s) => s.startsWith("Use ")).at(-1) ?? text;
}

/**
 * The skill index of the skill files `skills`, by path: `any` when a skill
 * folder exists, and each skill whose `SKILL.md` sets
 * `disable-model-invocation: true`, in path order, with when to use it. A
 * `SKILL.md` whose frontmatter cannot be read, or that has no description,
 * is left out of the manual list.
 */
export function skillIndex(
  skills: ReadonlyMap<string, Uint8Array>,
): SkillIndex {
  const manual: ManualSkill[] = [];
  for (const [path, bytes] of skills) {
    const parts = path.slice(SKILLS_FOLDER.length + 1).split("/");
    if (parts.length !== 2 || parts[1] !== "SKILL.md") continue;
    const parsed = parseFrontmatter(Buffer.from(bytes).toString("utf8"));
    if (!parsed.ok) continue;
    const { data } = parsed.frontmatter;
    if (data["disable-model-invocation"] !== true) continue;
    const description = data.description;
    if (typeof description !== "string" || description.trim() === "") continue;
    manual.push({ name: parts[0] as string, when: whenToUse(description) });
  }
  return { any: skills.size > 0, manual };
}
