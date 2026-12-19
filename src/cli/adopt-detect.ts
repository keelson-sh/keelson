// What `keelson adopt` reads without judgment (docs/spec/cli.md#adopt, ADR
// 0068): the package managers from lockfiles, the manifests and the
// package.json scripts of the root and of each workspace the repository's
// workspace manifests declare, the tracker host from the git remote, and
// which agents the repository is already set up for, from the paths only
// that agent's row of the agent table names. Nothing here asks or writes.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import type { AgentRow, AgentTable } from "../formats/agent-table.ts";
import { ENTRY_PATH } from "../formats/entry-block.ts";
import { lookupToml, readToml, TomlError } from "../formats/toml.ts";
import { matchesGlob } from "../runner/glob.ts";

/** A package manager adopt knows from its lockfile (D4). */
export type Manager = "npm" | "pnpm" | "yarn" | "bun" | "uv" | "cargo";

/** The managers whose manifest is package.json. */
export const JS_MANAGERS: ReadonlySet<Manager> = new Set([
  "npm",
  "pnpm",
  "yarn",
  "bun",
]);

/** Each lockfile and the manager it names, in this order. */
const LOCKFILES: readonly (readonly [string, Manager])[] = [
  ["package-lock.json", "npm"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["uv.lock", "uv"],
  ["Cargo.lock", "cargo"],
];

/** The manifests adopt lists in `stack.manifests`, in this order. */
const MANIFESTS = ["package.json", "pyproject.toml", "Cargo.toml"] as const;

/** One folder whose facts adopt proposes: the root, or a workspace. */
export interface Scope {
  /** The folder from the repository root, with `/`; "" for the root. */
  readonly path: string;
  /**
   * The managers that could be this folder's: from its own lockfiles, or,
   * for a workspace without one, from the manifests that declare it. A
   * workspace that package.json declares takes the root's JS manager,
   * which is only known once the root's is settled, so it is marked in
   * {@link Scope.rootJs} instead.
   */
  readonly managers: readonly Manager[];
  /** True for a workspace declared by package.json `workspaces`. */
  readonly rootJs: boolean;
  /** The folder's manifests, from the repository root. */
  readonly manifests: readonly string[];
  /** The script names of the folder's package.json; empty without one. */
  readonly scripts: readonly string[];
}

/** What the git remote says about the tracker. */
export type TrackerFound =
  | { readonly state: "none" }
  | { readonly state: "known"; readonly type: string; readonly cli: string }
  | { readonly state: "unknown"; readonly host: string };

/** An agent the repository is already set up for, and the paths that show it. */
export interface FoundAgent {
  readonly id: string;
  readonly from: readonly string[];
}

/** Everything adopt detects in a repository. */
export interface Detection {
  readonly root: Scope;
  /** The declared workspaces, sorted by path. */
  readonly workspaces: readonly Scope[];
  readonly tracker: TrackerFound;
  readonly agents: readonly FoundAgent[];
  /** The skill folders under `.agents/skills/`, by name. */
  readonly skills: readonly string[];
  /** The rules in `.agents/rules/`, by path. */
  readonly rules: readonly string[];
  /** True when the repository has a `skills-lock.json` at its root. */
  readonly skillsLock: boolean;
  /** One sentence for each workspace manifest adopt could not read. */
  readonly notes: readonly string[];
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

const joinPath = (folder: string, name: string): string =>
  folder === "" ? name : `${folder}/${name}`;

function readText(root: string, path: string): string | undefined {
  try {
    return readFileSync(join(root, path), "utf8");
  } catch {
    return undefined;
  }
}

/** The names in the folder `path` under `root`, or none when it is not a folder. */
function namesIn(root: string, path: string): string[] {
  try {
    return readdirSync(join(root, path));
  } catch {
    return [];
  }
}

function isFolder(root: string, path: string): boolean {
  try {
    return statSync(join(root, path)).isDirectory();
  } catch {
    return false;
  }
}

/** Folders a `*` or `**` never enters while looking for workspaces. */
const SKIPPED = new Set(["node_modules", ".git"]);

/**
 * The paths under `root` that match `pattern`, compared name by name with
 * the exact case of each name on disk: a segment of `*`, `?` or `{a,b}`
 * matches the names in its folder, `**` any number of folders, and any
 * other segment one name exactly. Sorted by bytes.
 */
export function expandPattern(root: string, pattern: string): string[] {
  const segments = pattern
    .split("/")
    .filter((part) => part !== "." && part !== "");
  let found = new Set<string>([""]);
  for (const segment of segments) {
    const next = new Set<string>();
    for (const folder of found) {
      if (segment === "**") {
        for (const path of foldersBelow(root, folder)) next.add(path);
        continue;
      }
      for (const name of namesIn(root, folder)) {
        const wild = /[*?{]/.test(segment);
        if (
          wild
            ? SKIPPED.has(name) || !matchesGlob(name, segment)
            : name !== segment
        )
          continue;
        next.add(joinPath(folder, name));
      }
    }
    found = next;
  }
  return [...found].filter((path) => path !== "").sort(byBytes);
}

/** `folder` and every folder below it, outside {@link SKIPPED}. */
function foldersBelow(root: string, folder: string): string[] {
  const out = [folder];
  for (const name of namesIn(root, folder)) {
    const path = joinPath(folder, name);
    if (!SKIPPED.has(name) && isFolder(root, path))
      out.push(...foldersBelow(root, path));
  }
  return out;
}

/** The managers whose lockfiles sit in `folder`, once each, in LOCKFILES order. */
function lockfileManagers(root: string, folder: string): Manager[] {
  const names = new Set(namesIn(root, folder));
  const managers: Manager[] = [];
  for (const [file, manager] of LOCKFILES) {
    if (names.has(file) && !managers.includes(manager)) managers.push(manager);
  }
  return managers;
}

function objectOf(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringsOf(value: unknown): string[] | undefined {
  return Array.isArray(value) &&
    value.every((item): item is string => typeof item === "string")
    ? value
    : undefined;
}

/** The parsed package.json in `folder`, or undefined when missing or not JSON. */
function packageJson(
  root: string,
  folder: string,
): Record<string, unknown> | undefined {
  const text = readText(root, joinPath(folder, "package.json"));
  if (text === undefined) return undefined;
  try {
    return objectOf(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/** The scope of `folder`, with the managers given or its lockfiles' own. */
function scopeOf(
  root: string,
  folder: string,
  declared: readonly Manager[] = [],
  rootJs = false,
): Scope {
  const own = lockfileManagers(root, folder);
  const names = new Set(namesIn(root, folder));
  return {
    path: folder,
    managers: own.length > 0 ? own : declared,
    rootJs: own.length === 0 && rootJs,
    manifests: MANIFESTS.filter((name) => names.has(name)).map((name) =>
      joinPath(folder, name),
    ),
    scripts: Object.keys(objectOf(packageJson(root, folder)?.scripts) ?? {}),
  };
}

/** A workspace list: its patterns, the ones left out, the manifest each member holds. */
interface Declared {
  readonly patterns: readonly string[];
  readonly excluded: readonly string[];
  readonly manifest: string;
  /** The manager it gives its members; undefined for the root's JS manager. */
  readonly manager: Manager | undefined;
}

/** The patterns of pnpm-workspace.yaml's top-level `packages`, or why not. */
function pnpmPackages(text: string): string[] | undefined {
  try {
    return stringsOf(objectOf(parseYaml(text))?.packages);
  } catch {
    return undefined;
  }
}

/** The string list at `path` in the TOML `text`, or undefined when absent. */
function tomlList(text: string, path: readonly string[]): string[] | undefined {
  return stringsOf(lookupToml(readToml(text), path).value);
}

/**
 * The workspace lists of the root's manifests (D4), with one note for each
 * manifest that holds a list adopt cannot read.
 */
function declaredWorkspaces(root: string): {
  lists: Declared[];
  notes: string[];
} {
  const lists: Declared[] = [];
  const notes: string[] = [];
  const notRead = (file: string, what: string): void => {
    notes.push(`${file}: not read, so its ${what} are not proposed.`);
  };
  const pkg = packageJson(root, "");
  if (pkg?.workspaces !== undefined) {
    const patterns =
      stringsOf(pkg.workspaces) ??
      stringsOf(objectOf(pkg.workspaces)?.packages);
    if (patterns === undefined) notRead("package.json", "workspaces");
    else
      lists.push({
        patterns,
        excluded: [],
        manifest: "package.json",
        manager: undefined,
      });
  }
  const pnpm = readText(root, "pnpm-workspace.yaml");
  if (pnpm !== undefined) {
    const patterns = pnpmPackages(pnpm);
    if (patterns === undefined) notRead("pnpm-workspace.yaml", "packages");
    else
      lists.push({
        patterns,
        excluded: [],
        manifest: "package.json",
        manager: "pnpm",
      });
  }
  for (const [file, table, manifest, manager] of [
    ["pyproject.toml", ["tool", "uv", "workspace"], "pyproject.toml", "uv"],
    ["Cargo.toml", ["workspace"], "Cargo.toml", "cargo"],
  ] as const) {
    const text = readText(root, file);
    if (text === undefined) continue;
    try {
      const items = readToml(text);
      if (lookupToml(items, table).value === undefined) continue;
      lists.push({
        patterns: tomlList(text, [...table, "members"]) ?? [],
        excluded: tomlList(text, [...table, "exclude"]) ?? [],
        manifest,
        manager,
      });
    } catch (error) {
      if (!(error instanceof TomlError)) throw error;
      notRead(file, "workspace members");
    }
  }
  return { lists, notes };
}

/** A workspace pattern as a path pattern: no `./`, no trailing `/`. */
function cleanPattern(pattern: string): string {
  return pattern.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
}

/**
 * The workspaces the root's manifests declare: each pattern expanded on
 * disk, a `!pattern` or an `exclude` entry leaving paths out, and a match
 * counted only when it holds that list's manifest. A folder two lists
 * declare gets the managers of both.
 */
function workspaces(root: string): { scopes: Scope[]; notes: string[] } {
  const { lists, notes } = declaredWorkspaces(root);
  const found = new Map<string, { managers: Manager[]; rootJs: boolean }>();
  for (const list of lists) {
    const negated = list.patterns
      .filter((pattern) => pattern.startsWith("!"))
      .map((pattern) => cleanPattern(pattern.slice(1)));
    const excluded = [...negated, ...list.excluded.map(cleanPattern)];
    for (const pattern of list.patterns) {
      if (pattern.startsWith("!")) continue;
      for (const path of expandPattern(root, cleanPattern(pattern))) {
        if (excluded.some((out) => matchesGlob(path, out))) continue;
        if (!existsSync(join(root, path, list.manifest))) continue;
        const entry = found.get(path) ?? { managers: [], rootJs: false };
        if (list.manager === undefined) entry.rootJs = true;
        else if (!entry.managers.includes(list.manager))
          entry.managers.push(list.manager);
        found.set(path, entry);
      }
    }
  }
  const scopes = [...found.keys()].sort(byBytes).map((path) => {
    const entry = found.get(path) as { managers: Manager[]; rootJs: boolean };
    return scopeOf(root, path, entry.managers, entry.rootJs);
  });
  return { scopes, notes };
}

/**
 * The git config file of the repository at `root`: `.git/config`, or the
 * config of the common folder a `.git` file points to, as a worktree's
 * does. Undefined when there is none.
 */
function gitConfig(root: string): string | undefined {
  const dotGit = join(root, ".git");
  let dir = dotGit;
  const pointer = readText(root, ".git");
  if (pointer !== undefined) {
    const match = /^gitdir:\s*(.+?)\s*$/m.exec(pointer);
    if (match === null) return undefined;
    dir = resolve(root, match[1] as string);
    const common = readText(dir, "commondir");
    if (common !== undefined) dir = resolve(dir, common.trim());
  }
  return readText(dir, "config");
}

/** Each remote's name and URL in the git config `text`, in file order. */
function remotes(text: string): { name: string; url: string }[] {
  const found: { name: string; url: string }[] = [];
  let remote: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const section = /^\s*\[\s*remote\s+"([^"]+)"\s*\]/.exec(line);
    if (section !== null) {
      remote = section[1];
      continue;
    }
    if (/^\s*\[/.test(line)) {
      remote = undefined;
      continue;
    }
    const url = /^\s*url\s*=\s*(.+?)\s*$/.exec(line);
    if (remote !== undefined && url !== null)
      found.push({ name: remote, url: url[1] as string });
  }
  return found;
}

/** The host of a git URL: `https://host/...`, `ssh://user@host/...` or `user@host:path`. */
export function hostOf(url: string): string | undefined {
  const scheme = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?([^/:]+)/i.exec(url);
  if (scheme !== null) return (scheme[1] as string).toLowerCase();
  const scp = /^(?:[^@/]+@)?([^/:]+):/.exec(url);
  return scp === null ? undefined : (scp[1] as string).toLowerCase();
}

/** The tracker each known host gives (D4, ADR 0068). */
const KNOWN_HOSTS: Readonly<Record<string, { type: string; cli: string }>> = {
  "github.com": { type: "github", cli: "gh" },
  "gitlab.com": { type: "gitlab", cli: "glab" },
};

/**
 * The tracker from the git remote `origin`, or else from the only remote:
 * known for github.com and gitlab.com, unknown with its host for any
 * other, none without such a remote.
 */
function tracker(root: string): TrackerFound {
  const text = gitConfig(root);
  if (text === undefined) return { state: "none" };
  const all = remotes(text);
  const remote =
    all.find((entry) => entry.name === "origin") ??
    (new Set(all.map((entry) => entry.name)).size === 1 ? all[0] : undefined);
  const host = remote === undefined ? undefined : hostOf(remote.url);
  if (host === undefined) return { state: "none" };
  const known = KNOWN_HOSTS[host];
  return known === undefined
    ? { state: "unknown", host }
    : { state: "known", ...known };
}

/** Every path a row names: its entry files, skills folders, rules, MCP and hook paths. */
function namedPaths(row: AgentRow): string[] {
  return [
    ...(row.entry?.reads ?? []),
    ...row.skills.reads,
    row.rules?.path,
    row.mcp?.path,
    row.mcp?.alternative,
    row.hooks?.path,
  ].filter((path): path is string => path !== undefined);
}

/**
 * The agents the repository is already set up for (ADR 0068): an agent is
 * found when a path that only its row names exists, or the first entry
 * file of its row when that is not `AGENTS.md`, which every agent reads.
 * Names are compared with their exact case on disk. Each agent lists the
 * paths that showed it, in the row's order.
 */
export function detectAgents(root: string, table: AgentTable): FoundAgent[] {
  const rows = new Map<string, number>();
  for (const row of table.agents) {
    for (const path of new Set(namedPaths(row)))
      rows.set(path, (rows.get(path) ?? 0) + 1);
  }
  const found: FoundAgent[] = [];
  for (const row of table.agents) {
    const signals = [...new Set(namedPaths(row))].filter(
      (path) =>
        path !== ENTRY_PATH &&
        (rows.get(path) === 1 || path === row.entry?.reads[0]),
    );
    const from = signals.filter((path) => expandPattern(root, path).length > 0);
    if (from.length > 0) found.push({ id: row.id, from });
  }
  return found;
}

/** The names of the folders in `folder` under `root`, sorted. */
function foldersIn(root: string, folder: string): string[] {
  return namesIn(root, folder)
    .filter((name) => isFolder(root, joinPath(folder, name)))
    .sort(byBytes);
}

/** Everything adopt reads from the repository at `root` (D4). */
export function detect(root: string, table: AgentTable): Detection {
  const { scopes, notes } = workspaces(root);
  return {
    root: scopeOf(root, ""),
    workspaces: scopes,
    tracker: tracker(root),
    agents: detectAgents(root, table),
    skills: foldersIn(root, ".agents/skills"),
    rules: namesIn(root, ".agents/rules")
      .filter((name) => name.endsWith(".md"))
      .sort(byBytes)
      .map((name) => `.agents/rules/${name}`),
    skillsLock: existsSync(join(root, "skills-lock.json")),
    notes,
  };
}
