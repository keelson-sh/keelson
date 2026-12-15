// Reads what `keelson validate <path>` is pointed at: one pack, or a whole
// source (packs/ and bundles/, possibly under the folder keelson-source.json
// names). Files are read as bytes; symbolic links are recorded, never followed.

import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { checkText, type LocatedIssue } from "../formats/document.ts";
import { FORMATS } from "../formats/index.ts";
import { parseJson } from "../formats/json.ts";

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
   * The folder that holds packs/ and bundles/: the folder `keelson-source.json`
   * names as `root`, or else the given folder. For a pack, the pack folder.
   */
  readonly contentRoot: string;
  readonly packs: readonly LoadedPack[];
  readonly bundles: readonly LoadedBundle[];
  readonly sourceFile?: LoadedDocument;
  /** Folders in packs/ or bundles/ without their pack.json or bundle.json. */
  readonly strayFolders: readonly string[];
}

export class TargetError extends Error {
  override readonly name = "TargetError";
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function joinRel(base: string, name: string): string {
  return base === "" ? name : `${base}/${name}`;
}

function readDocument(
  root: string,
  path: string,
  format: keyof typeof FORMATS,
): LoadedDocument {
  const text = readFileSync(path, "utf8");
  const result = checkText(FORMATS[format].kind, text);
  let lines: ReadonlyMap<string, number> = new Map();
  try {
    lines = parseJson(text).valueLines;
  } catch {
    // Not JSON: checkText already reported it.
  }
  return {
    file: toPosix(relative(root, path)),
    text,
    ...result,
    lineOf: (pointer) => lines.get(pointer) ?? 1,
  };
}

function walkPack(
  dir: string,
): Pick<LoadedPack, "files" | "symlinks" | "folders"> {
  const files = new Map<string, PackFile>();
  const symlinks: string[] = [];
  const folders = new Set<string>();
  const walk = (abs: string, rel: string): void => {
    const entries = readdirSync(abs, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const entryRel = joinRel(rel, entry.name);
      const entryAbs = join(abs, entry.name);
      if (entry.isDirectory()) {
        folders.add(entryRel);
        walk(entryAbs, entryRel);
      } else if (entry.isFile()) {
        files.set(entryRel, { path: entryRel, bytes: readFileSync(entryAbs) });
      } else {
        symlinks.push(entryRel);
      }
    }
  };
  walk(dir, "");
  return { files, symlinks, folders };
}

function loadPack(root: string, dir: string, folder: string): LoadedPack {
  return {
    folder,
    rel: toPosix(relative(root, dir)),
    manifest: readDocument(root, join(dir, "pack.json"), "manifest"),
    ...walkPack(dir),
  };
}

function subfolders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Loads a pack folder or a source folder. */
export function loadTarget(path: string): Target {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new TargetError(`${path} is not a folder.`);
  }
  if (
    existsSync(join(path, "pack.json")) &&
    !lstatSync(join(path, "pack.json")).isSymbolicLink()
  ) {
    const pack = loadPack(
      path,
      path,
      toPosix(path).split("/").filter(Boolean).at(-1) ?? ".",
    );
    return {
      kind: "pack",
      contentRoot: path,
      packs: [pack],
      bundles: [],
      strayFolders: [],
    };
  }

  let contentRoot = path;
  let sourceFile: LoadedDocument | undefined;
  const sourcePath = join(path, "keelson-source.json");
  if (existsSync(sourcePath)) {
    sourceFile = readDocument(path, sourcePath, "source");
    const root = (sourceFile.value as { root?: unknown } | undefined)?.root;
    if (sourceFile.valid && typeof root === "string")
      contentRoot = join(path, root);
  }
  const packsDir = join(contentRoot, "packs");
  const bundlesDir = join(contentRoot, "bundles");
  if (
    !existsSync(packsDir) &&
    !existsSync(bundlesDir) &&
    sourceFile === undefined
  ) {
    throw new TargetError(
      `${path} is neither a pack (no pack.json) nor a source (no packs/, bundles/ or keelson-source.json).`,
    );
  }

  const strayFolders: string[] = [];
  const packs: LoadedPack[] = [];
  for (const folder of subfolders(packsDir)) {
    const dir = join(packsDir, folder);
    if (existsSync(join(dir, "pack.json")))
      packs.push(loadPack(path, dir, folder));
    else strayFolders.push(toPosix(relative(path, dir)));
  }
  const bundles: LoadedBundle[] = [];
  for (const folder of subfolders(bundlesDir)) {
    const file = join(bundlesDir, folder, "bundle.json");
    if (existsSync(file)) {
      bundles.push({ folder, document: readDocument(path, file, "bundle") });
    } else {
      strayFolders.push(toPosix(relative(path, join(bundlesDir, folder))));
    }
  }
  return {
    kind: "source",
    contentRoot,
    packs,
    bundles,
    strayFolders,
    ...(sourceFile === undefined ? {} : { sourceFile }),
  };
}

export function packFilePath(pack: LoadedPack, path: string): string {
  return joinRel(pack.rel, path);
}
