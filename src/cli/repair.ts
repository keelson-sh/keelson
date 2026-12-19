// The repair command: `keelson repair [<source>/<name>]`
// (docs/spec/cli.md#repair, ADR 0072). It restores the pack-owned files
// that were edited or deleted to their locked content, by reading the
// locked version of their pack again: every installed pack with such a
// file, or the one named. A pack whose files all match is not read. A file
// added to a pack's skill folder is named and left, because it may be
// work that git does not hold. The generated files are written as sync
// writes them, in the same plan; the lockfile's pack entries do not change.

import { bareName, packPath } from "../formats/install-paths.ts";
import { forkOf, type LockedPack, type Lockfile } from "../formats/lockfile.ts";
import { NAME, NAMESPACED } from "../formats/primitives.ts";
import {
  lockedFileDifferences,
  unlistedInSkillFolders,
} from "../runner/installed-files.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { generatedFiles } from "./generated.ts";
import { packReader, type PackReader } from "./pack-reader.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** What repair finds for one installed pack. */
interface Damage {
  readonly name: string;
  readonly locked: LockedPack;
  /** Its locked files that were edited or deleted, sorted. */
  readonly restore: readonly string[];
  /** Files added to its skill folders, sorted; repair leaves them. */
  readonly added: readonly string[];
}

/**
 * The packs to repair: the installed pack `name`, or every installed pack
 * when it is undefined, each with what differs from the lockfile. Throws a
 * CommandError for a name that is a fork, which is project-owned, or not
 * installed.
 */
function damageOf(
  root: string,
  name: string | undefined,
  lockfile: Lockfile | undefined,
): Damage[] {
  const packs = Object.entries(lockfile?.packs ?? {}).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  if (name !== undefined && lockfile?.packs[name] === undefined) {
    const fork = Object.hasOwn(lockfile?.forks ?? {}, name)
      ? name
      : forkOf(lockfile, name);
    if (fork !== undefined) {
      throw new CommandError(
        `${fork} is a fork, and its files are project-owned, so repair does not restore them.`,
        `Restore a fork's file from git, as for any file of the project's own.`,
      );
    }
    throw new CommandError(
      `${name} is not installed in this repository.`,
      "Give the name of a pack the lockfile lists, as <source>/<name>.",
    );
  }
  return packs
    .filter(([pack]) => name === undefined || pack === name)
    .map(([pack, locked]) => ({
      name: pack,
      locked,
      restore: lockedFileDifferences(root, locked.files).map(
        (file) => file.path,
      ),
      added: unlistedInSkillFolders(root, locked.files),
    }));
}

/**
 * The changes that restore `damage.restore` from the pack's locked version,
 * read through `reader`. Throws a CommandError when the source no longer
 * offers the locked version, or holds other content at it: a moved tag
 * stops the reader itself, and a local folder may hold another version.
 */
async function restoreChanges(
  root: string,
  damage: Damage,
  reader: PackReader,
): Promise<FileChange[]> {
  const { name, locked } = damage;
  const { versions } = await reader.versions(name);
  if (!versions.some(({ version }) => version === locked.version)) {
    throw new CommandError(
      `${name} ${locked.version}, the locked version, is no longer offered by its source, so repair cannot read it.`,
      `Restore the files from git, or fork the pack with keelson fork ${name} to keep them as they are.`,
    );
  }
  const { pack } = await reader.read(name, locked.version);
  if (pack.hash !== locked.hash) {
    throw new CommandError(
      `The source of ${name} holds other content at ${locked.version} than the lockfile records, so repair cannot restore it.`,
      "Point the source at what was installed, or restore the files from git.",
    );
  }
  const bare = bareName(name);
  return damage.restore.map(
    (path) =>
      writeChange(
        root,
        path,
        pack.files.get(packPath(bare, path) ?? "") ?? new Uint8Array(),
      ) as FileChange,
  );
}

/**
 * Repairs the installed pack `name`, or every one: refuses a fork and a
 * name that is not installed, writing nothing; reads each pack with an
 * edited or deleted file again at its locked version, and shows the plan
 * that restores them and writes the generated files; applies it through
 * runPlan. Exits 1 when a file added to a pack's skill folder is left.
 */
async function repair(
  name: string | undefined,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = loadForWriting(io.cwd);
  const damaged = damageOf(io.cwd, name, lockfile);
  const restoring = damaged.filter((damage) => damage.restore.length > 0);
  const added = damaged.flatMap((damage) =>
    damage.added.map((path) => ({ pack: damage.name, path })),
  );
  const warnings = added.map(
    ({ pack, path }) =>
      `${path} sits in a skill folder of ${pack} and is not one of its files; repair leaves it, and verify fails until it is moved out of the folder or the pack is forked with keelson fork ${pack}.`,
  );
  const own: FileChange[] = [];
  if (restoring.length > 0) {
    if (config === undefined) {
      throw new CommandError(
        "This repository has packs installed but no keelson file, so keelson does not know their sources.",
        "Restore .agents/keelson/config.json from git, then run keelson repair again.",
      );
    }
    const reader = packReader(config, lockfile, io);
    for (const damage of restoring)
      own.push(...(await restoreChanges(io.cwd, damage, reader)));
  }
  const generated =
    own.length === 0 || lockfile === undefined
      ? undefined
      : generatedFiles({
          root: io.cwd,
          lockfile,
          config,
          packs: lockfile.packs,
          changes: own,
        });
  const plan: Plan = {
    changes: [...own, ...(generated?.changes ?? [])],
    notes: [
      ...restoring.map(
        (damage) =>
          `${damage.name} ${damage.locked.version} is read again from its source, to restore ${damage.restore.length === 1 ? "1 file" : `${damage.restore.length} files`}.`,
      ),
      ...(restoring.length === 0 && added.length === 0
        ? [
            "Every pack-owned file matches the lockfile, so there is nothing to repair.",
          ]
        : []),
      ...(generated?.notes ?? []),
    ],
    warnings: [...warnings, ...(generated?.warnings ?? [])],
    data: {
      repaired: restoring.map((damage) => ({
        name: damage.name,
        version: damage.locked.version,
        files: damage.restore,
      })),
      added,
    },
  };
  const { exitCode } = await runPlan(plan, globals, io);
  return added.length > 0 ? 1 : exitCode;
}

export const repairCommand: Command = {
  name: "repair",
  args: "[<source>/<name>]",
  summary:
    "Restore edited or deleted pack-owned files by reading their locked version again.",
  run({ args, globals, usage }, io) {
    const [name] = args;
    // A fork's name has no namespace; repair names it to refuse it.
    const valid =
      name === undefined || NAMESPACED.test(name) || NAME.test(name);
    if (args.length > 1 || !valid) {
      io.err(
        `keelson repair: give at most one installed pack's name, as <source>/<name>, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    return repair(name, globals, io);
  },
};
