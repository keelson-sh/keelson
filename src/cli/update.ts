// The update and outdated commands: `keelson update [<source>/<name>]` and
// `keelson outdated` (docs/spec/cli.md#update, docs/spec/cli.md#outdated).
// Both build the same plan (updates.ts) for installed packs and subscribed
// bundles; update shows and applies it, and outdated shows it and writes
// nothing.

import type { KeelsonConfig } from "../formats/config.ts";
import { forkOf, type Lockfile } from "../formats/lockfile.ts";
import { NAME, NAMESPACED } from "../formats/primitives.ts";
import {
  CommandError,
  runMode,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { formatPlan, hasWork, runPlan } from "./plan.ts";
import { loadForWriting, loadKeelsonFiles } from "./repository.ts";
import { applyUpdates, planUpdates, type UpdateInput } from "./updates.ts";

/**
 * The packs and bundles to update, and the forks to report: every
 * installed pack, subscribed bundle and fork, sorted; the bundle `name`
 * names, with each pack that came through it; the fork it names by its
 * name or by the pack it came from, alone (ADR 0071); or the pack it names.
 * Throws a CommandError for a name that is neither installed, a subscribed
 * bundle nor a fork in the lockfile.
 */
function targetsOf(
  name: string | undefined,
  lockfile: Lockfile | undefined,
): { packs: string[]; bundles: string[]; forks: string[] } {
  const packs = Object.entries(lockfile?.packs ?? {});
  const bundles = Object.keys(lockfile?.bundles ?? {});
  if (name === undefined) {
    return {
      packs: packs.map(([pack]) => pack).sort(),
      bundles: bundles.sort(),
      forks: Object.keys(lockfile?.forks ?? {}).sort(),
    };
  }
  if (bundles.includes(name)) {
    return {
      packs: packs
        .filter(([, entry]) => entry.via === name)
        .map(([pack]) => pack)
        .sort(),
      bundles: [name],
      forks: [],
    };
  }
  const fork = Object.hasOwn(lockfile?.forks ?? {}, name)
    ? name
    : forkOf(lockfile, name);
  if (fork !== undefined) return { packs: [], bundles: [], forks: [fork] };
  if (lockfile?.packs[name] === undefined) {
    throw new CommandError(
      `${name} is not installed in this repository.`,
      `Give the name of a pack or bundle the lockfile lists, or install it with keelson add ${name}.`,
    );
  }
  return { packs: [name], bundles: [], forks: [] };
}

/** The keelson file, or a CommandError when the repository has none. */
function requireConfig(config: KeelsonConfig | undefined): KeelsonConfig {
  if (config !== undefined) return config;
  throw new CommandError(
    "This repository has packs installed but no keelson file, so keelson does not know their sources.",
    "Restore .agents/keelson/config.json from git, or add each source with keelson source add, then run the command again.",
  );
}

/**
 * The update input for the packs and bundles `name` selects in the
 * repository (targetsOf), or undefined when nothing is installed. `add`
 * on a subscribed bundle uses it too, as `update <bundle>`.
 */
export function updateInputOf(
  name: string | undefined,
  files: { config: KeelsonConfig | undefined; lockfile: Lockfile | undefined },
  interactive: boolean,
  json: boolean,
  io: CommandIo,
): UpdateInput | undefined {
  const { config, lockfile } = files;
  const targets = targetsOf(name, lockfile);
  if (
    lockfile === undefined ||
    targets.packs.length + targets.bundles.length + targets.forks.length === 0
  )
    return undefined;
  return {
    config: requireConfig(config),
    lockfile,
    targets: targets.packs.map((target) => ({ name: target })),
    bundles: targets.bundles,
    forks: targets.forks,
    interactive,
    json,
    named: name !== undefined,
    command: "update",
    io,
  };
}

/** Parses the optional pack name; undefined args mean a usage error was printed. */
function packArgument(
  command: string,
  args: readonly string[],
  usage: string,
  io: CommandIo,
): { name: string | undefined } | undefined {
  const [name] = args;
  // A fork's name has no namespace (ADR 0071).
  const valid = name === undefined || NAMESPACED.test(name) || NAME.test(name);
  if (args.length > 1 || !valid) {
    io.err(
      `keelson ${command}: give at most one pack or bundle name, as <source>/<name>, such as dev/example-pack, or a fork's name.\n\n${usage}`,
    );
    return undefined;
  }
  return { name };
}

/**
 * Updates the installed pack or subscribed bundle `name`, or every one:
 * refuses a newer lockfile, a name that is not installed and a repository
 * with packs but no keelson file, writing nothing; otherwise plans the
 * update and applies it through runPlan (applyUpdates).
 */
async function updatePacks(
  name: string | undefined,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const files = loadForWriting(io.cwd);
  const interactive = runMode(globals, io) === "interactive";
  const input = updateInputOf(name, files, interactive, globals.json, io);
  if (input === undefined) {
    return (
      await runPlan({ changes: [], notes: [], warnings: [] }, globals, io)
    ).exitCode;
  }
  return applyUpdates(input, globals);
}

export const updateCommand: Command = {
  name: "update",
  args: "[<source>/<name> | <fork>]",
  summary:
    "Update every installed pack and bundle, or one, to its newest version.",
  run({ args, globals, usage }, io) {
    const parsed = packArgument("update", args, usage, io);
    if (parsed === undefined) return 2;
    return updatePacks(parsed.name, globals, io);
  },
};

/** The last line of outdated's text: whether the repository is behind, and what to run. */
function outdatedVerdict(behind: boolean, waiting: boolean): string {
  if (waiting)
    return "The repository is behind; run keelson update in a terminal to decide what is left undone.";
  if (behind)
    return "The repository is behind; keelson update applies this plan.";
  return "Every pack and bundle is up to date.";
}

/**
 * Shows the plan update would show for every installed pack and subscribed
 * bundle, asking nothing and writing nothing. Exits 1 when the repository is behind
 * (UpdatePlan.behind), otherwise 0. When it is behind only by what waits
 * for a yes, the text says so instead of "Nothing to change.". With
 * `--json`, prints the report as data.
 */
async function showOutdated(
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const files = loadKeelsonFiles(io.cwd);
  const input = updateInputOf(undefined, files, false, globals.json, io);
  const update =
    input === undefined
      ? undefined
      : await planUpdates({ ...input, interactive: false });
  const plan = update?.plan ?? { changes: [], notes: [], warnings: [] };
  const behind = update?.behind ?? false;
  if (globals.json) {
    const data = {
      behind,
      changes: plan.changes.map(({ action, path }) => ({ action, path })),
      notes: plan.notes,
      warnings: plan.warnings,
      packs: update?.packs ?? [],
      bundles: update?.bundles ?? [],
      forks: update?.forks ?? [],
    };
    io.out(`${JSON.stringify(data, null, 2)}\n`);
  } else {
    // Behind with nothing to write: everything behind waits for a yes.
    const waiting = behind && !hasWork(plan);
    io.out(formatPlan(plan, { nothingToChange: !waiting }));
    io.out(`${outdatedVerdict(behind, waiting)}\n`);
  }
  return behind ? 1 : 0;
}

export const outdatedCommand: Command = {
  name: "outdated",
  args: "",
  summary: "Show what update would change, without changing anything.",
  run({ args, globals, usage }, io) {
    if (args.length > 0) {
      io.err(`keelson outdated: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return showOutdated(globals, io);
  },
};
