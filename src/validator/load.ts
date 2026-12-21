// Reads what `keelson validate <path>` is pointed at: one pack, or a whole
// source (packs/ and bundles/, possibly under the folder keelson-source.json
// names). The files come from a file tree: a folder on disk, or a commit in
// git's object store (docs/spec/lockfile-and-updates.md#fetch-mechanics).
// Files are read as bytes; symbolic links are recorded, never followed.

import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  type Dirent,
} from "node:fs";
import { join, sep } from "node:path";
import { checkText, type LocatedIssue } from "../formats/document.ts";
import { FORMATS } from "../formats/index.ts";
import { parseJson } from "../formats/json.ts";

/** One entry of a folder in a {@link FileTree}. */
export interface TreeEntry {
  readonly name: string;
  /** `other` is a symbolic link or anything else that is not a file or folder. */
  readonly kind: "folder" | "file" | "other";
}

/**
 * The files the loader reads, by relative path with `/` ("" is the root).
 * On disk, `exists` and `read` follow symbolic links in the path, as the
 * file system does; `entries` reports a link itself as `other`.
 */
export interface FileTree {
  /** True when anything is at `path`. */
  exists(path: string): boolean;
  /** The entries of the folder at `path`, sorted by name. */
  entries(path: string): readonly TreeEntry[];
  /** The bytes of the file at `path`. */
  read(path: string): Buffer;
}

function kindOf(entry: Dirent): TreeEntry["kind"] {
  if (entry.isDirectory()) return "folder";
  return entry.isFile() ? "file" : "other";
}

function byName(a: TreeEntry, b: TreeEntry): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

/** The folder `root` on disk as a file tree. */
export function diskTree(root: string): FileTree {
  return {
    exists: (path) => existsSync(join(root, path)),
    entries: (path) =>
      readdirSync(join(root, path), { withFileTypes: true })
        .map((entry) => ({ name: entry.name, kind: kindOf(entry) }))
        .sort(byName),
    read: (path) => readFileSync(join(root, path)),
  };
}

export interface PackFile {
  /** Path inside the pack, with `/`. */
  readonly path: string;
  readonly bytes: Buffer;
}

export interface LoadedDocument {
  /** Path relative to the validated folder, with `/`. */
  readonly file: string;
  readonly text: string;
  readonly value: unknown;
  readonly issues: readonly LocatedIssue[];
  readonly valid: boolean;
  /** Line of the value at a JSON pointer (1 when unknown). */
  lineOf(pointer: string): number;
}

export interface LoadedPack {
  /** Folder name inside packs/, or the given folder's name. */
  readonly folder: string;
  /** The pack folder relative to the validated folder, with `/` ("" for a single pack). */
  readonly rel: string;
  readonly manifest: LoadedDocument;
  /** Regular files, by path inside the pack (pack.json included). */
  readonly files: ReadonlyMap<string, PackFile>;
  /** Paths inside the pack of symbolic links and other non-regular entries. */
  readonly symlinks: readonly string[];
  /** Folders inside the pack, with `/`. */
  readonly folders: ReadonlySet<string>;
}

export interface LoadedBundle {
  readonly folder: string;
  readonly document: LoadedDocument;
}

export interface Target {
  readonly kind: "pack" | "source";
  /**
   * The folder that holds packs/ and bundles/, relative to the given folder
   * with `/`: the `root` that `keelson-source.json` names, or else "" for
   * the given folder itself. "" for a pack.
   */
  readonly contentPath: string;
  readonly packs: readonly LoadedPack[];
  readonly bundles: readonly LoadedBundle[];
  readonly sourceFile?: LoadedDocument;
  /** The source's catalog index, `catalog.json` beside packs/ (ADR 0100). */
  readonly catalog?: LoadedDocument;
  /** Folders in packs/ or bundles/ without their pack.json or bundle.json. */
  readonly strayFolders: readonly string[];
}

export class TargetError extends Error {
  override readonly name = "TargetError";
}

/** `base` and `name` joined with `/`, either of which may be "". */
function joinRel(base: string, name: string): string {
  if (base === "") return name;
  return name === "" ? base : `${base}/${name}`;
}

function readDocument(
  tree: FileTree,
  path: string,
  format: keyof typeof FORMATS,
  cliVersion: string,
): LoadedDocument {
  const text = tree.read(path).toString("utf8");
  const result = checkText(FORMATS[format].kind, text, cliVersion);
  let lines: ReadonlyMap<string, number> = new Map();
  try {
    lines = parseJson(text).valueLines;
  } catch {
    // Not JSON: checkText already reported it.
  }
  return {
    file: path,
    text,
    ...result,
    lineOf: (pointer) => lines.get(pointer) ?? 1,
  };
}

function walkPack(
  tree: FileTree,
  dir: string,
): Pick<LoadedPack, "files" | "symlinks" | "folders"> {
  const files = new Map<string, PackFile>();
  const symlinks: string[] = [];
  const folders = new Set<string>();
  const walk = (rel: string): void => {
    for (const entry of tree.entries(joinRel(dir, rel))) {
      const entryRel = joinRel(rel, entry.name);
      if (entry.kind === "folder") {
        folders.add(entryRel);
        walk(entryRel);
      } else if (entry.kind === "file") {
        files.set(entryRel, {
          path: entryRel,
          bytes: tree.read(joinRel(dir, entryRel)),
        });
      } else {
        symlinks.push(entryRel);
      }
    }
  };
  walk("");
  return { files, symlinks, folders };
}

function loadPack(
  tree: FileTree,
  dir: string,
  folder: string,
  cliVersion: string,
): LoadedPack {
  return {
    folder,
    rel: dir,
    manifest: readDocument(
      tree,
      joinRel(dir, "pack.json"),
      "manifest",
      cliVersion,
    ),
    ...walkPack(tree, dir),
  };
}

function subfolders(tree: FileTree, dir: string): string[] {
  if (!tree.exists(dir)) return [];
  return tree
    .entries(dir)
    .filter((entry) => entry.kind === "folder")
    .map((entry) => entry.name);
}

/**
 * Loads a pack folder or a source folder on disk, checking its documents
 * for a CLI at `cliVersion` (ADR 0103). Throws a TargetError when `path`
 * is not a folder, or is neither a pack nor a source.
 */
export function loadTarget(path: string, cliVersion: string): Target {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new TargetError(`${path} is not a folder.`);
  }
  return loadTree(
    diskTree(path),
    path.split(sep).join("/").split("/").filter(Boolean).at(-1) ?? ".",
    path,
    cliVersion,
  );
}

/**
 * Loads the pack or source at the root of `tree`. `folder` is the root's
 * folder name, used as a single pack's folder; `shown` names the root in
 * the error thrown when it is neither a pack nor a source. Documents are
 * checked for a CLI at `cliVersion` (ADR 0103). A source's `catalog.json`
 * is read when it is beside packs/ (ADR 0100).
 */
export function loadTree(
  tree: FileTree,
  folder: string,
  shown: string,
  cliVersion: string,
): Target {
  const top = tree.entries("").find((entry) => entry.name === "pack.json");
  if (top !== undefined && top.kind !== "other") {
    return {
      kind: "pack",
      contentPath: "",
      packs: [loadPack(tree, "", folder, cliVersion)],
      bundles: [],
      strayFolders: [],
    };
  }

  let contentPath = "";
  let sourceFile: LoadedDocument | undefined;
  if (tree.exists("keelson-source.json")) {
    sourceFile = readDocument(
      tree,
      "keelson-source.json",
      "source",
      cliVersion,
    );
    const root = (sourceFile.value as { root?: unknown } | undefined)?.root;
    if (sourceFile.valid && typeof root === "string") contentPath = root;
  }
  const packsDir = joinRel(contentPath, "packs");
  const bundlesDir = joinRel(contentPath, "bundles");
  if (
    !tree.exists(packsDir) &&
    !tree.exists(bundlesDir) &&
    sourceFile === undefined
  ) {
    throw new TargetError(
      `${shown} is neither a pack (no pack.json) nor a source (no packs/, bundles/ or keelson-source.json).`,
    );
  }

  const strayFolders: string[] = [];
  const packs: LoadedPack[] = [];
  for (const folder of subfolders(tree, packsDir)) {
    const dir = joinRel(packsDir, folder);
    if (tree.exists(joinRel(dir, "pack.json")))
      packs.push(loadPack(tree, dir, folder, cliVersion));
    else strayFolders.push(dir);
  }
  const bundles: LoadedBundle[] = [];
  for (const folder of subfolders(tree, bundlesDir)) {
    const file = joinRel(joinRel(bundlesDir, folder), "bundle.json");
    if (tree.exists(file)) {
      bundles.push({
        folder,
        document: readDocument(tree, file, "bundle", cliVersion),
      });
    } else {
      strayFolders.push(joinRel(bundlesDir, folder));
    }
  }
  const catalogFile = joinRel(contentPath, "catalog.json");
  const catalog = tree.exists(catalogFile)
    ? readDocument(tree, catalogFile, "catalog", cliVersion)
    : undefined;
  return {
    kind: "source",
    contentPath,
    packs,
    bundles,
    strayFolders,
    ...(sourceFile === undefined ? {} : { sourceFile }),
    ...(catalog === undefined ? {} : { catalog }),
  };
}

export function packFilePath(pack: LoadedPack, path: string): string {
  return joinRel(pack.rel, path);
}
