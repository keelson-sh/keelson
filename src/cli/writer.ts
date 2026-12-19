// Applies a set of file changes all or nothing (docs/spec/cli.md, "All or
// nothing"): if any step fails, every file is restored to its earlier bytes
// and mode, every folder the run removed is made again, and every folder the
// run created is removed.

import { Buffer } from "node:buffer";
// The runner bundles this file and links its named imports before its floor
// check, so they name only what Node 12.20's fs has (ADR 0062). rmSync is
// newer: it is read from the namespace when a rollback runs.
import * as fs from "node:fs";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { RELATIVE_PATH } from "../formats/primitives.ts";
import { CommandError } from "./command.ts";

/**
 * One file a plan creates, changes or deletes, or one empty folder it
 * removes (`remove-folder`). `path` is relative, with `/`.
 */
export type FileChange =
  | {
      readonly action: "create" | "change";
      readonly path: string;
      /** The new bytes, or a string written as UTF-8. */
      readonly content: Uint8Array | string;
    }
  | { readonly action: "delete"; readonly path: string }
  | { readonly action: "remove-folder"; readonly path: string };

type Undo =
  | { readonly kind: "folder"; readonly path: string }
  | {
      readonly kind: "removed-folder";
      readonly path: string;
      readonly mode: number;
    }
  | {
      readonly kind: "file";
      readonly path: string;
      readonly before:
        { readonly bytes: Buffer; readonly mode: number } | undefined;
    };

function bytesOf(content: Uint8Array | string): Buffer {
  return typeof content === "string"
    ? Buffer.from(content, "utf8")
    : Buffer.from(content);
}

/** The file's bytes and mode, or undefined when it does not exist. */
function current(path: string): { bytes: Buffer; mode: number } | undefined {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  return { bytes, mode: statSync(path).mode };
}

function checkPaths(changes: readonly FileChange[]): void {
  const seen = new Set<string>();
  for (const { path } of changes) {
    if (!RELATIVE_PATH.test(path)) {
      throw new Error(
        `"${path}" is not a relative path inside the repository.`,
      );
    }
    if (seen.has(path)) {
      throw new Error(`"${path}" appears more than once in the changes.`);
    }
    seen.add(path);
  }
}

/** Creates the missing folders above `path`, top-down, recording each. */
function makeParents(root: string, path: string, undo: Undo[]): void {
  const missing: string[] = [];
  for (let dir = dirname(path); dir !== root && !existsSync(dir);) {
    missing.unshift(dir);
    dir = dirname(dir);
  }
  for (const dir of missing) {
    mkdirSync(dir);
    undo.push({ kind: "folder", path: dir });
  }
}

/** Undoes the recorded steps, newest first. Returns what could not be undone. */
function rollBack(undo: readonly Undo[], root: string): string[] {
  const failed: string[] = [];
  for (const step of [...undo].reverse()) {
    try {
      if (step.kind === "folder") {
        rmdirSync(step.path);
      } else if (step.kind === "removed-folder") {
        mkdirSync(step.path);
        chmodSync(step.path, step.mode);
      } else if (step.before === undefined) {
        fs.rmSync(step.path, { force: true });
      } else {
        writeFileSync(step.path, step.before.bytes);
        chmodSync(step.path, step.before.mode);
      }
    } catch (error) {
      const rel = step.path
        .slice(root.length + 1)
        .split("\\")
        .join("/");
      failed.push(`  ${rel}: ${(error as Error).message}`);
    }
  }
  return failed;
}

/**
 * Applies the changes under `root`, in order, creating folders as needed. A
 * `remove-folder` removes a folder that must be empty by then; one that is
 * not fails the run. Either every change is applied, or none is: on a
 * failure every touched file gets its earlier bytes and mode back, removed
 * folders are made again with their mode, created files and folders are
 * removed, and a CommandError names the path that failed. A path that is not relative,
 * leaves the root, or appears twice is refused before anything is written.
 */
export function applyChanges(
  root: string,
  changes: readonly FileChange[],
): void {
  checkPaths(changes);
  const base = resolve(root);
  const undo: Undo[] = [];
  let path = "";
  try {
    for (const change of changes) {
      path = change.path;
      const target = join(base, change.path);
      if (change.action === "delete") {
        undo.push({ kind: "file", path: target, before: current(target) });
        unlinkSync(target);
      } else if (change.action === "remove-folder") {
        const { mode } = statSync(target);
        rmdirSync(target);
        undo.push({ kind: "removed-folder", path: target, mode });
      } else {
        makeParents(base, target, undo);
        undo.push({ kind: "file", path: target, before: current(target) });
        writeFileSync(target, bytesOf(change.content));
      }
    }
  } catch (error) {
    const failed = rollBack(undo, base);
    const reason = (error as Error).message;
    if (failed.length > 0) {
      throw new CommandError(
        `Could not write ${path} (${reason}), and could not restore every file.`,
        "Restore the listed files with git, then run the command again.",
        failed,
      );
    }
    throw new CommandError(
      `Could not write ${path}: ${reason}.`,
      "Nothing was changed; fix the cause and run the command again.",
    );
  }
}

/**
 * The change that makes `path` under `root` hold `content`: `create` when the
 * file is missing, `change` when its bytes differ, undefined when they are
 * equal.
 */
export function writeChange(
  root: string,
  path: string,
  content: Uint8Array | string,
): FileChange | undefined {
  const before = current(join(root, path));
  if (before === undefined) return { action: "create", path, content };
  if (before.bytes.equals(bytesOf(content))) return undefined;
  return { action: "change", path, content };
}
