// Planning the install of one resolved pack (ADR 0038): which files to
// write or delete, the pack's lockfile entry, the questions that need a yes,
// or the refusals that stop it. Nothing is written here; the add command
// shows the plan, asks, and writes the files, the lockfile and the rest.
//
// What each kind of source may supply, validation and script consent follow
// docs/spec/sources-and-trust.md; installing over an installed pack, as an
// update or a second add does, follows docs/spec/lockfile-and-updates.md
// ("Read-only enforcement", "Conflicts").

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  forkOf,
  type LockedFork,
  type LockedPack,
  type Lockfile,
} from "../formats/lockfile.ts";
import { LOCKFILE_PATH } from "../formats/keelson-files.ts";
import type { FactNeeds } from "../formats/manifest.ts";
import {
  PLAIN_PATH,
  PLAIN_PATH_HINT,
  type SourceKind,
} from "../formats/primitives.ts";
import { hashFile } from "../hash/content-hash.ts";
import type { Finding } from "../validator/finding.ts";
import { scriptLanguages } from "../validator/pack-checks.ts";
import {
  bareName,
  installedPath,
  RULES_FOLDER,
  SKILLS_FOLDER,
} from "../formats/install-paths.ts";
import {
  filesUnder,
  lockedFileDifferences,
  unlistedInSkillFolders,
} from "../runner/installed-files.ts";
import { isUnmodified } from "./fork-content.ts";
import { dependencyName } from "./install-members.ts";
import { emptiedFolders, keptFolderNotes } from "./pack-folders.ts";
import type { Plan } from "./plan.ts";
import type { ResolvedPack } from "./resolver.ts";
import type { FileChange } from "./writer.ts";

/** What the planner needs to know about the repository and the pack. */
export interface InstallInput {
  /** The repository root, absolute. Files under it are read, never written. */
  readonly root: string;
  /** The repository's lockfile, or undefined when it has none. */
  readonly lockfile: Lockfile | undefined;
  /** The pack's namespaced name, such as `dev/example-pack`. */
  readonly name: string;
  /** The kind of the pack's source, from `sourceKind`. */
  readonly sourceKind: SourceKind;
  /** The pack as the source's resolver read it. */
  readonly pack: ResolvedPack;
  /** The date a script consent given for this plan is recorded with, such as `2026-12-15`. */
  readonly date: string;
  /**
   * The packs this pack requires, as namespaced names resolved at install
   * (ADR 0045). The entry records them; none when absent or empty.
   */
  readonly requires?: readonly string[];
  /**
   * The other packs the same plan installs, with their planned entries. Their
   * names and paths count as taken, as an installed pack's do (ADR 0040).
   */
  readonly planned?: Readonly<Record<string, LockedPack>>;
  /**
   * Every pack the same plan installs, this one included, as read from its
   * source. A link into one of them is not reported as unchecked when the
   * pack has the linked file (ADR 0082).
   */
  readonly alongside?: readonly {
    readonly name: string;
    readonly pack: ResolvedPack;
  }[];
  /**
   * The `path` of each collision with project-owned content that the
   * person chose to replace (ADR 0067). Its files are deleted, or written
   * over by the pack's, and it no longer refuses the install.
   */
  readonly replace?: ReadonlySet<string>;
}

/**
 * Why an install is refused:
 * - `invalid-pack`: a pack from a non-official source has validator errors;
 * - `executable-content`: a pack from a non-official git source has hooks,
 *   MCP entries or checks (ADR 0017);
 * - `name-collision`: a skill or rule name of the pack is used by another
 *   installed pack or another pack the same plan installs (ADR 0040), or by
 *   project-owned content, a fork's included, that the person has not
 *   chosen to replace; or the pack was forked and the fork is not replaced
 *   (ADR 0067). Such a refusal carries its `collision`;
 * - `path-collision`: another path the pack installs to is used by another
 *   installed or planned pack, or exists without belonging to the pack
 *   (ADR 0040);
 * - `local-edit`: the pack is installed, and the install would change or
 *   delete one of its files that was edited, change one that was deleted,
 *   or write over a file added to one of its skill folders;
 * - `path-invalid`: a file would install at a path that is not plain
 *   (`PLAIN_PATH`, ADR 0042), so its `.gitattributes` line would not be
 *   exact. Checked for every source, official included, whose validator
 *   findings are report-only.
 */
export type RefusalCode =
  | "path-invalid"
  | "invalid-pack"
  | "executable-content"
  | "name-collision"
  | "path-collision"
  | "local-edit";

/** One reason the install cannot go ahead. Nothing is written. */
export interface Refusal {
  readonly code: RefusalCode;
  /** One sentence saying what is wrong. */
  readonly message: string;
  /** One sentence saying the way out. */
  readonly fix: string;
  /** One line per file, finding or entry the message is about. */
  readonly details: readonly string[];
  /**
   * For a `name-collision` with project-owned content or with the pack's
   * own fork: what the person may keep or replace (ADR 0067).
   */
  readonly collision?: OwnedCollision;
}

/**
 * Project-owned content a pack's install would take the place of
 * (ADR 0067): a skill folder or a rule file the project wrote, another
 * tool installed, or a fork of another pack holds; or the fork of this
 * very pack, which the install replaces as a whole. `adopt` also asks
 * about an MCP server the repository has under the name of a pack's
 * (ADR 0068); the planner never reports one.
 */
export interface OwnedCollision {
  readonly kind: "skill" | "rule" | "fork" | "mcp";
  /** The skill's, rule's or MCP server's name, or the fork's. */
  readonly name: string;
  /**
   * Where it is: the skill folder with a final `/`, the rule file, for a
   * fork its lockfile entry, as `.agents/keelson/lock.json#forks/<name>`,
   * or for an MCP server its first `adapters` key. It is the key of
   * {@link InstallInput.replace}.
   */
  readonly path: string;
  /** The files that replacing it deletes or writes over, sorted. */
  readonly files: readonly string[];
  /**
   * For a fork: whether its files still have the content hash it recorded,
   * and each file that differs from the files recorded when it was forked,
   * as `edited: <path>`, `missing: <path>` or `added: <path>`.
   */
  readonly fork?: {
    readonly unmodified: boolean;
    readonly changed: readonly string[];
  };
}

/** A script inside one of the pack's skill folders. */
export interface ScriptFile {
  /** The installed path. */
  readonly path: string;
  /** Its size in bytes. */
  readonly size: number;
  /** Its language, such as `python` or `node`. */
  readonly language: string;
  /** Its file hash, as consent records it. */
  readonly hash: string;
  /** True when consent recorded for the installed pack covers this exact file. */
  readonly agreed: boolean;
}

/** A hook, check or MCP entry: content that runs on its own. */
export interface ExecutableEntry {
  readonly kind: "hook" | "check" | "mcp";
  /** The hook or check id, or the MCP server's name. */
  readonly name: string;
  /** The installed path of a hook module or check script. */
  readonly path?: string;
}

/**
 * A question that needs a yes before the plan may be applied. Without the
 * yes, the pack is not installed. A non-interactive run never gives one.
 * - `executable-content`: a pack from a local folder has hooks, checks or
 *   MCP entries, each named;
 * - `script-consent`: a pack from a non-official source has scripts that
 *   recorded consent does not cover. Every script is listed, and those
 *   already agreed to are marked.
 */
export type InstallPrompt =
  | {
      readonly kind: "executable-content";
      readonly entries: readonly ExecutableEntry[];
    }
  | {
      readonly kind: "script-consent";
      readonly scripts: readonly ScriptFile[];
    };

/** The install of one pack, ready to show. */
export interface InstallPlan extends Plan {
  /** The pack's namespaced name. */
  readonly name: string;
  /**
   * The pack's lockfile entry once the plan is applied: version, commit, the
   * resolver's hash, each installed path with its file hash, and `consent`
   * when the pack has scripts from a non-official source, either as already
   * recorded or given on the plan's date, `requires` when the input names
   * any, `mcp`, the manifest's MCP entries as they are, when it has any
   * (ADR 0051), and `hooks` and `checks`, the manifest's hooks and checks as
   * they are, when it has any (ADR 0056), and `facts`, the manifest's
   * required and read facts, when it names any (ADR 0070). It has no `via`.
   */
  readonly entry: LockedPack;
  /** The pack's lockfile entry before this install, when it is installed. */
  readonly previous: LockedPack | undefined;
  /** The questions that need a yes, in the order to ask them. */
  readonly prompts: readonly InstallPrompt[];
  /** True when the pack is installed exactly as planned: no change, same entry. */
  readonly upToDate: boolean;
}

export type InstallResult =
  | { readonly kind: "refused"; readonly refusals: readonly Refusal[] }
  | { readonly kind: "plan"; readonly plan: InstallPlan };

interface Target {
  readonly bytes: Uint8Array;
  readonly hash: string;
}

/** Installed path to bytes and file hash, for every file of the pack. */
function targetsOf(input: InstallInput): Map<string, Target> {
  const pack = bareName(input.name);
  const targets = new Map<string, Target>();
  for (const [path, bytes] of input.pack.files) {
    const target = installedPath(pack, input.pack.manifest, path);
    targets.set(target, { bytes, hash: hashFile(target, bytes) });
  }
  return targets;
}

/** A validator finding as one line: file, line, severity, rule and message. */
export function findingLine(finding: Finding): string {
  return `${finding.file}:${finding.line} ${finding.severity} ${finding.rule}: ${finding.message}`;
}

function executableEntries(input: InstallInput): ExecutableEntry[] {
  const { manifest } = input.pack;
  const pack = bareName(input.name);
  return [
    ...(manifest.hooks ?? []).map((hook) => ({
      kind: "hook" as const,
      name: hook.id,
      path: installedPath(pack, manifest, hook.module),
    })),
    ...(manifest.checks ?? []).map((check) => ({
      kind: "check" as const,
      name: check.id,
      path: installedPath(pack, manifest, check.script),
    })),
    ...(manifest.mcp ?? []).map((entry) => ({
      kind: "mcp" as const,
      name: entry.name,
    })),
  ];
}

function describeEntry(entry: ExecutableEntry): string {
  const what = { hook: "hook", check: "check", mcp: "MCP entry" }[entry.kind];
  return `${what} ${entry.name}`;
}

/** The refusals that come from the pack and its source alone. */
function packRefusals(input: InstallInput): Refusal[] {
  const { name, pack, sourceKind } = input;
  const refusals: Refusal[] = [];
  if (sourceKind === "official") return refusals;
  const errors = pack.findings.filter((f) => f.severity === "error");
  if (errors.length > 0) {
    refusals.push({
      code: "invalid-pack",
      message: `${name} comes from a source that is not official and fails validation.`,
      // Most people who add a pack cannot change its source, so the fix
      // says whom to tell; the findings stay listed for whoever can.
      fix: "Report the errors above to the pack's source, or use another pack; if you maintain the source, fix each error there, then add the pack again.",
      details: errors.map(findingLine),
    });
  }
  const executable = executableEntries(input);
  if (sourceKind === "git" && executable.length > 0) {
    refusals.push({
      code: "executable-content",
      message: `${name} has hooks, checks or MCP entries, which this version of keelson installs only from the official catalog.`,
      fix: "Use a version of the pack with skills and rules only, or a pack from the official catalog.",
      details: executable.map(describeEntry),
    });
  }
  return refusals;
}

/** The refusal for installed paths that are not plain (ADR 0042). */
function pathRefusal(
  input: InstallInput,
  targets: ReadonlyMap<string, Target>,
): Refusal | undefined {
  const invalid = [...targets.keys()]
    .filter((path) => !PLAIN_PATH.test(path))
    .sort();
  if (invalid.length === 0) return undefined;
  return {
    code: "path-invalid",
    message: `${input.name} has files whose installed paths use characters other than ${PLAIN_PATH_HINT}.`,
    fix: "Rename the files in the pack's source, then add the pack again.",
    details: invalid.map((path) => JSON.stringify(path)),
  };
}

/**
 * The refusal for an installed pack whose local edits the install would
 * overwrite (docs/spec/lockfile-and-updates.md#conflicts): a locked file
 * that was edited and that the install changes or deletes, a locked file
 * that was deleted and that it writes again, and a file added to one of the
 * pack's skill folders at a path it writes. An edit the install leaves
 * alone does not stop it.
 */
function localEdits(
  input: InstallInput,
  previous: LockedPack,
  targets: ReadonlyMap<string, Target>,
): Refusal | undefined {
  const writes = (path: string): boolean => {
    const target = targets.get(path);
    return target !== undefined && target.hash !== previous.files[path];
  };
  const found: [path: string, what: string][] = [
    ...lockedFileDifferences(input.root, previous.files)
      .filter(
        ({ path, state }) =>
          writes(path) || (state === "edited" && !targets.has(path)),
      )
      .map(({ path, state }): [string, string] => [path, state]),
    ...unlistedInSkillFolders(input.root, previous.files)
      .filter((path) => targets.has(path))
      .map((path): [string, string] => [path, "added"]),
  ];
  const details = found
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, what]) => `${what}: ${path}`);
  if (details.length === 0) return undefined;
  return {
    code: "local-edit",
    message: `The installed files of ${input.name} differ from the lockfile, and keelson never overwrites local edits.`,
    fix: `Restore the files with keelson repair ${input.name}, or keep the edits by forking the pack with keelson fork ${input.name}.`,
    details,
  };
}

/**
 * The installed packs other than this one that own a path `inside` accepts,
 * then the other planned packs that would, each marked as in this plan.
 */
function ownersOf(
  input: InstallInput,
  inside: (path: string) => boolean,
): string[] {
  const owning = (packs: Readonly<Record<string, LockedPack>>): string[] =>
    Object.entries(packs)
      .filter(
        ([pack, locked]) =>
          pack !== input.name && Object.keys(locked.files).some(inside),
      )
      .map(([pack]) => pack)
      .sort();
  return [
    ...owning(input.lockfile?.packs ?? {}),
    ...owning(input.planned ?? {}).map((pack) => `${pack} (in this plan)`),
  ];
}

/**
 * The fork of the pack being installed, when the lockfile has one: its
 * name, its entry, and every file of it under `root`, the paths its
 * `files` records that exist and every file now in one of its skill
 * folders (ADR 0019, ADR 0071).
 */
function ownFork(
  input: InstallInput,
): { name: string; files: Set<string>; collision: OwnedCollision } | undefined {
  const name = forkOf(input.lockfile, input.name);
  if (name === undefined) return undefined;
  const fork = input.lockfile?.forks?.[name] as LockedFork;
  const files = new Set(
    Object.keys(fork.files).filter((path) =>
      existsSync(join(input.root, path)),
    ),
  );
  const added = unlistedInSkillFolders(input.root, fork.files);
  for (const path of added) files.add(path);
  const changed = [
    ...lockedFileDifferences(input.root, fork.files).map(
      ({ path, state }) => `${state}: ${path}`,
    ),
    ...added.map((path) => `added: ${path}`),
  ];
  return {
    name,
    files,
    collision: {
      kind: "fork",
      name,
      path: `${LOCKFILE_PATH}#forks/${name}`,
      files: [...files].sort(),
      fork: { unmodified: isUnmodified(input.root, name, fork), changed },
    },
  };
}

/**
 * The refusals for names and paths the pack would take from someone else
 * (ADR 0040, ADR 0067), and the files of the project-owned content the
 * person chose to replace (`input.replace`), which the install deletes or
 * writes over. A skill folder or rule file another installed or planned
 * pack owns is refused. One that exists as project-owned content, a fork's
 * included, is refused with its `collision` unless it is replaced. The
 * pack's own fork is one collision as a whole, whose files never collide on
 * their own. The pack's folders under `.agents/keelson/` are refused when
 * another installed pack owns a file in them, and any other path it
 * installs to when it exists without belonging to the pack or its fork.
 */
function collisions(
  input: InstallInput,
  targets: ReadonlyMap<string, Target>,
  previous: LockedPack | undefined,
): { refusals: Refusal[]; replaced: string[] } {
  const ours = (path: string): boolean =>
    Object.hasOwn(previous?.files ?? {}, path);
  const replace = input.replace ?? new Set<string>();
  const refusals: Refusal[] = [];
  const replaced: string[] = [];
  const nameTaken = (what: string, shown: string, by: string): void => {
    refusals.push({
      code: "name-collision",
      message: `The ${what} of ${input.name} is already used by ${by}, at ${shown}.`,
      fix: "Remove or rename the other side if the pack should have the name, then add the pack again; keelson replaces neither.",
      details: [shown],
    });
  };
  const owned = (collision: OwnedCollision, what: string): void => {
    if (replace.has(collision.path)) {
      replaced.push(...collision.files);
      return;
    }
    refusals.push({
      code: "name-collision",
      message: `The ${what} of ${input.name} is already used by your project, at ${collision.path}.`,
      fix: "Run the command again in a terminal and choose to replace yours, or remove or rename yours first.",
      details: [collision.path],
      collision,
    });
  };
  const pathTaken = (shown: string, by: string): void => {
    refusals.push({
      code: "path-collision",
      message: `${input.name} installs to ${shown}, which is already used by ${by}.`,
      fix: "Remove the other side if the pack should have the path, then add the pack again; keelson replaces neither.",
      details: [shown],
    });
  };

  const fork = ownFork(input);
  const forks = (path: string): boolean => fork?.files.has(path) ?? false;
  if (fork !== undefined) {
    if (replace.has(fork.collision.path))
      replaced.push(...fork.collision.files);
    else {
      refusals.push({
        code: "name-collision",
        message: `${input.name} was forked as ${fork.name}, which is project-owned.`,
        fix: "Run the command again in a terminal and choose to replace the fork; git keeps its content.",
        details: [fork.collision.path],
        collision: fork.collision,
      });
    }
  }

  const named = new Set<string>();
  for (const skill of input.pack.manifest.skills ?? []) {
    const folder = `${SKILLS_FOLDER}/${skill.name}`;
    const inside = (path: string): boolean => path.startsWith(`${folder}/`);
    for (const path of targets.keys()) if (inside(path)) named.add(path);
    const owners = ownersOf(input, inside);
    const theirs = Object.keys(previous?.files ?? {}).some(inside)
      ? []
      : filesUnder(input.root, folder).filter((path) => !forks(path));
    if (owners.length > 0) {
      nameTaken(`skill ${skill.name}`, `${folder}/`, owners.join(", "));
    } else if (theirs.length > 0) {
      owned(
        {
          kind: "skill",
          name: skill.name,
          path: `${folder}/`,
          files: theirs.sort(),
        },
        `skill ${skill.name}`,
      );
    }
  }
  for (const rule of input.pack.manifest.rules ?? []) {
    const name = rule.slice("rules/".length, -".md".length);
    const path = `${RULES_FOLDER}/${name}.md`;
    named.add(path);
    const owners = ownersOf(input, (owned) => owned === path);
    if (owners.length > 0) {
      nameTaken(`rule ${name}`, path, owners.join(", "));
    } else if (
      !ours(path) &&
      !forks(path) &&
      existsSync(join(input.root, path))
    ) {
      owned({ kind: "rule", name, path, files: [path] }, `rule ${name}`);
    }
  }

  // Hooks, checks and license files sit in .agents/keelson/<kind>/<pack>/.
  const others = [...targets.keys()].filter((path) => !named.has(path)).sort();
  const folders = new Set(
    others.map((path) => path.split("/").slice(0, 4).join("/")),
  );
  for (const folder of folders) {
    const inside = (path: string): boolean => path.startsWith(`${folder}/`);
    const owners = ownersOf(input, inside);
    if (owners.length > 0) {
      pathTaken(`${folder}/`, owners.join(", "));
      continue;
    }
    for (const path of others.filter(inside)) {
      if (!ours(path) && !forks(path) && existsSync(join(input.root, path)))
        pathTaken(path, "a file that is not the pack's");
    }
  }
  return { refusals, replaced };
}

/** Every script in the pack's skill folders, marked when recorded consent covers it. */
function scriptsOf(
  targets: ReadonlyMap<string, Target>,
  previous: LockedPack | undefined,
): ScriptFile[] {
  const agreed = previous?.consent?.scripts ?? {};
  const scripts: ScriptFile[] = [];
  for (const [path, { bytes, hash }] of targets) {
    if (!path.startsWith(`${SKILLS_FOLDER}/`)) continue;
    const language = scriptLanguages(path, bytes)?.[0];
    if (language === undefined) continue;
    scripts.push({
      path,
      size: bytes.length,
      language,
      hash,
      agreed: agreed[path] === hash,
    });
  }
  return scripts.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/**
 * The changes that install `targets` over the pack as `previous` locked it,
 * and over the project-owned files the person chose to replace
 * (`replaced`, ADR 0067), and the notes about its folders: first the
 * deletes of locked and replaced files the pack does not install, leaving
 * out those already missing; then the removal of the folders that leaves
 * empty, as remove does, unless the install writes into them; then the
 * writes of files that are new or whose hash changed, each group sorted by
 * path. A note names each of the pack's folders that would be emptied but
 * still holds files the pack did not install.
 */
function changesOf(
  input: InstallInput,
  targets: ReadonlyMap<string, Target>,
  previous: LockedPack | undefined,
  replaced: readonly string[],
): { changes: FileChange[]; notes: string[] } {
  const locked = previous?.files ?? {};
  const owned: Record<string, string> = { ...locked };
  for (const path of replaced)
    owned[path] ??= hashFile(path, readFileSync(join(input.root, path)));
  const deleted = Object.keys(owned)
    .filter((path) => !targets.has(path) && existsSync(join(input.root, path)))
    .sort();
  const writes: FileChange[] = [...targets]
    .filter(([path, { hash }]) => owned[path] !== hash)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, { bytes }]) => ({
      action: Object.hasOwn(owned, path) ? "change" : "create",
      path,
      content: bytes,
    }));
  if (deleted.length === 0) return { changes: writes, notes: [] };
  const folders = emptiedFolders(
    input.root,
    input.name,
    { files: owned },
    new Set(deleted),
  );
  const filled = (folder: string): boolean =>
    [...targets.keys()].some((path) => path.startsWith(`${folder}/`));
  return {
    changes: [
      ...deleted.map((path): FileChange => ({ action: "delete", path })),
      ...folders.removed
        .filter((folder) => !filled(folder))
        .map((path): FileChange => ({ action: "remove-folder", path })),
      ...writes,
    ],
    notes:
      previous === undefined
        ? []
        : keptFolderNotes(
            input.name,
            folders.kept.filter(({ folder }) => !filled(folder)),
          ),
  };
}

/** The entry's MCP entries as text, whatever the order of each one's keys. */
function mcpText(entry: LockedPack): string {
  return JSON.stringify(
    (entry.mcp ?? []).map((mcp) => [mcp.name, mcp.command, mcp.args, mcp.env]),
  );
}

/** The entry's hooks and checks as text, whatever the order of each one's keys. */
function hooksAndChecksText(entry: LockedPack): string {
  return JSON.stringify([
    (entry.hooks ?? []).map((hook) => [
      hook.id,
      hook.event,
      hook.module,
      hook.match,
    ]),
    (entry.checks ?? []).map((check) => [
      check.id,
      check.script,
      check.description,
    ]),
  ]);
}

/**
 * The manifest's `facts` as the lockfile records them (ADR 0070, ADR
 * 0082): each list that is not empty, or undefined when none is.
 */
function factNeedsOf(facts: FactNeeds | undefined): FactNeeds | undefined {
  const requires = facts?.requires ?? [];
  const reads = facts?.reads ?? [];
  const writes = facts?.writes ?? [];
  if (requires.length === 0 && reads.length === 0 && writes.length === 0)
    return undefined;
  return {
    ...(requires.length === 0 ? {} : { requires }),
    ...(reads.length === 0 ? {} : { reads }),
    ...(writes.length === 0 ? {} : { writes }),
  };
}

function sameEntry(a: LockedPack, b: LockedPack): boolean {
  const record = (value: Readonly<Record<string, string>> | undefined) =>
    JSON.stringify(Object.entries(value ?? {}).sort());
  return (
    a.version === b.version &&
    a.commit === b.commit &&
    a.hash === b.hash &&
    JSON.stringify(a.requires ?? []) === JSON.stringify(b.requires ?? []) &&
    mcpText(a) === mcpText(b) &&
    hooksAndChecksText(a) === hooksAndChecksText(b) &&
    JSON.stringify([a.facts?.requires, a.facts?.reads, a.facts?.writes]) ===
      JSON.stringify([b.facts?.requires, b.facts?.reads, b.facts?.writes]) &&
    record(a.files) === record(b.files) &&
    a.consent?.date === b.consent?.date &&
    record(a.consent?.scripts) === record(b.consent?.scripts)
  );
}

function notesOf(input: InstallInput): string[] {
  const notes: string[] = [];
  if (input.sourceKind !== "official") {
    notes.push(
      `${input.name} is unverified: it comes from a source that is not official, which the keelson project has not reviewed.`,
    );
  }
  return notes;
}

/**
 * True when `path`, a file or folder inside the installed layout such as
 * `skills/grilling/SKILL.md`, is among `files`, or a folder of one of them.
 */
function holds(files: Iterable<string>, path: string): boolean {
  const target = path.replace(/\/$/, "");
  for (const file of files)
    if (file === target || file.startsWith(`${target}/`)) return true;
  return false;
}

/**
 * True when a `link-unchecked` finding's target belongs to one of the
 * dependencies it names, and that pack is in the plan or the lockfile with
 * the file (ADR 0082): the link is fine where it installs. A pack in the
 * plan is looked at as the plan installs it; a fork stands in for its pack.
 */
function linkSeen(finding: Finding, input: InstallInput): boolean {
  if (finding.rule !== "link-unchecked" || finding.link === undefined)
    return false;
  const { target, packs } = finding.link;
  const namespace = input.name.slice(0, input.name.indexOf("/"));
  return packs.some((entry) => {
    const name = dependencyName(entry, namespace);
    const planned = input.alongside?.find((member) => member.name === name);
    if (planned !== undefined) return holds(planned.pack.files.keys(), target);
    const fork = forkOf(input.lockfile, name);
    const installed =
      input.lockfile?.packs[name] ??
      (fork === undefined ? undefined : input.lockfile?.forks?.[fork]);
    if (installed === undefined) return false;
    const files = Object.keys(installed.files).map((file) =>
      file.replace(/^\.agents\//, ""),
    );
    return holds(files, target);
  });
}

function warningsOf(input: InstallInput): string[] {
  const findings = input.pack.findings.filter(
    (finding) => !linkSeen(finding, input),
  );
  const shown =
    input.sourceKind === "official"
      ? findings
      : findings.filter((f) => f.severity !== "error");
  const warnings = shown.map((f) => `${input.name}: ${findingLine(f)}`);
  if (input.sourceKind === "local") {
    warnings.push(
      `${input.name} comes from a local folder, so do not commit the result: verify fails on another machine until the pack is installed from a released source.`,
    );
  }
  return warnings;
}

/**
 * Plans the install of `input.pack` as `input.name`, or installs it over
 * the installed pack when the lockfile already has it, at the same version
 * or another one. Reads files under `input.root` and writes nothing.
 *
 * It is refused when a pack from a non-official source has validator
 * errors; when a file would install at a path that is not plain (ADR 0042),
 * whatever the source; when a pack from a non-official git source has
 * hooks, checks or MCP entries; when one of its skill or rule names, or
 * another path it installs to, is used by another installed or planned pack
 * or by content that is not the pack's (ADR 0040), unless it is
 * project-owned content in `input.replace` (ADR 0067); when the pack was
 * forked and the fork is not in `input.replace`; or when the pack is
 * installed and the install would overwrite a local edit (localEdits).
 * Every refusal found is returned, and nothing is replaced.
 *
 * Otherwise the plan creates and changes the pack's files, deletes those it
 * no longer has and the replaced project-owned files it does not install,
 * with the folders that leaves empty (nothing when it is up
 * to date), carries the lockfile entry, and lists the prompts that need a
 * yes: hooks, checks and MCP entries from a local folder, and scripts from
 * a non-official source that recorded consent does not cover. Validator
 * findings of an official pack, and warnings of any pack, are shown as
 * warnings and never stop the install.
 */
export function planInstall(input: InstallInput): InstallResult {
  const previous = input.lockfile?.packs[input.name];
  const targets = targetsOf(input);
  const taken = collisions(input, targets, previous);
  const refusals = [...packRefusals(input), ...taken.refusals];
  const paths = pathRefusal(input, targets);
  if (paths !== undefined) refusals.push(paths);
  const edits =
    previous === undefined ? undefined : localEdits(input, previous, targets);
  if (edits !== undefined) refusals.push(edits);
  if (refusals.length > 0) return { kind: "refused", refusals };

  const prompts: InstallPrompt[] = [];
  if (input.sourceKind === "local") {
    const entries = executableEntries(input);
    if (entries.length > 0)
      prompts.push({ kind: "executable-content", entries });
  }
  let consent: LockedPack["consent"];
  if (input.sourceKind !== "official") {
    const scripts = scriptsOf(targets, previous);
    const covered = scripts.every((script) => script.agreed);
    if (!covered) prompts.push({ kind: "script-consent", scripts });
    if (scripts.length > 0) {
      consent = {
        date:
          covered && previous?.consent !== undefined
            ? previous.consent.date
            : input.date,
        scripts: Object.fromEntries(
          scripts.map((script) => [script.path, script.hash]),
        ),
      };
    }
  }

  const { mcp, hooks, checks } = input.pack.manifest;
  const facts = factNeedsOf(input.pack.manifest.facts);
  const entry: LockedPack = {
    version: input.pack.version,
    commit: input.pack.commit,
    hash: input.pack.hash,
    ...(input.requires === undefined || input.requires.length === 0
      ? {}
      : { requires: input.requires }),
    ...(mcp === undefined || mcp.length === 0 ? {} : { mcp }),
    ...(hooks === undefined || hooks.length === 0 ? {} : { hooks }),
    ...(checks === undefined || checks.length === 0 ? {} : { checks }),
    ...(facts === undefined ? {} : { facts }),
    files: Object.fromEntries(
      [...targets].map(([path, { hash }]) => [path, hash]),
    ),
    ...(consent === undefined ? {} : { consent }),
  };
  const { changes, notes } = changesOf(
    input,
    targets,
    previous,
    taken.replaced,
  );
  return {
    kind: "plan",
    plan: {
      name: input.name,
      changes,
      notes: [...notesOf(input), ...notes],
      warnings: warningsOf(input),
      entry,
      previous,
      prompts,
      upToDate:
        changes.length === 0 &&
        previous !== undefined &&
        sameEntry(previous, entry),
    },
  };
}
