// The facts commands (docs/spec/cli.md#facts). `keelson facts set <key>
// <value...>` sets one fact in the facts file, at the root or under a
// workspace, through a plan applied all or nothing (ADR 0069).

import { realpathSync, statSync } from "node:fs";
import { join, relative, sep, isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { checkValue } from "../formats/document.ts";
import { FACTS_PATH, factsKind, type Facts } from "../formats/facts.ts";
import {
  NAME,
  NAME_HINT,
  RELATIVE_PATH,
  SHORT_FACT_KEYS,
} from "../formats/primitives.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadFacts } from "./repository.ts";
import { writeChange } from "./writer.ts";

/** The short fact keys whose value is a list (docs/spec/project-layer.md). */
const LIST_KEYS: ReadonlySet<string> = new Set(["stack.manifests"]);

/** Where a key's value goes: its group, such as `commands`, and its field. */
interface FactKey {
  readonly key: string;
  readonly group: string;
  readonly field: string;
  readonly list: boolean;
}

/**
 * The fact `key` names: a short fact key from the fixed set, or
 * `docs.<name>` for a long fact's path. Throws a CommandError for `schema`,
 * `workspaces` and every other key (ADR 0069).
 */
function factKey(key: string): FactKey {
  if (key === "schema" || key === "workspaces") {
    throw new CommandError(
      `${key} cannot be set with facts set.`,
      key === "schema"
        ? "Leave the format number to keelson; it writes it when it creates the facts file."
        : "Set a fact for a workspace with --workspace <path>.",
    );
  }
  if ((SHORT_FACT_KEYS as readonly string[]).includes(key)) {
    const [group, field] = key.split(".") as [string, string];
    return { key, group, field, list: LIST_KEYS.has(key) };
  }
  if (key.startsWith("docs.") && NAME.test(key.slice("docs.".length))) {
    return {
      key,
      group: "docs",
      field: key.slice("docs.".length),
      list: false,
    };
  }
  if (key.startsWith("docs.")) {
    throw new CommandError(
      `${key} is not a long fact's key, because its name is not ${NAME_HINT}.`,
      "Give the long fact's name in lowercase letters and digits joined by hyphens, such as docs.glossary.",
    );
  }
  throw new CommandError(
    `${key} is not one of keelson's fact keys.`,
    `Give one of ${SHORT_FACT_KEYS.join(", ")}, or docs.<name> for a long fact.`,
  );
}

/**
 * Checks that `path` names a folder inside the repository at `root`, given
 * as a relative path with `/` separators, and throws a CommandError
 * otherwise (ADR 0069).
 */
function checkWorkspace(root: string, path: string): void {
  const refuse = (): never => {
    throw new CommandError(
      `${path} is not a folder in this repository, so it cannot be a workspace.`,
      'Give the path of a folder from the repository root, with "/" separators, such as services/api.',
    );
  };
  if (!RELATIVE_PATH.test(path)) refuse();
  let real: string;
  try {
    real = realpathSync(join(root, path));
    if (!statSync(real).isDirectory()) refuse();
  } catch (error) {
    if (error instanceof CommandError) throw error;
    return refuse();
  }
  const inside = relative(realpathSync(root), real);
  if (inside === "" || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    refuse();
}

/** A plain object's copy of `value`, or an empty one when it is not an object. */
function objectOf(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

/**
 * The facts file with `key` set to `value`, at the root or under the
 * workspace `workspace`; every other key is kept as it is.
 */
function withFact(
  facts: Facts | undefined,
  key: FactKey,
  value: string | readonly string[],
  workspace: string | undefined,
): Record<string, unknown> {
  const next: Record<string, unknown> =
    facts === undefined ? { schema: 1 } : objectOf(facts);
  const set = (target: Record<string, unknown>): Record<string, unknown> => ({
    ...target,
    [key.group]: { ...objectOf(target[key.group]), [key.field]: value },
  });
  if (workspace === undefined) return set(next);
  const workspaces = objectOf(next.workspaces);
  workspaces[workspace] = set(objectOf(workspaces[workspace]));
  return { ...next, workspaces };
}

/**
 * Sets the fact `key` to `values` (ADR 0069): refuses a key outside the
 * fixed set, `schema` and `workspaces`, a workspace that is not a folder in
 * the repository, an invalid facts file and a value the facts file's schema
 * does not allow, writing nothing; otherwise writes the facts file, created
 * with `schema: 1` when missing, through runPlan. A value that is already
 * set changes nothing.
 */
async function setFact(
  key: FactKey,
  values: readonly string[],
  workspace: string | undefined,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  if (workspace !== undefined) checkWorkspace(io.cwd, workspace);
  const facts = loadFacts(io.cwd);
  const value = key.list ? values : (values[0] as string);
  const next = withFact(facts, key, value, workspace);
  const errors = checkValue(factsKind, next).filter(
    (issue) => issue.severity === "error",
  );
  if (errors.length > 0) {
    throw new CommandError(
      `The facts file cannot hold this value for ${key.key}.`,
      "Give a value the facts file allows, as each finding says.",
      errors.flatMap((issue) => [`  ${issue.message}`, `  Fix: ${issue.fix}`]),
    );
  }
  const where =
    workspace === undefined ? "" : ` for the workspace ${workspace}`;
  const change =
    facts !== undefined && isDeepStrictEqual(objectOf(facts), next)
      ? undefined
      : writeChange(io.cwd, FACTS_PATH, `${JSON.stringify(next, null, 2)}\n`);
  const plan: Plan = {
    summary: [`Set ${key.key}${where} to ${JSON.stringify(value)}.`],
    changes: change === undefined ? [] : [change],
    notes:
      change === undefined
        ? [`${key.key}${where} is already ${JSON.stringify(value)}.`]
        : [],
    warnings: [],
  };
  return (await runPlan(plan, globals, io)).exitCode;
}

export const factsSetCommand: Command = {
  name: "facts set",
  args: "<key> <value...>",
  summary:
    "Set a fact in the facts file; a list key takes each value as one item.",
  valueOptions: {
    workspace: {
      value: "<path>",
      description: "Set the fact for the workspace at this folder.",
    },
  },
  run({ args, values, globals, usage }, io) {
    const [given, ...rest] = args;
    const list = given !== undefined && LIST_KEYS.has(given);
    if (
      given === undefined ||
      rest.length === 0 ||
      (!list && rest.length > 1)
    ) {
      io.err(
        `keelson facts set: give one fact key and its value, or a list key such as stack.manifests and one or more items.\n\n${usage}`,
      );
      return 2;
    }
    return setFact(factKey(given), rest, values?.workspace, globals, io);
  },
};
