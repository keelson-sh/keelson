// The keelson blocks in Markdown files (docs/spec/adapters.md#entry-files-and-rules):
// the block in the project's entry file, `AGENTS.md`, with the facts text,
// the rule index, the read-only statement and the unverified-scripts line;
// and the block an entry pointer sits in, inside an agent's own entry file
// that holds the project's own content. Each block's hash is in the
// lockfile's `adapters` as `<path>#keelson` (ADR 0041).
//
// Only `node:*` modules are used, so the runner's verify can find a block by
// its key and markers.

import { GITATTRIBUTES_MARKERS, GITATTRIBUTES_PATH } from "./gitattributes.ts";
import type { BlockMarkers } from "./keelson-block.ts";
import { LOCKFILE_PATH } from "./keelson-files.ts";
import type { Rule } from "./rule-file.ts";

/** The project's entry file, at the repository root. */
export const ENTRY_PATH = "AGENTS.md";

/** What follows a file's path in the `adapters` key of its keelson block. */
export const BLOCK_SUFFIX = "#keelson";

/** The entry block's key in the lockfile's `adapters`. */
export const ENTRY_KEY = `${ENTRY_PATH}${BLOCK_SUFFIX}`;

/** The marker lines of a keelson block in a Markdown file. */
export const MARKDOWN_MARKERS: BlockMarkers = {
  begin: "<!-- keelson:begin — generated, edit outside this block -->",
  end: "<!-- keelson:end -->",
};

/**
 * The file whose keelson block the `adapters` key `key` names, such as
 * `AGENTS.md` for `AGENTS.md#keelson`; undefined for any other key.
 */
export function blockFileOf(key: string): string | undefined {
  if (!key.endsWith(BLOCK_SUFFIX)) return undefined;
  const path = key.slice(0, -BLOCK_SUFFIX.length);
  return path === "" || path.includes("#") ? undefined : path;
}

/**
 * The markers of the keelson block in the file at `path`: the `#` comment
 * markers in `.gitattributes`, the Markdown markers in any other file.
 */
export function markersOf(path: string): BlockMarkers {
  return path === GITATTRIBUTES_PATH ? GITATTRIBUTES_MARKERS : MARKDOWN_MARKERS;
}

/** The fixed facts text (docs/spec/project-layer.md#how-a-skill-uses-a-fact). */
export const FACTS_TEXT =
  "Project facts are in `.agents/project/facts.json`. When a skill names a " +
  "fact such as `commands.test`, read it there. For a file inside a path " +
  "listed under `workspaces`, use that workspace's value. If a fact is " +
  "missing, ask the user, write the answer into the facts file, then " +
  "continue. Never guess a fact.";

/** A skill that runs only when the user asks for it, and when to suggest it. */
export interface ManualSkill {
  readonly name: string;
  /** The sentence of its description that says when to use it. */
  readonly when: string;
}

/** What the entry block says about the project's skills (ADR 0093). */
export interface SkillIndex {
  /** True when `.agents/skills/` holds a skill. */
  readonly any: boolean;
  /** The manual skills, in path order. */
  readonly manual: readonly ManualSkill[];
}

/** The "Skills" section's first sentence. */
export const USE_SKILLS_TEXT =
  "Before you start any task, check whether one of the skills in " +
  "`.agents/skills/` fits it, even when the user does not name a skill. If " +
  "one fits, load it (or read its `SKILL.md`) first and follow it.";

/** The sentence before the list of manual skills. */
export const SUGGEST_SKILLS_TEXT =
  "These skills run only when the user asks for one by name. When a request " +
  "fits one, suggest it by name and say what it does:";

/**
 * The "Skills" section's lines, each group after a blank line: the
 * sentence that says to use a fitting skill, then the manual skills, one
 * line each as `- <name> — <when>`; none when the project has no skill.
 */
export function skillsSection(skills: SkillIndex): string[] {
  if (!skills.any) return [];
  const manual =
    skills.manual.length === 0
      ? []
      : [
          "",
          SUGGEST_SKILLS_TEXT,
          "",
          ...skills.manual.map((skill) => `- ${skill.name} — ${skill.when}`),
        ];
  return ["", "## Skills", "", USE_SKILLS_TEXT, ...manual];
}

/**
 * The rule's line in the rule index: `- <path> — <description>` for an
 * `always` rule, and `- <path> — <patterns> — <description>` for a scoped
 * one, each pattern in backticks, separated by `, `.
 */
export function indexLine(rule: Rule): string {
  if (rule.appliesTo === undefined)
    return `- ${rule.path} — ${rule.description}`;
  const patterns = rule.appliesTo.map((p) => `\`${p}\``).join(", ");
  return `- ${rule.path} — ${patterns} — ${rule.description}`;
}

/**
 * The rule index's lines for `rules`, in the order given: the `always`
 * rules under "Read before any change:", then the scoped rules with their
 * patterns under "Read when you work on matching files, ...", each group
 * after a blank line and left out when it has no rule.
 */
export function ruleIndex(rules: readonly Rule[]): string[] {
  const always = rules.filter((rule) => rule.appliesTo === undefined);
  const scoped = rules.filter((rule) => rule.appliesTo !== undefined);
  const group = (title: string, of: readonly Rule[]): string[] =>
    of.length === 0 ? [] : ["", title, "", ...of.map(indexLine)];
  return [
    ...group("Read before any change:", always),
    ...group(
      "Read when you work on matching files, unless your agent already loaded it:",
      scoped,
    ),
  ];
}

/**
 * The entry file's keelson block, from the begin marker through the end
 * marker with no final line break: the "Project facts" section; the
 * "Skills" section (skillsSection); the "Rules" section with the index of `rules` (left out when there are
 * none); and the "Installed packs" section, saying that the files the
 * lockfile lists are read-only and that changing one means forking its
 * pack, and, when `unverified` names packs, that those packs have scripts
 * and come from sources that are not official, so the agent asks the user
 * before it runs one (docs/spec/sources-and-trust.md#script-consent).
 */
export function entryBlock(
  rules: readonly Rule[],
  unverified: readonly string[],
  skills: SkillIndex = { any: false, manual: [] },
): string {
  const index = ruleIndex(rules);
  return [
    MARKDOWN_MARKERS.begin,
    "",
    "## Project facts",
    "",
    FACTS_TEXT,
    ...skillsSection(skills),
    ...(index.length === 0 ? [] : ["", "## Rules", ...index]),
    "",
    "## Installed packs",
    "",
    `Files listed in \`${LOCKFILE_PATH}\` are read-only. To change one, fork its pack with \`keelson fork <pack>\` and change the fork.`,
    ...(unverified.length === 0
      ? []
      : [
          "",
          `These packs have scripts and come from sources that are not official, which the keelson project has not reviewed: ${unverified.join(", ")}. Ask the user before you run a script from one of them.`,
        ]),
    "",
    MARKDOWN_MARKERS.end,
  ].join("\n");
}

/** The pointer line of an `import` pointer: Claude Code's import of `AGENTS.md`. */
export const IMPORT_POINTER = `@${ENTRY_PATH}`;

/**
 * The pointer line of a `sentence` pointer, for an agent whose entry file
 * cannot import `AGENTS.md` (ADR 0080).
 */
export const SENTENCE_POINTER = `Read ${ENTRY_PATH} at the repository root first: it holds this project's instructions for agents.`;

/** The pointer line of the pointer `kind` (docs/spec/adapters.md#entry-files-and-rules). */
export function pointerLine(kind: "import" | "sentence"): string {
  return kind === "import" ? IMPORT_POINTER : SENTENCE_POINTER;
}

/**
 * True when `text` is exactly `line`, ignoring one trailing line break (LF
 * or CRLF): the file holds only the pointer.
 */
export function onlyPointer(text: string, line: string): boolean {
  return text === line || text === `${line}\n` || text === `${line}\r\n`;
}

/** The keelson block holding the pointer `line`, with no final line break. */
export function pointerBlock(line: string): string {
  return [MARKDOWN_MARKERS.begin, line, MARKDOWN_MARKERS.end].join("\n");
}
