// Removing symbolic links for a plan (ADR 0068, D6): `adopt` replaces each
// symlink in a place keelson writes with real files. The links are removed
// before the plan's files are written, and made again if the writing
// fails, so the plan stays all or nothing.

import {
  lstatSync,
  readlinkSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { CommandError } from "./command.ts";

/** A removed link: where it was, what it pointed to, and whether at a folder. */
interface Removed {
  readonly path: string;
  readonly target: string;
  readonly folder: boolean;
}

/** Makes the removed links again, newest first; returns the ones that failed. */
function restore(removed: readonly Removed[]): string[] {
  const failed: string[] = [];
  for (const link of [...removed].reverse()) {
    try {
      symlinkSync(link.target, link.path, link.folder ? "dir" : "file");
    } catch (error) {
      failed.push(`  ${link.path}: ${(error as Error).message}`);
    }
  }
  return failed;
}

/** Removes the link at `path`; a link to a folder on Windows needs rmdir. */
function removeLink(path: string): void {
  try {
    unlinkSync(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EPERM" && code !== "EISDIR") throw error;
    rmdirSync(path);
  }
}

/**
 * Removes each symbolic link of `paths` under `root`, then runs `write`.
 * When a link cannot be removed, or `write` throws, every link removed is
 * made again before the error is passed on; `write` rolls back its own
 * files. A path that is not a link is refused before anything changes.
 */
export function withoutLinks(
  root: string,
  paths: readonly string[],
  write: () => void,
): void {
  const links = paths.map((path): Removed => {
    const absolute = join(root, path);
    if (!lstatSync(absolute).isSymbolicLink())
      throw new CommandError(
        `${path} is no longer a symbolic link.`,
        "Run the command again.",
      );
    let folder: boolean;
    try {
      folder = statSync(absolute).isDirectory();
    } catch {
      folder = false;
    }
    return { path: absolute, target: readlinkSync(absolute), folder };
  });
  const removed: Removed[] = [];
  try {
    for (const link of links) {
      removeLink(link.path);
      removed.push(link);
    }
    write();
  } catch (error) {
    const failed = restore(removed);
    if (failed.length > 0)
      throw new CommandError(
        "Writing failed, and keelson could not make every symbolic link it removed again.",
        "Restore the listed links with git, then run the command again.",
        failed,
      );
    throw error;
  }
}
