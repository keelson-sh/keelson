// Skill copies (docs/spec/adapters.md#skills-folders; ADR 0011): a second
// skills folder, such as `.claude/skills`, holds a byte-for-byte copy of
// every skill folder under `.agents/skills/`. A copy's path says which
// original it copies, so verify can compare the two from the lockfile's
// `adapters` alone, without the agent table.
//
// Only `node:*` modules are used, so the runner's verify can use it.

import { SKILLS_FOLDER } from "./install-paths.ts";

/**
 * A second skills folder: one folder whose name starts with `.`, then
 * `skills`, such as `.claude/skills`. Every second folder of the agent
 * table has this shape.
 */
export const SECOND_SKILLS_FOLDER = /^\.[^/]+\/skills$/;

/** A file in a second skills folder, split into its parts. */
export interface SkillCopy {
  /** The second skills folder, such as `.claude/skills`. */
  readonly folder: string;
  /** The skill's folder name. */
  readonly skill: string;
  /** The file's path inside the skill folder. */
  readonly rest: string;
  /** The original it copies: `.agents/skills/<skill>/<rest>`. */
  readonly original: string;
}

/**
 * The parts of `path` when it is a file inside a skill folder of a second
 * skills folder, such as `.claude/skills/example-skill/SKILL.md`; undefined
 * for any other path, `.agents/skills/` itself included.
 */
export function skillCopyOf(path: string): SkillCopy | undefined {
  const match = /^(\.[^/]+\/skills)\/([^/]+)\/(.+)$/.exec(path);
  if (match === null || match[1] === SKILLS_FOLDER) return undefined;
  const [, folder, skill, rest] = match as unknown as [
    string,
    string,
    string,
    string,
  ];
  return {
    folder,
    skill,
    rest,
    original: `${SKILLS_FOLDER}/${skill}/${rest}`,
  };
}

/**
 * The copy in the second skills folder `folder` of `original`, a file under
 * `.agents/skills/`: `.agents/skills/a/SKILL.md` in `.claude/skills` is
 * `.claude/skills/a/SKILL.md`.
 */
export function copyPath(folder: string, original: string): string {
  return `${folder}${original.slice(SKILLS_FOLDER.length)}`;
}
