// Reading and setting single facts in the facts file
// (docs/spec/project-layer.md#the-facts-file): what a fact key names, its
// value at the root or in a workspace, and the file with one value set.
// `facts`, `facts set` and the install-time facts check share them.

import { isDeepStrictEqual } from "node:util";
import { checkValue } from "../formats/document.ts";
import { factsKind, type Facts } from "../formats/facts.ts";
import { NAME, SHORT_FACT_KEYS } from "../formats/primitives.ts";
import type { Issue } from "../formats/schema.ts";

/** The short fact keys whose value is a list (docs/spec/project-layer.md). */
export const LIST_KEYS: ReadonlySet<string> = new Set(["stack.manifests"]);

/** Where a key's value goes: its group, such as `commands`, and its field. */
export interface FactKey {
  /** The key as written, such as `commands.test` or `docs.glossary`. */
  readonly key: string;
  readonly group: string;
  readonly field: string;
  /** True for a key whose value is a list of strings. */
  readonly list: boolean;
}

/**
 * The fact `key` names: a short fact key from the fixed set, or
 * `docs.<name>` with a long-fact name; undefined for any other key,
 * `schema` and `workspaces` included (ADR 0069).
 */
export function factKeyOf(key: string): FactKey | undefined {
  if ((SHORT_FACT_KEYS as readonly string[]).includes(key)) {
    const [group, field] = key.split(".") as [string, string];
    return { key, group, field, list: LIST_KEYS.has(key) };
  }
  const name = key.slice("docs.".length);
  if (key.startsWith("docs.") && NAME.test(name))
    return { key, group: "docs", field: name, list: false };
  return undefined;
}

/** A plain object's copy of `value`, or an empty one when it is not an object. */
function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

/**
 * The value of `key` in `groups`, the root of the facts file or one
 * workspace's facts, or undefined when it is not set there. Nothing falls
 * back from a workspace to the root.
 */
export function factValue(groups: unknown, key: FactKey): unknown {
  return objectOf(objectOf(groups)[key.group])[key.field];
}

/**
 * The facts file with `key` set to `value`, at the root or under the
 * workspace `workspace`; every other key is kept as it is. A missing file
 * starts as `{ "schema": 1 }`.
 */
export function withFact(
  facts: Facts | Record<string, unknown> | undefined,
  key: FactKey,
  value: string | readonly string[],
  workspace?: string,
): Record<string, unknown> {
  const next = facts === undefined ? { schema: 1 } : objectOf(facts);
  const set = (target: Record<string, unknown>): Record<string, unknown> => ({
    ...target,
    [key.group]: { ...objectOf(target[key.group]), [key.field]: value },
  });
  if (workspace === undefined) return set(next);
  const workspaces = objectOf(next.workspaces);
  workspaces[workspace] = set(objectOf(workspaces[workspace]));
  return { ...next, workspaces };
}

/** The errors the facts file's schema finds in `facts`; warnings are left out. */
export function factsErrors(facts: Record<string, unknown>): Issue[] {
  return checkValue(factsKind, facts).filter(
    (issue) => issue.severity === "error",
  );
}

/**
 * The facts file's text for `next`, as `JSON.stringify` writes it with a
 * 2-space indent and a trailing newline, keeping the order of keys; or
 * undefined when `next` holds the same values as `facts`, so an unchanged
 * file keeps its own formatting. A hand-formatted file that changes is
 * written in this format.
 */
export function factsText(
  facts: Facts | undefined,
  next: Record<string, unknown>,
): string | undefined {
  if (facts !== undefined && isDeepStrictEqual(objectOf(facts), next))
    return undefined;
  return `${JSON.stringify(next, null, 2)}\n`;
}
