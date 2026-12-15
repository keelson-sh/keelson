// The update and outdated commands: `keelson update [<source>/<pack>]` and
// `keelson outdated` (docs/spec/cli.md#update, docs/spec/cli.md#outdated).
// Both build the same plan (updates.ts); update shows and applies it, and
// outdated shows it and writes nothing. Bundle versions arrive in a later
// part of roadmap stage 3.

import type { KeelsonConfig } from "../formats/config.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { NAMESPACED } from "../formats/primitives.ts";
import {
  CommandError,
  runMode,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { formatPlan, runPlan } from "./plan.ts";
import { loadForWriting, loadKeelsonFiles } from "./repository.ts";
import { applyUpdates, planUpdates, type UpdateInput } from "./updates.ts";

/**
 * The packs to update: the one `name` names, or every installed pack,
 * sorted. Throws a CommandError for a bundle and for a pack that is not
 * installed.
 */
function targetsOf(
  name: string | undefined,
  config: KeelsonConfig | undefined,
  lockfile: Lockfile | undefined,
): string[] {
  if (name === undefined) return Object.keys(lockfile?.packs ?? {}).sort();
  if (
    Object.hasOwn(config?.bundles ?? {}, name) ||
    Object.hasOwn(lockfile?.bundles ?? {}, name)
  ) {
    throw new CommandError(
      `${name} is a bundle, and this version of keelson cannot update bundles yet.`,
      "Update the bundle's packs by name for now; updating bundles arrives in a later version of keelson.",
    );
  }
  if (lockfile?.packs[name] === undefined) {
    throw new CommandError(
      `${name} is not installed in this repository.`,
      `Give the name of a pack the lockfile lists, or install it with keelson add ${name}.`,
    );
  }
  return [name];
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
 * The update input for the packs `name` selects in the repository, or
 * undefined when no pack is installed.
 */
function inputOf(
  name: string | undefined,
  files: { config: KeelsonConfig | undefined; lockfile: Lockfile | undefined },
  interactive: boolean,
  json: boolean,
  io: CommandIo,
): UpdateInput | undefined {
  const { config, lockfile } = files;
  const targets = targetsOf(name, config, lockfile);
  if (lockfile === undefined || targets.length === 0) return undefined;
  return {
    config: requireConfig(config),
    lockfile,
    targets: targets.map((target) => ({ name: target })),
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
  if (args.length > 1 || (name !== undefined && !NAMESPACED.test(name))) {
    io.err(
      `keelson ${command}: give at most one pack name, as <source>/<pack>, such as dev/example-pack.\n\n${usage}`,
    );
    return undefined;
  }
  return { name };
}

/**
 * Updates the installed pack `name`, or every installed pack: refuses a
 * newer lockfile, a bundle, a pack that is not installed and a repository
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
  const input = inputOf(name, files, interactive, globals.json, io);
  if (input === undefined) {
    return (
      await runPlan({ changes: [], notes: [], warnings: [] }, globals, io)
    ).exitCode;
  }
  return applyUpdates(input, globals);
}

export const updateCommand: Command = {
  name: "update",
  args: "[<source>/<pack>]",
  summary: "Update every installed pack, or one, to its newest version.",
  run({ args, globals, usage }, io) {
    const parsed = packArgument("update", args, usage, io);
    if (parsed === undefined) return 2;
    return updatePacks(parsed.name, globals, io);
  },
};

/**
 * Shows the plan update would show for every installed pack, asking
 * nothing and writing nothing. Exits 1 when the repository is behind
 * (UpdatePlan.behind), otherwise 0. With `--json`, prints the report as
 * data.
 */
async function showOutdated(
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const files = loadKeelsonFiles(io.cwd);
  const input = inputOf(undefined, files, false, globals.json, io);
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
    };
    io.out(`${JSON.stringify(data, null, 2)}\n`);
  } else {
    io.out(formatPlan(plan));
    io.out(
      behind
        ? "The repository is behind; keelson update applies this plan.\n"
        : "Every pack is up to date.\n",
    );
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
