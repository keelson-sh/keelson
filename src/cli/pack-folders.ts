// A pack's own folders, and which of them its deleted files leave empty
// (docs/spec/cli.md#remove): remove deletes a whole pack, and an update
// deletes the files a new version no longer has; both remove the folders
// that leaves empty and keep those that still hold something.
// packRemoval plans the deletes of a whole pack, as remove does for a pack,
// for a bundle's packs, and update for a pack a bundle no longer lists.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  bareName,
  CHECKS_FOLDER,
  HOOKS_FOLDER,
  LICENSES_FOLDER,
  SKILLS_FOLDER,
} from "../formats/install-paths.ts";
import type { LockedPack } from "../formats/lockfile.ts";
import {
  filesUnder,
  lockedFileDifferences,
} from "../runner/installed-files.ts";
import type { FileChange } from "./writer.ts";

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

export interface FolderPlan {
  /** The folders to remove, deepest first. */
  readonly removed: readonly string[];
  /** The pack's own folders that stay, each with the files that keep it. */
  readonly kept: readonly { folder: string; files: readonly string[] }[];
}

/**
 * The folders inside the own folders of the pack `name` (as `locked`
 * records it) under `root`, those included, that are empty once `deleted`
 * is deleted, deepest first; and the pack's own folders that still hold
 * something, with the files in them the pack did not install.
 */
export function emptiedFolders(
  root: string,
  name: string,
  locked: Pick<LockedPack, "files">,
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

/**
 * One note for each of `kept`, the pack `name`'s folders that stay because
 * they hold files it did not install, naming those files.
 */
export function keptFolderNotes(
  name: string,
  kept: FolderPlan["kept"],
): string[] {
  return kept.map(
    ({ folder, files }) =>
      `${folder}/ stays, because it holds files ${name} did not install${files.length === 0 ? "" : `: ${files.join(", ")}`}.`,
  );
}

/** What deleting the files of one installed pack does. */
export interface PackRemoval {
  /** The installed files that were edited; keelson never deletes an edit (ADR 0043). */
  readonly edited: readonly string[];
  /** The deletes of its files that exist, sorted, then the folders that leaves empty. */
  readonly changes: readonly FileChange[];
  /** A note for each of its folders that stays because it holds other files. */
  readonly notes: readonly string[];
}

/**
 * The removal of the installed pack `name`, as `locked` records it, under
 * `root` (docs/spec/cli.md#remove): its edited files, which refuse it; the
 * deletes of its files, leaving out those already missing; the removal of
 * the folders that leaves empty; and the notes about folders that stay.
 */
export function packRemoval(
  root: string,
  name: string,
  locked: LockedPack,
): PackRemoval {
  const differences = lockedFileDifferences(root, locked.files);
  const edited = differences
    .filter((file) => file.state === "edited")
    .map((file) => file.path);
  const missing = new Set(differences.map((file) => file.path));
  const deleted = new Set(
    Object.keys(locked.files).filter((path) => !missing.has(path)),
  );
  const folders = emptiedFolders(root, name, locked, deleted);
  return {
    edited,
    changes: [
      ...[...deleted]
        .sort()
        .map((path): FileChange => ({ action: "delete", path })),
      ...folders.removed.map((path): FileChange => ({
        action: "remove-folder",
        path,
      })),
    ],
    notes: keptFolderNotes(name, folders.kept),
  };
}
