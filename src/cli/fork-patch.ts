// The patches `fork diff` and `fork upstream` print (ADR 0071): a unified
// diff that `git apply` takes in the source repository, file by file, with
// each path under the pack's folder in its source; and the flags `fork
// diff` gives for added lines that look specific to the project, from the
// validator's generic-content and secret rules (ADR 0025).

import type { Manifest } from "../formats/manifest.ts";
import { validateTarget } from "../validator/index.ts";
import { loadTree, type FileTree } from "../validator/load.ts";
import { memoryTree } from "./git-tree.ts";
import { unifiedDiff } from "./unified-diff.ts";
import { CLI_VERSION } from "./version.ts";

/** One side of a patch: the pack's folder in its source, and its files. */
export interface PatchSide {
  /** Such as `packs/tdd`; see ResolvedPack.folder. */
  readonly folder: string;
  /** Bytes by path inside the pack. */
  readonly files: ReadonlyMap<string, Uint8Array>;
}

/** A patch, and the new-side lines it adds, by path inside the pack. */
export interface Patch {
  /** The patch's lines, without newlines; none when nothing changed. */
  readonly lines: readonly string[];
  /** 1-based line numbers of the added lines in the new file, per path. */
  readonly added: ReadonlyMap<string, ReadonlySet<number>>;
}

/** A line of a fork's changes that looks specific to the project. */
export interface Flag {
  /** The fork's file, as installed in the repository. */
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly message: string;
}

/** The rules `fork diff` runs on a fork's added lines (ADR 0025, ADR 0071). */
const FLAG_RULES: ReadonlySet<string> = new Set([
  "stated-command",
  "stack-name",
  "fact-unknown",
  "fact-unlisted",
  "product-name",
  "secret",
]);

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@$/;

/** The new-side line numbers of the lines `diff` adds. */
function addedLines(diff: readonly string[]): Set<number> {
  const added = new Set<number>();
  let line = 0;
  for (const text of diff.slice(2)) {
    const hunk = HUNK.exec(text);
    if (hunk !== null) {
      line = Number(hunk[1]);
      continue;
    }
    if (text.startsWith("+")) added.add(line++);
    else if (text.startsWith(" ")) line++;
  }
  return added;
}

/**
 * The patch from `before` to `after`, file by file in path order: headers
 * `--- a/<folder>/<path>` and `+++ b/<folder>/<path>`, `/dev/null` for the
 * side where the file does not exist, and three lines of context.
 */
export function packPatch(before: PatchSide, after: PatchSide): Patch {
  const paths = [
    ...new Set([...before.files.keys(), ...after.files.keys()]),
  ].sort();
  const lines: string[] = [];
  const added = new Map<string, Set<number>>();
  for (const path of paths) {
    const old = before.files.get(path);
    const now = after.files.get(path);
    const diff = unifiedDiff(
      {
        label: old === undefined ? "/dev/null" : `a/${before.folder}/${path}`,
        content: old,
      },
      {
        label: now === undefined ? "/dev/null" : `b/${after.folder}/${path}`,
        content: now,
      },
    );
    if (diff.length === 0) continue;
    lines.push(...diff);
    added.set(path, addedLines(diff));
  }
  return { lines, added };
}

/** A file tree holding one pack's `files`, by path inside the pack. */
function packTree(files: ReadonlyMap<string, Uint8Array>): FileTree {
  return memoryTree(
    new Map([...files.keys()].map((path) => [path, "file" as const])),
    (path) => Buffer.from(files.get(path) ?? new Uint8Array()),
  );
}

/**
 * The flags on the lines `patch` adds to the fork's `files` (bytes by path
 * inside the pack): the validator runs on the fork's files with the base
 * version's `manifest`, so its `stack` and `facts` apply and exemption
 * comments are honoured, and each finding of a generic-content or secret
 * rule on an added line is a flag. `installed` gives each path's installed
 * path, which the flag names. Sorted by file, then line.
 */
export function patchFlags(
  manifest: Manifest,
  files: ReadonlyMap<string, Uint8Array>,
  patch: Patch,
  installed: ReadonlyMap<string, string>,
): Flag[] {
  const tree = packTree(
    new Map([["pack.json", Buffer.from(JSON.stringify(manifest))], ...files]),
  );
  const target = loadTree(tree, manifest.name, manifest.name, CLI_VERSION);
  const flags: Flag[] = [];
  for (const finding of validateTarget(target).findings) {
    if (!FLAG_RULES.has(finding.rule)) continue;
    if (patch.added.get(finding.file)?.has(finding.line) !== true) continue;
    flags.push({
      file: installed.get(finding.file) ?? finding.file,
      line: finding.line,
      rule: finding.rule,
      message: finding.message,
    });
  }
  return flags.sort((a, b) =>
    a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1,
  );
}
