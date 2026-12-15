// The remove command: `keelson remove <source>/<pack>` (docs/spec/cli.md#remove).
// It deletes an installed pack's files and the folders that leaves empty,
// takes the pack out of the keelson file, and rewrites the lockfile, the
// runner and the `.gitattributes` block, all or nothing (ADR 0041). It
// refuses while another installed pack requires it, as the lockfile's
// `requires` records (ADR 0022, ADR 0045), and while a file it would delete
// was edited (ADR 0043).

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import { NAMESPACED } from "../formats/primitives.ts";
import { CommandError, type Command, type CommandIo } from "./command.ts";
import { generatedFiles } from "./generated.ts";
import {
  bareName,
  CHECKS_FOLDER,
  HOOKS_FOLDER,
  LICENSES_FOLDER,
  SKILLS_FOLDER,
} from "../formats/install-paths.ts";
import {
  filesUnder,
  lockedFileDifferences,
} from "../runner/installed-files.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";
import { writeChange, type FileChange } from "./writer.ts";

/**
 * The pack's own folder that `path`, one of its installed paths, sits in:
 * its skill folder, or its folder under `.agents/keelson/hooks`, `checks` or
 * `licenses`. Undefined for a rule, which sits in `.agents/rules/` itself.
 */
function ownFolder(pack: string, path: string): string | undefined {
  const parts = path.split("/");
  if (path.startsWith(`${SKILLS_FOLDER}/`) && parts.length > 3)
    return parts.slice(0, 3).join("/");
  for (const folder of [HOOKS_FOLDER, CHECKS_FOLDER, LICENSES_FOLDER]) {
    if (path.startsWith(`${folder}/${pack}/`)) return `${folder}/${pack}`;
  }
  return undefined;
}

interface FolderPlan {
  /** The folders to remove, deepest first. */
  readonly removed: readonly string[];
  /** The pack's own folders that stay, each with the files that keep it. */
  readonly kept: readonly { folder: string; files: readonly string[] }[];
}

/**
 * The folders inside the pack's own folders, those included, that are empty
 * once `deleted` is deleted, deepest first; and the pack's own folders that
 * still hold something, with the files in them the pack did not install.
 */
function foldersOf(
  root: string,
  name: string,
  locked: LockedPack,
  deleted: ReadonlySet<string>,
): FolderPlan {
  const pack = bareName(name);
  const own = new Set<string>();
  const candidates = new Set<string>();
  for (const path of Object.keys(locked.files)) {
    const top = ownFolder(pack, path);
    if (top === undefined) continue;
    own.add(top);
    const parts = path.split("/");
    for (let end = parts.length - 1; end >= top.split("/").length; end--)
      candidates.add(parts.slice(0, end).join("/"));
  }
  const depth = (path: string): number => path.split("/").length;
  const ordered = [...candidates].sort(
    (a, b) => depth(b) - depth(a) || (a < b ? -1 : 1),
  );
  const removed = new Set<string>();
  for (const folder of ordered) {
    const absolute = join(root, folder);
    if (!existsSync(absolute)) continue;
    const empty = readdirSync(absolute, { withFileTypes: true }).every(
      (entry) => {
        const path = `${folder}/${entry.name}`;
        return entry.isDirectory() ? removed.has(path) : deleted.has(path);
      },
    );
    if (empty) removed.add(folder);
  }
  const kept = [...own]
    .filter((folder) => !removed.has(folder) && existsSync(join(root, folder)))
    .sort()
    .map((folder) => ({
      folder,
      files: filesUnder(root, folder)
        .filter((path) => !Object.hasOwn(locked.files, path))
        .sort(),
    }));
  return { removed: ordered.filter((folder) => removed.has(folder)), kept };
}

/** The keelson file without the pack in `packs` and `pinned`; an emptied field is left out. */
function withoutPack(config: KeelsonConfig, name: string): KeelsonConfig {
  const { packs, pinned, ...rest } = config;
  const keptPacks = (packs ?? []).filter((pack) => pack !== name);
  const keptPinned = Object.entries(pinned ?? {}).filter(
    ([pack]) => pack !== name,
  );
  return {
    ...rest,
    ...(keptPacks.length === 0 ? {} : { packs: keptPacks }),
    ...(keptPinned.length === 0
      ? {}
      : { pinned: Object.fromEntries(keptPinned) }),
  };
}

/**
 * The installed pack `name`'s lockfile entry, or a CommandError: for a
 * subscribed bundle, for a pack that is not in the lockfile, and for a pack
 * that came through a bundle, all of which arrive with bundles in stage 3.
 */
function lockedEntry(
  name: string,
  config: KeelsonConfig | undefined,
  lockfile: Lockfile | undefined,
): LockedPack {
  if (
    Object.hasOwn(config?.bundles ?? {}, name) ||
    Object.hasOwn(lockfile?.bundles ?? {}, name)
  ) {
    throw new CommandError(
      `${name} is a bundle, and this version of keelson cannot remove bundles yet.`,
      "Leave the bundle installed for now; removing bundles arrives in a later version of keelson.",
    );
  }
  const locked = lockfile?.packs[name];
  if (locked === undefined) {
    throw new CommandError(
      `${name} is not installed in this repository.`,
      "Give the name of a pack the lockfile lists, as <source>/<pack>.",
    );
  }
  if (locked.via !== undefined) {
    throw new CommandError(
      `${name} came through the bundle ${locked.via}, and this version of keelson cannot remove a bundle's packs yet.`,
      "Leave the pack installed for now; removing a bundle's packs arrives in a later version of keelson.",
    );
  }
  return locked;
}

/**
 * A CommandError naming every other installed pack whose lockfile entry
 * requires the pack `name` (ADR 0045), or undefined when none does.
 */
function requiredBy(
  name: string,
  lockfile: Lockfile | undefined,
): CommandError | undefined {
  const dependants = Object.entries(lockfile?.packs ?? {})
    .filter(
      ([pack, locked]) => pack !== name && locked.requires?.includes(name),
    )
    .map(([pack]) => pack)
    .sort();
  if (dependants.length === 0) return undefined;
  return new CommandError(
    `${name} cannot be removed, because other installed packs require it.`,
    `Remove each pack that requires it first, then run keelson remove ${name} again.`,
    dependants.map((pack) => `required by ${pack}`),
  );
}

/**
 * Removes the pack `name` (`<source>/<pack>`): refuses a newer lockfile, a
 * bundle, a pack that is not installed or came through a bundle, a pack
 * another installed pack requires, and a pack with an edited file, writing
 * nothing; otherwise shows the plan and applies it through runPlan.
 */
async function removePack(
  name: string,
  globals: { yes: boolean; json: boolean },
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = loadForWriting(io.cwd);
  const locked = lockedEntry(name, config, lockfile);
  const required = requiredBy(name, lockfile);
  if (required !== undefined) throw required;
  const differences = lockedFileDifferences(io.cwd, locked.files);
  const edited = differences.filter((file) => file.state === "edited");
  if (edited.length > 0) {
    throw new CommandError(
      `${name} cannot be removed, because files it installed were edited, and keelson never deletes an edit.`,
      `Restore each file, or delete the pack's files by hand, then run keelson remove ${name} again.`,
      edited.map((file) => `edited: ${file.path}`),
    );
  }
  const missing = new Set(differences.map((file) => file.path));
  const deleted = new Set(
    Object.keys(locked.files).filter((path) => !missing.has(path)),
  );
  const folders = foldersOf(io.cwd, name, locked, deleted);

  const packs = Object.fromEntries(
    Object.entries(lockfile?.packs ?? {}).filter(([pack]) => pack !== name),
  );
  const generated = generatedFiles({
    root: io.cwd,
    lockfile,
    packs,
    written: new Map(),
  });
  const configChange =
    config === undefined
      ? undefined
      : writeChange(
          io.cwd,
          CONFIG_PATH,
          renderConfig(withoutPack(config, name)),
        );
  const changes: FileChange[] = [
    ...[...deleted]
      .sort()
      .map((path): FileChange => ({ action: "delete", path })),
    ...folders.removed.map((path): FileChange => ({
      action: "remove-folder",
      path,
    })),
    ...(configChange === undefined ? [] : [configChange]),
    ...generated.changes,
  ];
  const plan: Plan = {
    changes,
    notes: folders.kept.map(
      ({ folder, files }) =>
        `${folder}/ stays, because it holds files ${name} did not install${files.length === 0 ? "" : `: ${files.join(", ")}`}.`,
    ),
    warnings: [],
  };
  return (await runPlan(plan, globals, io)).exitCode;
}

export const removeCommand: Command = {
  name: "remove",
  args: "<source>/<pack>",
  summary: "Remove an installed pack and its files.",
  run({ args, globals, usage }, io) {
    const [name] = args;
    if (args.length !== 1 || name === undefined) {
      io.err(
        `keelson remove: give one pack name, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    if (!NAMESPACED.test(name)) {
      io.err(
        `keelson remove: "${name}" is not a pack name; give <source>/<pack>, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    return removePack(name, globals, io);
  },
};
