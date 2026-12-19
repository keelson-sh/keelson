// keelson's generated files (ADR 0041): after a command changes the
// installed packs or the agents, it writes the adapter files
// (docs/spec/adapters.md), the keelson block in `AGENTS.md` and the entry
// pointers, the lockfile, the runner (`.agents/keelson/runner.mjs`) and the
// keelson block in `.gitattributes` together, and records the hashes of the
// adapter files, the runner and the blocks in the lockfile's `adapters`.
// Every writing command produces the same adapter files through this one
// place.

import { Buffer } from "node:buffer";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadAgentTable, type AgentTable } from "../formats/agent-table.ts";
import type { KeelsonConfig } from "../formats/config.ts";
import { IMPORT_POINTER } from "../formats/entry-block.ts";
import {
  GITATTRIBUTES_KEY,
  GITATTRIBUTES_MARKERS,
  GITATTRIBUTES_PATH,
  gitattributesBlock,
} from "../formats/gitattributes.ts";
import { RULES_FOLDER, SKILLS_FOLDER } from "../formats/install-paths.ts";
import { hashBlock, replaceBlock } from "../formats/keelson-block.ts";
import {
  LOCKFILE_PATH,
  renderLockfile,
  RUNNER_PATH,
} from "../formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import {
  checkProjectFile,
  PROJECT_HOOKS,
  PROJECT_MCP,
} from "../formats/project-files.ts";
import { isRulePath, readRule, type Rule } from "../formats/rule-file.ts";
import { skillCopyOf } from "../formats/skill-copies.ts";
import { hashFile } from "../hash/content-hash.ts";
import { filesUnder } from "../runner/installed-files.ts";
import { agentRows, planAdapters, type Adapters } from "./adapters.ts";
import {
  agentReport,
  type AgentReport,
  type ProjectContent,
} from "./agent-report.ts";
import { CommandError } from "./command.ts";
import { entryFiles } from "./entry-files.ts";
import { hookConfig, installedHookEvents } from "./hook-config.ts";
import { mcpConfig } from "./mcp-config.ts";
import { valueOf } from "./repository.ts";
import { CLI_WRITTEN_BY } from "./version.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** The agent table keelson ships (docs/spec/adapters.md#the-agent-table). */
export const SHIPPED_TABLE: AgentTable = loadAgentTable();

/** The lockfile's `agentTable`: the agent table's own date (ADR 0041). */
export const AGENT_TABLE: string = SHIPPED_TABLE.date;

/**
 * The CLI package's built runner. Two folders up from `src/cli/` and from
 * `dist/cli/` alike is the package root, so tests running the sources and
 * the installed CLI find the same file.
 */
const BUILT_RUNNER = new URL("../../dist/runner/runner.mjs", import.meta.url);

/**
 * The bytes of the CLI package's built runner, `dist/runner/runner.mjs`,
 * found from this module's own location. Throws a CommandError when it is
 * missing, which means keelson itself is not built or not fully installed.
 */
export function builtRunner(location: URL = BUILT_RUNNER): Buffer {
  try {
    return readFileSync(location);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new CommandError(
      "keelson's own runner, dist/runner/runner.mjs, is missing.",
      "Install keelson again, or run npm run build in a checkout of keelson.",
    );
  }
}

/** The file's bytes, or none when it does not exist. */
function readOrUndefined(path: string): Buffer | undefined {
  try {
    return readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export interface GeneratedInput {
  /** The repository root, absolute. Files under it are read, never written. */
  readonly root: string;
  /** The lockfile before the command, or undefined when there is none. */
  readonly lockfile: Lockfile | undefined;
  /**
   * The keelson file once the command's changes are applied, or undefined
   * when there is none. Its agents decide the adapter files; none without it.
   */
  readonly config: KeelsonConfig | undefined;
  /** Every installed pack once the command's changes are applied. */
  readonly packs: Readonly<Record<string, LockedPack>>;
  /**
   * The command's own file changes, applied before these. The files they
   * create, change and delete are read as the changes leave them; every
   * other file is read from the repository, and a pack-owned file that is
   * missing counts as text.
   */
  readonly changes: readonly FileChange[];
  /**
   * Every subscribed bundle once the command's changes are applied; the
   * lockfile's earlier bundles when not given.
   */
  readonly bundles?: Lockfile["bundles"];
  /** The runner's bytes; {@link builtRunner} when not given. */
  readonly runner?: Uint8Array;
  /** The agent table; the one keelson ships when not given. */
  readonly table?: AgentTable;
}

export interface Generated {
  /** The lockfile the command writes. */
  readonly lockfile: Lockfile;
  /**
   * The changes to the adapter files, the runner, `.gitattributes` and the
   * lockfile, each present only when the file's bytes change.
   */
  readonly changes: readonly FileChange[];
  /** The adapter files written, with the skills folders behind them. */
  readonly adapters: Adapters;
  /**
   * The agent report for these files; its `notInstalled` is the
   * lockfile's.
   */
  readonly report: AgentReport;
  /** Facts the plan states about these files, one sentence each. */
  readonly notes: readonly string[];
  /** Things the person should check about these files, one sentence each. */
  readonly warnings: readonly string[];
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** The files the changes create or change, with their new bytes. */
function writtenBy(changes: readonly FileChange[]): Map<string, Uint8Array> {
  const written = new Map<string, Uint8Array>();
  for (const change of changes) {
    if (change.action === "create" || change.action === "change")
      written.set(
        change.path,
        typeof change.content === "string"
          ? Buffer.from(change.content, "utf8")
          : change.content,
      );
  }
  return written;
}

/**
 * Every file inside a skill folder under `.agents/skills/` once `written`
 * is written and `deleted` deleted, with its bytes, sorted by path.
 */
function canonicalSkills(
  root: string,
  written: ReadonlyMap<string, Uint8Array>,
  deleted: ReadonlySet<string>,
): Map<string, Uint8Array> {
  const paths = new Set(filesUnder(root, SKILLS_FOLDER));
  for (const path of written.keys()) {
    if (path.startsWith(`${SKILLS_FOLDER}/`)) paths.add(path);
  }
  const skills = new Map<string, Uint8Array>();
  for (const path of [...paths].sort(byBytes)) {
    if (deleted.has(path) || path.split("/").length < 4) continue;
    skills.set(path, written.get(path) ?? readFileSync(join(root, path)));
  }
  return skills;
}

/**
 * Every rule in `.agents/rules/` once `written` is written and `deleted`
 * deleted, read from its file and sorted by path; and a warning for each
 * rule whose frontmatter cannot be read, which the rule index and the
 * native rule copies leave out.
 */
function canonicalRules(
  root: string,
  written: ReadonlyMap<string, Uint8Array>,
  deleted: ReadonlySet<string>,
): { rules: Rule[]; warnings: string[] } {
  const paths = new Set(filesUnder(root, RULES_FOLDER).filter(isRulePath));
  for (const path of written.keys()) if (isRulePath(path)) paths.add(path);
  const rules: Rule[] = [];
  const warnings: string[] = [];
  for (const path of [...paths].sort(byBytes)) {
    if (deleted.has(path)) continue;
    const result = readRule(
      path,
      written.get(path) ?? readFileSync(join(root, path)),
    );
    if (result.ok) rules.push(result.rule);
    else
      warnings.push(
        `${path} is left out of the rule index in AGENTS.md and of the native rule copies, because keelson cannot read its frontmatter: ${result.message}`,
      );
  }
  return { rules, warnings };
}

/**
 * Throws a CommandError naming each of `paths` that a file already holds
 * that `previous` (the lockfile's earlier `adapters`) does not list: a
 * native rule folder may hold the project's own files, which keelson never
 * replaces (docs/spec/adapters.md#entry-files-and-rules).
 */
function refuseTakenPaths(
  root: string,
  paths: readonly string[],
  previous: Readonly<Record<string, string>>,
): void {
  const taken = paths
    .filter((path) => !Object.hasOwn(previous, path))
    .filter((path) => existsSync(join(root, path)))
    .sort(byBytes);
  if (taken.length === 0) return;
  throw new CommandError(
    "keelson writes native rule copies at paths that files keelson did not write already hold, and it never replaces such a file.",
    "Rename or move each file, then run the command again.",
    taken.map((path) => `not written by keelson: ${path}`),
  );
}

/** The installed packs whose lockfile entry records script consent, sorted. */
function unverifiedWithScripts(
  packs: Readonly<Record<string, LockedPack>>,
): string[] {
  return Object.entries(packs)
    .filter(
      ([, locked]) => Object.keys(locked.consent?.scripts ?? {}).length > 0,
    )
    .map(([name]) => name)
    .sort(byBytes);
}

/**
 * Throws a CommandError naming every file under `folders` that `previous`
 * (the lockfile's earlier `adapters`) does not list: keelson did not write
 * it, so it never replaces or deletes it.
 */
function refuseForeignFiles(
  root: string,
  folders: readonly string[],
  previous: Readonly<Record<string, string>>,
): void {
  const foreign = folders
    .flatMap((folder) => filesUnder(root, folder))
    .filter((path) => !Object.hasOwn(previous, path))
    .sort(byBytes);
  if (foreign.length === 0) return;
  throw new CommandError(
    `${folders.join(", ")} must hold only the skill copies keelson writes, and holds files keelson did not write, which it never replaces or deletes.`,
    `Move each skill you want to keep into ${SKILLS_FOLDER}/ and delete these files, then run the command again.`,
    foreign.map((path) => `not written by keelson: ${path}`),
  );
}

/**
 * The folders that deleting `deleted` leaves empty, deepest first: each
 * folder above a deleted file, below the root, that holds only deleted
 * files and such folders, and that no path of `kept` sits in.
 */
function emptiedFolders(
  root: string,
  deleted: ReadonlySet<string>,
  kept: Iterable<string>,
): string[] {
  const keptPaths = [...kept];
  const candidates = new Set<string>();
  for (const path of deleted) {
    const parts = path.split("/");
    for (let end = parts.length - 1; end > 0; end--)
      candidates.add(parts.slice(0, end).join("/"));
  }
  const depth = (path: string): number => path.split("/").length;
  const ordered = [...candidates].sort(
    (a, b) => depth(b) - depth(a) || byBytes(a, b),
  );
  const removed = new Set<string>();
  for (const folder of ordered) {
    const absolute = join(root, folder);
    if (!existsSync(absolute)) continue;
    if (keptPaths.some((path) => path.startsWith(`${folder}/`))) continue;
    const empty = readdirSync(absolute, { withFileTypes: true }).every(
      (entry) => {
        const path = `${folder}/${entry.name}`;
        return entry.isDirectory() ? removed.has(path) : deleted.has(path);
      },
    );
    if (empty) removed.add(folder);
  }
  return ordered.filter((folder) => removed.has(folder));
}

/**
 * The project's own hooks and MCP entries under `root`, from
 * `.agents/project/hooks.json` and `mcp.json` once `written` is written and
 * `deleted` deleted; none for a missing file. Throws a CommandError naming
 * a file that is not valid and each of its problems (ADR 0065).
 */
function projectContent(
  root: string,
  written: ReadonlyMap<string, Uint8Array>,
  deleted: ReadonlySet<string>,
): ProjectContent {
  const text = (path: string): string | undefined => {
    if (deleted.has(path)) return undefined;
    const bytes = written.get(path) ?? readOrUndefined(join(root, path));
    return bytes === undefined
      ? undefined
      : Buffer.from(bytes).toString("utf8");
  };
  return {
    hooks:
      valueOf(
        checkProjectFile(PROJECT_HOOKS, text(PROJECT_HOOKS.path)),
        "project's hooks file",
      ) ?? [],
    mcp:
      valueOf(
        checkProjectFile(PROJECT_MCP, text(PROJECT_MCP.path)),
        "project's MCP file",
      ) ?? [],
  };
}

/** What {@link planned} works out before any file is read for writing. */
interface Planned {
  readonly table: AgentTable;
  readonly project: ProjectContent;
  readonly rules: readonly Rule[];
  readonly warnings: readonly string[];
  readonly adapters: Adapters;
  readonly report: AgentReport;
}

/**
 * The rows of the agents of `input.config`, the rules and skills under
 * `.agents/` once `written` is written and `deleted` deleted, the adapter
 * files the generic writer plans from them, and the agent report.
 */
function planned(
  input: Pick<GeneratedInput, "root" | "config" | "packs" | "table">,
  written: ReadonlyMap<string, Uint8Array>,
  deleted: ReadonlySet<string>,
): Planned {
  const table = input.table ?? SHIPPED_TABLE;
  const rows = agentRows(input.config?.agents ?? [], table);
  const { rules, warnings } = canonicalRules(input.root, written, deleted);
  const skills = canonicalSkills(input.root, written, deleted);
  const project = projectContent(input.root, written, deleted);
  const adapters = planAdapters(rows, table, {
    skills,
    rules,
    hookEvents: installedHookEvents(input.packs, project.hooks),
  });
  const report = agentReport(rows, adapters, {
    skills: skills.size > 0,
    rules: rules.length > 0,
    packs: input.packs,
    project,
  });
  return { table, project, rules, warnings, adapters, report };
}

/**
 * The agent report for the repository at `root` as it is, for the agents
 * of `config` and the installed `packs`: what a writing command would
 * report, without its refusals and without reading the runner. Throws a
 * CommandError when an agent is not in the table, or a skill or scoped
 * rule has a path that is not plain (planAdapters).
 */
export function currentReport(
  root: string,
  config: KeelsonConfig | undefined,
  packs: Readonly<Record<string, LockedPack>>,
): AgentReport {
  return planned({ root, config, packs }, new Map(), new Set()).report;
}

/**
 * Keelson's generated files for `input.packs` and the agents of
 * `input.config` (ADR 0041, docs/spec/adapters.md):
 * - the adapter files of the generic writer (planAdapters), from the skills
 *   under `.agents/skills/` and the rules in `.agents/rules/` as the
 *   command's changes leave them: skill copies and native rule copies;
 * - the keelson block in `AGENTS.md`, and each entry pointer as a file of
 *   its own or a block (entryFiles); a pointer file is an adapter file;
 * - the MCP entries of the packs and the project's own
 *   (`.agents/project/mcp.json`) in each MCP file the agents read
 *   (mcpConfig), the entries keelson wrote before that are no longer
 *   written removed, and a file left empty deleted;
 * - the hook entries for the installed packs' hooks and the project's own
 *   (`.agents/project/hooks.json`) in each project hook
 *   file the agents read (hookConfig), handled as the MCP entries are; an
 *   agent's own hook file in a glob or folder is an adapter file;
 * - deletes of the adapter files the lockfile's earlier `adapters` lists
 *   that are no longer generated, with the folders that leaves empty, and
 *   the pointers of agents that are gone taken away;
 * - the runner, the CLI's built copy;
 * - `.gitattributes`, with its keelson block holding one line per
 *   pack-owned file of every pack, one for the runner and one per adapter
 *   file, marked as generated, created when missing, replaced in place, or
 *   added at the end when its markers are missing; the rest of the file is
 *   kept byte for byte;
 * - the lockfile: `writtenBy` this CLI, `agentTable` the table's date, the
 *   given packs, the given bundles or else the earlier ones, the earlier
 *   forks, `notInstalled` from the agent report when an agent lacks
 *   something, and `adapters` rebuilt: the file hash of the
 *   runner and of each adapter file, the block hash of
 *   `.gitattributes#keelson`, `AGENTS.md#keelson` and each pointer block,
 *   and the hash of each MCP and hook entry written.
 * Throws a CommandError when a folder keelson owns as a whole, one it
 * writes or one it wrote before, holds a file the earlier `adapters` does
 * not list; when a native rule copy's path is held by a file it does not
 * list; when an agent is not in the table; when the project's hooks or
 * MCP file is not valid; and when the MCP config cannot be written
 * (mcpConfig). A rule whose frontmatter
 * cannot be read is left out, with a warning.
 */
export function generatedFiles(input: GeneratedInput): Generated {
  const runner = input.runner ?? builtRunner();
  const previous = input.lockfile;
  const earlier = previous?.adapters ?? {};
  const written = writtenBy(input.changes);
  const deleted = new Set(
    input.changes
      .filter((change) => change.action === "delete")
      .map((change) => change.path),
  );

  const { table, project, rules, warnings, adapters, report } = planned(
    input,
    written,
    deleted,
  );
  const copyFolders = Object.keys(earlier)
    .map((key) => skillCopyOf(key)?.folder)
    .filter((folder) => folder !== undefined);
  refuseForeignFiles(
    input.root,
    [...new Set([...adapters.ownedFolders, ...copyFolders])].sort(byBytes),
    earlier,
  );
  refuseTakenPaths(
    input.root,
    [...adapters.files.keys()].filter(
      (path) => skillCopyOf(path) === undefined,
    ),
    earlier,
  );

  const read = (path: string): string | undefined => {
    if (deleted.has(path)) return undefined;
    const bytes = written.get(path) ?? readOrUndefined(join(input.root, path));
    return bytes === undefined
      ? undefined
      : Buffer.from(bytes).toString("utf8");
  };
  const entry = entryFiles({
    earlier,
    read,
    rules,
    unverified: unverifiedWithScripts(input.packs),
    pointers: adapters.pointers,
    pointerFiles: new Map(
      table.agents
        .filter((row) => row.entry.pointer === "import")
        .map((row) => [row.entry.reads[0] as string, IMPORT_POINTER]),
    ),
  });
  const mcp = mcpConfig({
    files: adapters.mcp,
    packs: input.packs,
    project: project.mcp,
    earlier,
    read,
  });
  const hooks = hookConfig({ files: adapters.hooks, earlier, read });
  const files = new Map<string, Uint8Array>(
    [
      ...adapters.files,
      ...[...entry.generated].map(([path, text]): [string, Uint8Array] => [
        path,
        Buffer.from(text, "utf8"),
      ]),
    ].sort(([a], [b]) => byBytes(a, b)),
  );

  const stale = Object.keys(earlier)
    .filter((key) => key !== RUNNER_PATH && !key.includes("#"))
    .filter((key) => !files.has(key) && !entry.settled.has(key))
    .filter((key) => existsSync(join(input.root, key)));
  const configDeletes = [...mcp.texts, ...hooks.texts]
    .filter(([path, text]) => text === undefined && read(path) !== undefined)
    .map(([path]) => path);
  const deletes = [...stale, ...entry.deletes, ...configDeletes].sort(byBytes);
  const emptied = emptiedFolders(input.root, new Set(deletes), [
    ...written.keys(),
    ...files.keys(),
  ]);

  const owned = new Map<string, Uint8Array>([[RUNNER_PATH, runner]]);
  for (const locked of Object.values(input.packs)) {
    for (const path of Object.keys(locked.files)) {
      owned.set(
        path,
        written.get(path) ??
          readOrUndefined(join(input.root, path)) ??
          new Uint8Array(),
      );
    }
  }
  for (const [path, content] of files) owned.set(path, content);
  const current = readOrUndefined(join(input.root, GITATTRIBUTES_PATH));
  const attributes = replaceBlock(
    current?.toString("utf8"),
    gitattributesBlock(owned, new Set(files.keys())),
    GITATTRIBUTES_MARKERS,
  );

  const bundles = input.bundles ?? previous?.bundles;
  const lockfile: Lockfile = {
    schema: 1,
    writtenBy: CLI_WRITTEN_BY,
    agentTable: table.date,
    packs: input.packs,
    ...(bundles === undefined || Object.keys(bundles).length === 0
      ? {}
      : { bundles }),
    ...(previous?.forks === undefined ? {} : { forks: previous.forks }),
    adapters: {
      [RUNNER_PATH]: hashFile(RUNNER_PATH, runner),
      [GITATTRIBUTES_KEY]: hashBlock(
        GITATTRIBUTES_PATH,
        attributes,
        GITATTRIBUTES_MARKERS,
      ) as string,
      ...entry.blocks,
      ...mcp.hashes,
      ...hooks.hashes,
      ...Object.fromEntries(
        [...files].map(([path, content]) => [path, hashFile(path, content)]),
      ),
    },
    ...(Object.keys(report.notInstalled).length === 0
      ? {}
      : { notInstalled: report.notInstalled }),
  };

  const changes = [
    ...[...files].map(([path, content]) =>
      writeChange(input.root, path, content),
    ),
    ...[...entry.texts]
      .sort(([a], [b]) => byBytes(a, b))
      .map(([path, text]) => writeChange(input.root, path, text)),
    ...[...mcp.texts, ...hooks.texts]
      .sort(([a], [b]) => byBytes(a, b))
      .filter(([, text]) => text !== undefined)
      .map(([path, text]) => writeChange(input.root, path, text as string)),
    ...deletes.map((path): FileChange => ({ action: "delete", path })),
    ...emptied.map((path): FileChange => ({ action: "remove-folder", path })),
    writeChange(input.root, RUNNER_PATH, runner),
    writeChange(input.root, GITATTRIBUTES_PATH, attributes),
    writeChange(input.root, LOCKFILE_PATH, renderLockfile(lockfile)),
  ].filter((change) => change !== undefined);
  return {
    lockfile,
    changes,
    adapters,
    report,
    notes: entry.notes,
    warnings,
  };
}
