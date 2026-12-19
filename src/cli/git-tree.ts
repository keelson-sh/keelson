// Reading a commit's files from git's object store
// (docs/spec/lockfile-and-updates.md#fetch-mechanics, step 3): for a version
// fetched from a git source, and for `keelson release`, which reads HEAD and
// the tags of the repository it runs in.

import { Buffer } from "node:buffer";
import type { FileTree, TreeEntry } from "../validator/load.ts";
import { CommandError } from "./command.ts";
import { runGit, type GitFailure } from "./git.ts";

type Env = Readonly<Record<string, string | undefined>>;

/** One entry of `git ls-tree -r -z`. */
interface GitEntry {
  readonly path: string;
  readonly mode: string;
  readonly type: string;
  readonly id: string;
}

function parseLsTree(output: Buffer): GitEntry[] {
  const entries: GitEntry[] = [];
  for (const record of output.toString("utf8").split("\0")) {
    if (record === "") continue;
    const tab = record.indexOf("\t");
    const [mode = "", type = "", id = ""] = record.slice(0, tab).split(" ");
    entries.push({ path: record.slice(tab + 1), mode, type, id });
  }
  return entries;
}

/** The contents of each object in the output of `git cat-file --batch`, by id. */
function parseBatch(output: Buffer): Map<string, Buffer> {
  const objects = new Map<string, Buffer>();
  let at = 0;
  while (at < output.length) {
    const newline = output.indexOf(0x0a, at);
    const [id = "", , size = "0"] = output
      .subarray(at, newline)
      .toString("utf8")
      .split(" ");
    const start = newline + 1;
    const end = start + Number(size);
    objects.set(id, output.subarray(start, end));
    at = end + 1;
  }
  return objects;
}

/**
 * A file tree in memory: each path in `kinds`, a file or `other`, read
 * with `read`. Folders are the parents of the paths.
 */
export function memoryTree(
  kinds: ReadonlyMap<string, TreeEntry["kind"]>,
  read: (path: string) => Buffer,
): FileTree {
  const children = new Map<string, Map<string, TreeEntry["kind"]>>();
  const add = (path: string, kind: TreeEntry["kind"]): void => {
    const slash = path.lastIndexOf("/");
    const parent = slash === -1 ? "" : path.slice(0, slash);
    const folder = children.get(parent) ?? new Map<string, TreeEntry["kind"]>();
    folder.set(path.slice(slash + 1), kind);
    children.set(parent, folder);
    if (parent !== "") add(parent, "folder");
  };
  for (const [path, kind] of kinds) add(path, kind);
  return {
    exists: (path) => path === "" || kinds.has(path) || children.has(path),
    entries: (path) =>
      [...(children.get(path) ?? [])]
        .map(([name, kind]) => ({ name, kind }))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    read,
  };
}

/**
 * A file tree over git's `entries`, with the bytes in `contents` by object
 * id. A regular file (mode 100644 or 100755) is a file; a symbolic link or
 * a submodule is `other`.
 */
function gitTree(
  entries: readonly GitEntry[],
  contents: ReadonlyMap<string, Buffer>,
): FileTree {
  const ids = new Map(entries.map((entry) => [entry.path, entry.id]));
  const kinds = new Map(
    entries.map((entry): [string, TreeEntry["kind"]] => [
      entry.path,
      entry.mode === "100644" || entry.mode === "100755" ? "file" : "other",
    ]),
  );
  return memoryTree(
    kinds,
    (path) => contents.get(ids.get(path) ?? "") ?? Buffer.alloc(0),
  );
}

/**
 * Reads every blob at `commit` in the repository `dir` into a file tree,
 * from git's object store, never from a checkout, so no line-ending
 * conversion touches the bytes. Refuses a path with an empty, `.` or `..`
 * part, which git itself never writes, so no path can lead outside the
 * pack: the CommandError says that `unsafe.subject`, such as "The tag
 * keelson/grilling/v1.2.0 of the source acme", holds it, with `unsafe.fix`.
 * Throws `failure` when git fails.
 */
export async function readCommit(
  env: Env,
  dir: string,
  commit: string,
  failure: GitFailure,
  unsafe: { readonly subject: string; readonly fix: string },
): Promise<FileTree> {
  const entries = parseLsTree(
    await runGit(["ls-tree", "-r", "-z", commit], { env, cwd: dir, failure }),
  );
  const bad = entries.find(({ path }) =>
    path
      .split("/")
      .some((part) => part === "" || part === "." || part === ".."),
  );
  if (bad !== undefined) {
    throw new CommandError(
      `${unsafe.subject} holds the path "${bad.path}", which keelson does not read.`,
      unsafe.fix,
    );
  }
  const blobs = entries.filter((entry) => entry.type === "blob");
  const contents =
    blobs.length === 0
      ? new Map<string, Buffer>()
      : parseBatch(
          await runGit(["cat-file", "--batch"], {
            env,
            cwd: dir,
            input: Buffer.from(blobs.map((blob) => `${blob.id}\n`).join("")),
            failure,
          }),
        );
  return gitTree(entries, contents);
}
