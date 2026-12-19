// What `keelson adopt` does with the files already in places keelson
// writes (ADR 0068): it finds the symbolic links there (D6) and plans their
// replacement by real files, and it settles the project's own skills that
// sit in a second skills folder, moving each to `.agents/skills/` so sync's
// copy puts the same bytes back.

import {
  type Dirent,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { AgentTable } from "../formats/agent-table.ts";
import { ENTRY_PATH, IMPORT_POINTER } from "../formats/entry-block.ts";
import { GITATTRIBUTES_PATH } from "../formats/gitattributes.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import { repositoryPath } from "../runner/glob.ts";
import { CommandError } from "./command.ts";

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** True when `path` is `folder` or inside it. */
export function isUnder(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

/** A symbolic link in a place keelson writes. */
export interface Link {
  readonly path: string;
  /** The real path of its target from the repository root; "" for the root. */
  readonly target: string | undefined;
  /** Why it cannot be replaced: its target is missing or outside the repository. */
  readonly problem?: "broken" | "outside";
}

/** The places keelson writes for `ids`: paths checked with their parents, and folders walked. */
export interface Places {
  readonly paths: readonly string[];
  readonly trees: readonly string[];
}

/**
 * The places keelson writes for the agents `ids` (ADR 0068): `AGENTS.md`,
 * `.gitattributes` and the whole `.agents/` tree; each agent's pointer
 * file, native rules folder, MCP files and hook file or folder; and each
 * second skills folder `second`, walked whole.
 */
export function placesFor(
  ids: readonly string[],
  table: AgentTable,
  second: readonly string[],
): Places {
  const paths = new Set<string>([ENTRY_PATH, GITATTRIBUTES_PATH]);
  for (const row of table.agents) {
    if (!ids.includes(row.id)) continue;
    if (row.entry.pointer !== undefined)
      paths.add(row.entry.reads[0] as string);
    if (row.rules !== undefined) paths.add(row.rules.path);
    if (row.mcp !== undefined) {
      paths.add(row.mcp.path);
      if (row.mcp.alternative !== undefined) paths.add(row.mcp.alternative);
    }
    if (row.hooks !== undefined)
      paths.add(
        row.hooks.path.includes("*") ? dirname(row.hooks.path) : row.hooks.path,
      );
  }
  return {
    paths: [...paths].sort(byBytes),
    trees: [".agents", ...second].sort(byBytes),
  };
}

function isLink(root: string, path: string): boolean {
  try {
    return lstatSync(join(root, path)).isSymbolicLink();
  } catch {
    return false;
  }
}

/** The first of `path` and its parents, top-down, that is a link. */
function linkAbove(root: string, path: string): string | undefined {
  const parts = path.split("/");
  for (let end = 1; end <= parts.length; end++) {
    const prefix = parts.slice(0, end).join("/");
    if (isLink(root, prefix)) return prefix;
  }
  return undefined;
}

/** Every link inside the folder `folder`, not following links. */
function linksBelow(root: string, folder: string): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(join(root, folder), { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    const path = `${folder}/${entry.name}`;
    if (entry.isSymbolicLink()) out.push(path);
    else if (entry.isDirectory()) out.push(...linksBelow(root, path));
  }
  return out;
}

/** The link at `path` with its target, or the reason it cannot be replaced. */
function linkAt(root: string, realRoot: string, path: string): Link {
  let real: string;
  try {
    real = realpathSync(join(root, path));
  } catch {
    return { path, target: undefined, problem: "broken" };
  }
  const target = real === realRoot ? "" : repositoryPath(realRoot, real);
  return target === undefined
    ? { path, target: undefined, problem: "outside" }
    : { path, target };
}

/**
 * Every symbolic link in `places` under `root`: each path, or one of its
 * parents, that is a link, and each link inside a walked folder. Sorted
 * by path; a link inside another link is not listed.
 */
export function findLinks(root: string, places: Places): Link[] {
  const found = new Set<string>();
  for (const path of [...places.paths, ...places.trees]) {
    const above = linkAbove(root, path);
    if (above !== undefined) found.add(above);
  }
  for (const tree of places.trees) {
    if (linkAbove(root, tree) !== undefined) continue;
    for (const path of linksBelow(root, tree)) found.add(path);
  }
  const realRoot = realpathSync(root);
  const paths = [...found].sort(byBytes);
  return paths
    .filter(
      (path) => !paths.some((other) => other !== path && isUnder(path, other)),
    )
    .map((path) => linkAt(root, realRoot, path));
}

/** Throws a CommandError naming each link adopt cannot replace. */
export function refuseBadLinks(links: readonly Link[]): void {
  const bad = links.filter((link) => link.problem !== undefined);
  if (bad.length === 0) return;
  throw new CommandError(
    "Symbolic links in places keelson writes point at nothing or outside the repository, so keelson cannot replace them with real copies.",
    "Replace each link with the files it should hold, or remove it, then run keelson adopt again.",
    bad.map(
      (link) =>
        `${link.problem === "broken" ? "broken link" : "points outside the repository"}: ${link.path}`,
    ),
  );
}

/**
 * Every file under `path`, following links, relative to `path` with `/`,
 * with its bytes; one entry with the name "" when `path` is a file. Empty
 * when it is missing.
 */
export function readTree(root: string, path: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const absolute = join(root, path);
  let folder: boolean;
  try {
    folder = statSync(absolute).isDirectory();
  } catch {
    return out;
  }
  if (!folder) {
    out.set("", readFileSync(absolute));
    return out;
  }
  for (const name of readdirSync(absolute).sort(byBytes)) {
    for (const [inner, bytes] of readTree(root, `${path}/${name}`))
      out.set(inner === "" ? name : `${name}/${inner}`, bytes);
  }
  return out;
}

/** The files that take the place of the replaced links, by path. */
export function linkReplacements(
  root: string,
  links: readonly Link[],
  pointerFiles: readonly string[],
  second: readonly string[],
): Map<string, Uint8Array | string> {
  const files = new Map<string, Uint8Array | string>();
  for (const link of links) {
    if (second.some((folder) => isUnder(link.path, folder))) continue;
    if (pointerFiles.includes(link.path) && link.target === ENTRY_PATH) {
      files.set(link.path, `${IMPORT_POINTER}\n`);
      continue;
    }
    for (const [inner, bytes] of readTree(root, link.path))
      files.set(inner === "" ? link.path : `${link.path}/${inner}`, bytes);
  }
  return files;
}

/** The result of settling the second skills folders. */
export interface SettledSkills {
  /** The skill folders moved to `.agents/skills/`. */
  readonly moved: readonly { readonly from: string; readonly to: string }[];
  /** The files created under `.agents/skills/` by the moves. */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** Every file in the second folders that is now keelson's copy. */
  readonly copies: readonly string[];
}

function sameTree(
  a: ReadonlyMap<string, Buffer>,
  b: ReadonlyMap<string, Buffer>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [path, bytes] of a) {
    const other = b.get(path);
    if (other === undefined || !other.equals(bytes)) return false;
  }
  return true;
}

/**
 * Settles each skill folder in the second skills folders `second` (ADR
 * 0068): one that `.agents/skills/` lacks is moved there, one that
 * `.agents/skills/` holds byte for byte is taken as keelson's copy, and
 * one that differs stops adopt, naming both. Links are read through.
 */
export function settleSecondFolders(
  root: string,
  second: readonly string[],
): SettledSkills {
  const moved: { from: string; to: string }[] = [];
  const files = new Map<string, Uint8Array>();
  const copies: string[] = [];
  const canonical = new Map<string, Map<string, Buffer>>();
  const differ: string[] = [];
  for (const folder of second) {
    let names: string[];
    try {
      names = readdirSync(join(root, folder)).sort(byBytes);
    } catch {
      continue;
    }
    for (const name of names) {
      const from = `${folder}/${name}`;
      try {
        if (!statSync(join(root, from)).isDirectory()) continue;
      } catch {
        continue;
      }
      const to = `${SKILLS_FOLDER}/${name}`;
      const tree = readTree(root, from);
      let original = canonical.get(to) ?? readTree(root, to);
      if (original.size === 0) {
        moved.push({ from, to });
        for (const [inner, bytes] of tree) files.set(`${to}/${inner}`, bytes);
        original = tree;
      }
      canonical.set(to, original);
      if (!sameTree(tree, original)) {
        differ.push(`differs from ${to}: ${from}`);
        continue;
      }
      for (const inner of tree.keys()) copies.push(`${from}/${inner}`);
    }
  }
  if (differ.length > 0)
    throw new CommandError(
      "Skills in a second skills folder differ from the skills of the same name in .agents/skills, and keelson does not choose between them.",
      "Make each pair the same, or rename or remove one of them, then run keelson adopt again.",
      differ,
    );
  return { moved, files, copies: copies.sort(byBytes) };
}
