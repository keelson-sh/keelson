// The facts commands (docs/spec/cli.md#facts). `keelson facts` shows the
// facts file against what installed packs need, read from the lockfile
// (ADR 0070), and writes nothing. `keelson facts set <key> <value...>` sets
// one fact in the facts file, at the root or under a workspace, through a
// plan applied all or nothing (ADR 0069).

import { realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { FACTS_PATH, type Facts } from "../formats/facts.ts";
import { contentOwners, type Lockfile } from "../formats/lockfile.ts";
import {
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
import {
  factKeyOf,
  factValue,
  factsErrors,
  factsText,
  LIST_KEYS,
  withFact,
  type FactKey,
} from "./fact-values.ts";
import { neededFacts } from "./facts-check.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadFacts, loadKeelsonFiles } from "./repository.ts";
import { writeChange } from "./writer.ts";

/** One fact installed packs need, with its values in the facts file. */
interface FactRow {
  readonly key: string;
  readonly long: boolean;
  readonly packs: readonly string[];
  /** True when the root of the facts file sets it (ADR 0070). */
  readonly set: boolean;
  /** The root value, when set. */
  readonly value?: unknown;
  /** Each workspace that sets it, path to value. */
  readonly workspaces: Readonly<Record<string, unknown>>;
}

/**
 * The row for each fact the installed packs and forks need, in the order
 * found: packs by name, then forks by name (contentOwners, ADR 0071).
 */
function factRows(
  facts: Facts | undefined,
  lockfile: Lockfile | undefined,
): FactRow[] {
  const owners = lockfile === undefined ? [] : contentOwners(lockfile);
  return neededFacts(owners).map((need) => {
    const key = factKeyOf(need.key) as FactKey;
    const value = factValue(facts, key);
    const workspaces: Record<string, unknown> = {};
    for (const [path, groups] of Object.entries(facts?.workspaces ?? {})) {
      const own = factValue(groups, key);
      if (own !== undefined) workspaces[path] = own;
    }
    return {
      key: need.key,
      long: need.long,
      packs: need.packs,
      set: value !== undefined,
      ...(value === undefined ? {} : { value }),
      workspaces,
    };
  });
}

/** The text lines for the rows: one per fact, then one per workspace value. */
function rowLines(rows: readonly FactRow[]): string[] {
  const width = Math.max(...rows.map((row) => row.key.length)) + 2;
  const lines: string[] = [];
  for (const row of rows) {
    const verb = row.long ? "read by" : "needed by";
    const state = row.set ? JSON.stringify(row.value) : "missing";
    lines.push(
      `  ${row.key.padEnd(width)}${state}  (${verb} ${row.packs.join(", ")})`,
    );
    for (const [path, value] of Object.entries(row.workspaces))
      lines.push(`    in ${path}: ${JSON.stringify(value)}`);
  }
  return lines;
}

/**
 * Prints each fact the installed packs need, from their lockfile entries'
 * `facts`, with whether the root of the facts file sets it, its value, the
 * packs that need it and each workspace's value; with `--json`, the same as
 * data. Writes nothing and exits 0; an invalid keelson file, lockfile or
 * facts file throws a CommandError.
 */
function showFacts(json: boolean, io: CommandIo): number {
  const { lockfile } = loadKeelsonFiles(io.cwd);
  const facts = loadFacts(io.cwd);
  const rows = factRows(facts, lockfile);
  if (json) {
    io.out(`${JSON.stringify({ facts: rows }, null, 2)}\n`);
    return 0;
  }
  if (rows.length === 0) {
    io.out("No installed pack needs a fact.\n");
    return 0;
  }
  const lines = [`Facts the installed packs need, from ${FACTS_PATH}:`];
  lines.push(...rowLines(rows));
  if (rows.some((row) => !row.set))
    lines.push(
      "Set a missing fact with keelson facts set <key> <value>; a skill that needs it asks for it otherwise.",
    );
  io.out(`${lines.join("\n")}\n`);
  return 0;
}

/**
 * The fact `key` names for `facts set` (ADR 0069), or a CommandError for
 * `schema`, `workspaces` and every key outside the fixed set.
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
  const found = factKeyOf(key);
  if (found !== undefined) return found;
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

/**
 * Sets the fact `key` to `values` (ADR 0069): refuses a workspace that is
 * not a folder in the repository, an invalid facts file and a value the
 * facts file's schema does not allow, writing nothing; otherwise writes
 * the facts file, created with `schema: 1` when missing, through runPlan.
 * The file is written with a 2-space indent, so a hand-formatted file
 * loses its own layout; a value that is already set changes nothing.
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
  const errors = factsErrors(next);
  if (errors.length > 0) {
    throw new CommandError(
      `The facts file cannot hold this value for ${key.key}.`,
      "Give a value the facts file allows, as each finding says.",
      errors.flatMap((issue) => [`  ${issue.message}`, `  Fix: ${issue.fix}`]),
    );
  }
  const where =
    workspace === undefined ? "" : ` for the workspace ${workspace}`;
  const text = factsText(facts, next);
  const change =
    text === undefined ? undefined : writeChange(io.cwd, FACTS_PATH, text);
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

export const factsCommand: Command = {
  name: "facts",
  args: "",
  summary: "Show the facts the installed packs need, and whether each is set.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(
        `keelson facts: takes no arguments, or set with a key and its value.\n\n${usage}`,
      );
      return 2;
    }
    return showFacts(globals.json, io);
  },
};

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
