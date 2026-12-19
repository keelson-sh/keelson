// A fork's content as it is now (ADR 0071): the installed files that
// belong to it, each with its path inside the pack, and their content hash,
// which equals the fork's recorded `hash` while the fork is unmodified.
// update, outdated and list report an unmodified fork, and `fork diff`
// compares these files with the fork's base.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { packPath } from "../formats/install-paths.ts";
import type { LockedFork } from "../formats/lockfile.ts";
import { hashFiles } from "../hash/content-hash.ts";
import { filesUnder, skillFolders } from "../runner/installed-files.ts";

/** One file of a fork on disk. */
export interface ForkFile {
  /** The installed path, relative to the repository root. */
  readonly path: string;
  /** Its path inside the pack, such as `skills/tdd/SKILL.md`. */
  readonly packPath: string;
  readonly bytes: Uint8Array;
}

/**
 * The files under `root` that belong to the fork `name`, sorted by path:
 * each path its `files` records that still exists, and every file now in
 * one of its skill folders, a file added there included. A path with no
 * path inside the pack is left out.
 */
export function forkFiles(
  root: string,
  name: string,
  fork: LockedFork,
): ForkFile[] {
  const paths = new Set(
    Object.keys(fork.files).filter((path) => existsSync(join(root, path))),
  );
  for (const folder of skillFolders(fork.files))
    for (const path of filesUnder(root, folder)) paths.add(path);
  const files: ForkFile[] = [];
  for (const path of [...paths].sort()) {
    const inPack = packPath(name, path);
    if (inPack === undefined) continue;
    files.push({
      path,
      packPath: inPack,
      bytes: readFileSync(join(root, path)),
    });
  }
  return files;
}

/**
 * True when the fork `name`'s files under `root` still have the content
 * hash it recorded: nothing was edited, added or deleted since its base.
 */
export function isUnmodified(
  root: string,
  name: string,
  fork: LockedFork,
): boolean {
  const hash = hashFiles(
    forkFiles(root, name, fork).map((file) => ({
      path: file.packPath,
      content: file.bytes,
    })),
  );
  return hash === fork.hash;
}
