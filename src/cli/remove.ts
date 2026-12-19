// The remove command: `keelson remove <source>/<name>` (docs/spec/cli.md#remove).
// It deletes an installed pack's files and the folders that leaves empty,
// takes the pack out of the keelson file, records it as declined when it
// came through a bundle (ADR 0021), and rewrites the lockfile, the runner
// and the `.gitattributes` block, all or nothing (ADR 0041). It refuses
// while another installed pack requires it, as the lockfile's `requires`
// records (ADR 0022, ADR 0045), and while a file it would delete was edited
// (ADR 0043). On a bundle, it ends the subscription and removes every pack
// that came through it, or refuses as a whole (ADR 0047).

import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import { NAMESPACED } from "../formats/primitives.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { withDeclined, withoutBundle, withoutPacks } from "./config-edits.ts";
import { generatedFiles } from "./generated.ts";
import { packRemoval } from "./pack-folders.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";
import { writeChange, type FileChange } from "./writer.ts";

/**
 * The installed pack `name`'s lockfile entry, or a CommandError for a pack
 * that is not in the lockfile.
 */
function lockedEntry(name: string, lockfile: Lockfile | undefined): LockedPack {
  const locked = lockfile?.packs[name];
  if (locked === undefined) {
    throw new CommandError(
      `${name} is not installed in this repository.`,
      "Give the name of a pack or bundle the lockfile lists, as <source>/<name>.",
    );
  }
  return locked;
}

/**
 * Every installed pack not in `leaving` whose lockfile entry requires the
 * pack `name` (ADR 0045), then every fork whose recorded `requires` names
 * it, as "the fork <name>" (ADR 0071); each sorted.
 */
function dependantsOf(
  name: string,
  lockfile: Lockfile | undefined,
  leaving: readonly string[],
): string[] {
  const packs = Object.entries(lockfile?.packs ?? {})
    .filter(
      ([pack, locked]) =>
        !leaving.includes(pack) && locked.requires?.includes(name),
    )
    .map(([pack]) => pack)
    .sort();
  const forks = Object.entries(lockfile?.forks ?? {})
    .filter(([, fork]) => fork.requires?.includes(name))
    .map(([fork]) => `the fork ${fork}`)
    .sort();
  return [...packs, ...forks];
}

/**
 * A CommandError naming every other installed pack, and every fork, that
 * requires the pack `name`, or undefined when none does.
 */
function requiredBy(
  name: string,
  lockfile: Lockfile | undefined,
): CommandError | undefined {
  const dependants = dependantsOf(name, lockfile, [name]);
  if (dependants.length === 0) return undefined;
  return new CommandError(
    `${name} cannot be removed, because other installed packs or forks require it.`,
    `Remove each pack that requires it first, then run keelson remove ${name} again; a fork keeps each pack it requires installed.`,
    dependants.map((pack) => `required by ${pack}`),
  );
}

/**
 * The plan that removes the packs `names` from the repository at `root`,
 * whose files `changes` deletes, and writes `config` when there is one:
 * the lockfile without those packs, with `bundles` when given, and the
 * adapter files, runner and `.gitattributes` block, when there is a
 * lockfile.
 */
function removalPlan(
  root: string,
  files: { config: KeelsonConfig | undefined; lockfile: Lockfile | undefined },
  removed: { names: readonly string[]; bundles?: Lockfile["bundles"] },
  changes: readonly FileChange[],
  notes: readonly string[],
): Plan {
  const { config, lockfile } = files;
  const configChange =
    config === undefined
      ? undefined
      : writeChange(root, CONFIG_PATH, renderConfig(config));
  const own = [
    ...changes,
    ...(configChange === undefined ? [] : [configChange]),
  ];
  const generated =
    lockfile === undefined
      ? undefined
      : generatedFiles({
          root,
          lockfile,
          config,
          packs: Object.fromEntries(
            Object.entries(lockfile.packs).filter(
              ([pack]) => !removed.names.includes(pack),
            ),
          ),
          changes: own,
          ...(removed.bundles === undefined
            ? {}
            : { bundles: removed.bundles }),
        });
  return {
    changes: [...own, ...(generated?.changes ?? [])],
    notes: [...notes, ...(generated?.notes ?? [])],
    warnings: generated?.warnings ?? [],
  };
}

/**
 * Removes the pack `name` (`<source>/<pack>`): refuses a pack that is not
 * installed, a pack another installed pack requires, and a pack with an
 * edited file, writing nothing; otherwise shows the plan and applies it
 * through runPlan. A pack that came through a bundle is recorded as
 * declined for that bundle (ADR 0021).
 */
async function removePack(
  name: string,
  files: { config: KeelsonConfig | undefined; lockfile: Lockfile | undefined },
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = files;
  const locked = lockedEntry(name, lockfile);
  const required = requiredBy(name, lockfile);
  if (required !== undefined) throw required;
  const removal = packRemoval(io.cwd, name, locked);
  if (removal.edited.length > 0) {
    throw new CommandError(
      `${name} cannot be removed, because files it installed were edited, and keelson never deletes an edit.`,
      `Restore each file, or delete the pack's files by hand, then run keelson remove ${name} again.`,
      removal.edited.map((path) => `edited: ${path}`),
    );
  }
  const { via } = locked;
  const declined =
    via !== undefined && Object.hasOwn(config?.bundles ?? {}, via);
  const kept = config === undefined ? undefined : withoutPacks(config, [name]);
  const written =
    kept === undefined || via === undefined
      ? kept
      : withDeclined(kept, via, [name]);
  const plan = removalPlan(
    io.cwd,
    { config: written, lockfile },
    { names: [name] },
    removal.changes,
    [
      ...(declined
        ? [
            `${name} is recorded as declined for the bundle ${via}, so update does not offer it again.`,
          ]
        : []),
      ...removal.notes,
    ],
  );
  return (await runPlan(plan, globals, io)).exitCode;
}

/**
 * Removes the bundle `name` (ADR 0047): ends the subscription in the
 * keelson file and the lockfile, and removes every pack that came through
 * it, with its files. Packs installed directly stay. Refuses as a whole,
 * writing nothing, when a pack that stays requires one of the bundle's
 * packs, or one of them has an edited file, naming each.
 */
async function removeBundle(
  name: string,
  files: { config: KeelsonConfig | undefined; lockfile: Lockfile | undefined },
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = files;
  const packs = Object.entries(lockfile?.packs ?? {})
    .filter(([, locked]) => locked.via === name)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const names = packs.map(([pack]) => pack);
  const reasons: string[] = [];
  const changes: FileChange[] = [];
  const notes = [
    `This ends the subscription to the bundle ${name}, and removes the packs that came through it.`,
  ];
  for (const [pack, locked] of packs) {
    const dependants = dependantsOf(pack, lockfile, names);
    reasons.push(
      ...dependants.map((other) => `${pack} is required by ${other}`),
    );
    const removal = packRemoval(io.cwd, pack, locked);
    reasons.push(...removal.edited.map((path) => `${pack}: edited: ${path}`));
    changes.push(...removal.changes);
    notes.push(...removal.notes);
  }
  if (reasons.length > 0) {
    throw new CommandError(
      `The bundle ${name} cannot be removed, because packs that came through it are required by packs that stay or have edited files.`,
      `Remove each pack that requires one of them, and restore each edited file or delete its pack's files by hand, then run keelson remove ${name} again.`,
      reasons,
    );
  }
  const bundles = Object.fromEntries(
    Object.entries(lockfile?.bundles ?? {}).filter(
      ([bundle]) => bundle !== name,
    ),
  );
  const plan = removalPlan(
    io.cwd,
    {
      config:
        config === undefined
          ? undefined
          : withoutBundle(withoutPacks(config, names), name),
      lockfile,
    },
    { names, bundles },
    changes,
    notes,
  );
  return (await runPlan(plan, globals, io)).exitCode;
}

/**
 * Removes the pack or bundle `name` (`<source>/<name>`): refuses a newer
 * lockfile, then removes a subscribed bundle (removeBundle) or an installed
 * pack (removePack).
 */
async function removeName(
  name: string,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const files = loadForWriting(io.cwd);
  const bundle =
    Object.hasOwn(files.config?.bundles ?? {}, name) ||
    Object.hasOwn(files.lockfile?.bundles ?? {}, name);
  return bundle
    ? removeBundle(name, files, globals, io)
    : removePack(name, files, globals, io);
}

export const removeCommand: Command = {
  name: "remove",
  args: "<source>/<name>",
  summary:
    "Remove an installed pack and its files, or a bundle and the packs that came through it.",
  run({ args, globals, usage }, io) {
    const [name] = args;
    if (args.length !== 1 || name === undefined) {
      io.err(
        `keelson remove: give one pack or bundle name, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    if (!NAMESPACED.test(name)) {
      io.err(
        `keelson remove: "${name}" is not a pack or bundle name; give <source>/<name>, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    return removeName(name, globals, io);
  },
};
