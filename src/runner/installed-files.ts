// Installed packs' files on disk, compared with the lockfile
// (docs/spec/lockfile-and-updates.md#what-verify-checks): which locked files
// were edited or deleted, which files were added to a pack's skill folders,
// and which pack owns a path or a skill folder. Install, remove, list, why
// and verify read the repository through these.
//
// Bundled into the runner for verify, so only `node:*` modules and APIs on
// the runner's Node floor are used (ADR 0031).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LockedPack } from "../formats/lockfile.ts";
import { hashFile } from "../hash/content-hash.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";

/**
 * The files under `folder` (relative to `root`), as relative paths with
 * `/`, in the order the file system lists them. None when the folder is
 * missing.
 */
export function filesUnder(root: string, folder: string): string[] {
  const absolute = join(root, folder);
  if (!existsSync(absolute)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) out.push(...filesUnder(root, path));
    else out.push(path);
  }
  return out;
}

/**
 * The skill folders, such as `.agents/skills/example-skill`, that the
 * installed paths in `files` sit in.
 */
export function skillFolders(
  files: Readonly<Record<string, string>>,
): Set<string> {
  const folders = new Set<string>();
  for (const path of Object.keys(files)) {
    const parts = path.split("/");
    if (path.startsWith(`${SKILLS_FOLDER}/`) && parts.length > 3)
      folders.add(parts.slice(0, 3).join("/"));
  }
  return folders;
}

/** A locked file that is not as the lockfile records it. */
export interface LockedFileDifference {
  /** The installed path. */
  readonly path: string;
  /** `edited`: its file hash differs; `missing`: it does not exist. */
  readonly state: "edited" | "missing";
}

/**
 * Each installed path in `files` (path to file hash, as a lockfile entry
 * records it) whose file under `root` is missing or has another file hash,
 * sorted by path. CRLF counts as LF, as in every file hash.
 */
export function lockedFileDifferences(
  root: string,
  files: Readonly<Record<string, string>>,
): LockedFileDifference[] {
  const found: LockedFileDifference[] = [];
  for (const [path, hash] of Object.entries(files)) {
    const absolute = join(root, path);
    if (!existsSync(absolute)) found.push({ path, state: "missing" });
    else if (hashFile(path, readFileSync(absolute)) !== hash)
      found.push({ path, state: "edited" });
  }
  return found.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/**
 * The files under `root` inside the skill folders of `files` that `files`
 * does not list, sorted by path: files added by hand to a pack-owned skill
 * folder.
 */
export function unlistedInSkillFolders(
  root: string,
  files: Readonly<Record<string, string>>,
): string[] {
  const added: string[] = [];
  for (const folder of skillFolders(files)) {
    for (const path of filesUnder(root, folder)) {
      if (!Object.hasOwn(files, path)) added.push(path);
    }
  }
  return added.sort();
}

/**
 * Each installed path of `packs` (a lockfile's `packs`), with the pack that
 * owns it.
 */
export function ownersByPath(
  packs: Readonly<Record<string, LockedPack>>,
): Map<string, string> {
  const owners = new Map<string, string>();
  for (const [name, locked] of Object.entries(packs)) {
    for (const path of Object.keys(locked.files)) owners.set(path, name);
  }
  return owners;
}

/**
 * Each pack-owned skill folder of `packs` (a lockfile's `packs`), such as
 * `.agents/skills/example-skill`, with the pack that owns it.
 */
export function skillFolderOwners(
  packs: Readonly<Record<string, LockedPack>>,
): Map<string, string> {
  const owners = new Map<string, string>();
  for (const [name, locked] of Object.entries(packs)) {
    for (const folder of skillFolders(locked.files)) owners.set(folder, name);
  }
  return owners;
}
