// A rule in `.agents/rules/` (docs/spec/pack-format.md#rules), pack-owned
// or project-owned, read for the entry file's rule index and for the
// native rule copies of agents with scoped rules
// (docs/spec/adapters.md#entry-files-and-rules).

import { Buffer } from "node:buffer";
import type { AgentRow } from "./agent-table.ts";
import { parseFrontmatter } from "./frontmatter.ts";
import { RULES_FOLDER } from "./install-paths.ts";

/** A rule read from its file. */
export interface Rule {
  /** Its path, `.agents/rules/<name>.md`. */
  readonly path: string;
  /** Its name, the file name without `.md`. */
  readonly name: string;
  /** Its one-line description. */
  readonly description: string;
  /** Its `applies-to` patterns; undefined for an `always` rule. */
  readonly appliesTo?: readonly string[];
  /** The file's bytes after the frontmatter's closing line, as they are. */
  readonly body: Uint8Array;
}

/** A native scoped-rule format: a row's `rules`. */
export type RuleFormat = NonNullable<AgentRow["rules"]>;

/**
 * True when `path` is a rule file of `.agents/rules/`: a `.md` file
 * directly in the folder, not in a folder below it.
 */
export function isRulePath(path: string): boolean {
  return /^\.agents\/rules\/[^/]+\.md$/.test(path);
}

/**
 * The byte offset in `bytes` where the body starts: after the line break
 * of the frontmatter's closing `---` line, or at the end when that line
 * has none. Call only for text whose frontmatter parsed.
 */
function bodyOffset(bytes: Uint8Array): number {
  const text = Buffer.from(bytes).toString("utf8");
  let start = 0;
  for (const [i, line] of text.split("\n").entries()) {
    const end = start + line.length;
    if (i > 0 && line.trimEnd() === "---")
      return Buffer.byteLength(text.slice(0, end + 1), "utf8");
    start = end + 1;
  }
  return bytes.length;
}

/**
 * The rule at `path` (`.agents/rules/<name>.md`) from its bytes, or the
 * one-sentence reason it cannot be read: a frontmatter that does not
 * parse, a description that is not one line of text, or not exactly one
 * of `always: true` and a non-empty `applies-to` list of patterns. Other
 * keys are left to the validator.
 */
export function readRule(
  path: string,
  bytes: Uint8Array,
): { ok: true; rule: Rule } | { ok: false; message: string } {
  const parsed = parseFrontmatter(Buffer.from(bytes).toString("utf8"));
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const data = parsed.frontmatter.data;
  const description = data.description;
  if (
    typeof description !== "string" ||
    description.trim() === "" ||
    /[\r\n]/.test(description.trim())
  ) {
    return {
      ok: false,
      message: "The rule has no one-line description.",
    };
  }
  const appliesTo = data["applies-to"];
  const scoped =
    Array.isArray(appliesTo) &&
    appliesTo.length > 0 &&
    appliesTo.every((p) => typeof p === "string" && p.trim() !== "");
  const always = data.always === true && appliesTo === undefined;
  if (!always && !(scoped && data.always === undefined)) {
    return {
      ok: false,
      message:
        "The rule needs exactly one of always: true and a non-empty applies-to list of patterns.",
    };
  }
  const name = path.slice(RULES_FOLDER.length + 1, -".md".length);
  return {
    ok: true,
    rule: {
      path,
      name,
      description: description.trim(),
      ...(always ? {} : { appliesTo: appliesTo as string[] }),
      body: bytes.slice(bodyOffset(bytes)),
    },
  };
}

/** The path of the scoped rule's native copy in `format`'s folder. */
export function nativeRulePath(rule: Rule, format: RuleFormat): string {
  return `${format.path}/${rule.name}${format.extension}`;
}

/**
 * The scoped rule's native copy in `format`: a frontmatter of the rule's
 * description, the scope key with its patterns, as a YAML list of quoted
 * globs or as one quoted string of globs separated by commas, then the
 * row's fixed keys; then the rule's body byte for byte. Strings are
 * written as JSON strings, which YAML reads as double-quoted scalars.
 */
export function nativeRuleCopy(rule: Rule, format: RuleFormat): Uint8Array {
  const patterns = rule.appliesTo ?? [];
  const scope =
    format.scopeValue === "list"
      ? [
          `${format.scopeKey}:`,
          ...patterns.map((p) => `  - ${JSON.stringify(p)}`),
        ]
      : [`${format.scopeKey}: ${JSON.stringify(patterns.join(","))}`];
  const fixed = Object.entries(format.frontmatter ?? {}).map(
    ([key, value]) => `${key}: ${String(value)}`,
  );
  const head = [
    "---",
    `description: ${JSON.stringify(rule.description)}`,
    ...scope,
    ...fixed,
    "---",
    "",
  ].join("\n");
  return Buffer.concat([Buffer.from(head, "utf8"), rule.body]);
}
