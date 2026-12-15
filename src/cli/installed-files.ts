// An installed pack's files on disk, compared with its lockfile entry
// (docs/spec/lockfile-and-updates.md#what-verify-checks): which locked files
// were edited or deleted, and which files were added to its skill folders.
// Install, remove and verify read the repository through these.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hashFile } from "../hash/content-hash.ts";
import { SKILLS_FOLDER } from "./install-paths.ts";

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
