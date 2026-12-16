// The generic writer (docs/spec/adapters.md#the-generic-writer): turns the
// rows of the project's agents and the canonical content into adapter
// files. Each kind of adapter file is one function of the rows and the
// content, and states which row states get it
// (docs/spec/adapters.md#row-states). This version writes skill copies and
// native rule copies and keelson's own hook files, and says which entry
// pointers, MCP files and project hook files are needed.

import { Buffer } from "node:buffer";
import type { AgentRow, AgentTable, RowState } from "../formats/agent-table.ts";
import { IMPORT_POINTER } from "../formats/entry-block.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import { PLAIN_PATH, PLAIN_PATH_HINT } from "../formats/primitives.ts";
import {
  nativeRuleCopy,
  nativeRulePath,
  type Rule,
} from "../formats/rule-file.ts";
import { copyPath, SECOND_SKILLS_FOLDER } from "../formats/skill-copies.ts";
import type { HookEventName } from "../formats/hook-lines.ts";
import { CommandError } from "./command.ts";
import { planHooks, type HookFile } from "./hook-config.ts";

/** The content adapter files are made from, as it is once a plan is applied. */
export interface Canonical {
  /**
   * Every file inside a skill folder under `.agents/skills/`, pack-owned
   * and project-owned alike, by path (`.agents/skills/<name>/...`).
   */
  readonly skills: ReadonlyMap<string, Uint8Array>;
  /**
   * Every rule in `.agents/rules/`, pack-owned and project-owned alike,
   * sorted by path.
   */
  readonly rules: readonly Rule[];
  /**
   * The canonical events at least one installed hook is on, in canonical
   * order (ADR 0059).
   */
  readonly hookEvents: readonly HookEventName[];
}

/** An entry pointer an agent needs (docs/spec/adapters.md#entry-files-and-rules). */
export interface Pointer {
  /** The agent's entry file that points at `AGENTS.md`, such as `CLAUDE.md`. */
  readonly path: string;
  /** The pointer's one line, such as `@AGENTS.md`. */
  readonly line: string;
}

/** The adapter files for a project's agents. */
export interface Adapters {
  /** The skills folders written, `.agents/skills` first. */
  readonly skillFolders: readonly string[];
  /**
   * Every adapter file, by path, sorted by path: skill copies, native
   * rule copies and keelson's own hook files. Entry pointers are in {@link Adapters.pointers}, because
   * whether one is a file of its own or a block depends on the file.
   */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** The entry pointers the agents need, one per file, sorted by path. */
  readonly pointers: readonly Pointer[];
  /** The agents that get native rule copies, by id, in the order given. */
  readonly nativeRules: readonly string[];
  /**
   * The folders keelson owns as a whole, which hold only adapter files:
   * the second skills folders written.
   */
  readonly ownedFolders: readonly string[];
  /**
   * The agents that may load a skill twice, by id: see
   * {@link duplicateRisks}.
   */
  readonly duplicates: readonly string[];
  /** The MCP files to write, sorted by path: see {@link mcpFiles}. */
  readonly mcp: readonly McpFile[];
  /**
   * The agents that read the MCP servers from two of the files written,
   * by id, in the order given.
   */
  readonly mcpDuplicates: readonly string[];
  /** The project's own hook files keelson writes entries into, sorted by path. */
  readonly hooks: readonly HookFile[];
  /**
   * Per agent whose row maps hooks and whose state gets hook config, the
   * events it gets a line for.
   */
  readonly hookEvents: ReadonlyMap<string, readonly HookEventName[]>;
}

type McpRow = NonNullable<AgentRow["mcp"]>;

/** One MCP config file keelson writes, and the agents it serves. */
export interface McpFile {
  /** The file, from the rows that name it as theirs. */
  readonly path: string;
  /** Another name of the same file that the agents also read (C47). */
  readonly alternative?: string;
  readonly format: McpRow["format"];
  /** The path of keys the servers sit under. */
  readonly keys: readonly string[];
  /**
   * The shape of one entry: the rows' shared shape, with the `type` of the
   * row that requires one (C46).
   */
  readonly entry: McpRow["entry"];
  /** The agents that read the file, by id, in the order given. */
  readonly agents: readonly string[];
}

/**
 * The row states that get each kind of adapter file
 * (docs/spec/adapters.md#row-states): skills and the entry pointer go to
 * every row; MCP config, hook config and native rule copies, which touch an
 * agent's own settings, only to `verified` and `checked` rows.
 */
const KIND_STATES: Readonly<
  Record<
    | "skills-copy"
    | "entry-pointer"
    | "rule-copy"
    | "mcp-config"
    | "hook-config",
    readonly RowState[]
  >
> = {
  "skills-copy": ["verified", "checked", "seeded"],
  "entry-pointer": ["verified", "checked", "seeded"],
  "rule-copy": ["verified", "checked"],
  "mcp-config": ["verified", "checked"],
  "hook-config": ["verified", "checked"],
};

/**
 * ADR 0050: Cursor's terminal UI loads `.claude/rules/*.md` in every
 * session with the frontmatter stripped, so with it among the agents
 * Claude Code gets no native rule copies, and its rules through the index.
 */
const UNSCOPED_READER = "cursor-terminal-ui";
const UNSCOPED_COPIES = "claude-code";

/**
 * The rows of the agents `ids`, in that order. Throws a CommandError naming
 * each id the table has no row for.
 */
export function agentRows(
  ids: readonly string[],
  table: AgentTable,
): AgentRow[] {
  const unknown = ids.filter(
    (id) => !table.agents.some((row) => row.id === id),
  );
  if (unknown.length > 0) {
    throw new CommandError(
      "The keelson file lists agents that keelson's agent table does not know, so keelson cannot write their adapter files.",
      `Correct the agents in the keelson file; the known agents are ${table.agents.map((row) => row.id).join(", ")}.`,
      unknown.map((id) => `unknown agent: ${id}`),
    );
  }
  return ids.map((id) => table.agents.find((row) => row.id === id) as AgentRow);
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/**
 * The skills folders to write for `rows` (docs/spec/adapters.md#skills-folders;
 * ADR 0012): `.agents/skills` always, then, while some agent reads none of
 * the folders chosen so far, one more folder from the folders those agents
 * read: the one most of them read, then the one most rows of `table` read,
 * then the first by the bytes of its path. Every agent then reads at least
 * one folder, and a second folder is written only for an agent that reads
 * nothing else.
 */
export function skillFolders(
  rows: readonly AgentRow[],
  table: AgentTable,
): string[] {
  const folders = [SKILLS_FOLDER];
  for (;;) {
    const uncovered = rows.filter(
      (row) => !row.skills.reads.some((folder) => folders.includes(folder)),
    );
    if (uncovered.length === 0) return folders;
    const readers = (folder: string, among: readonly AgentRow[]): number =>
      among.filter((row) => row.skills.reads.includes(folder)).length;
    const candidates = [
      ...new Set(uncovered.flatMap((row) => row.skills.reads)),
    ].sort(
      (a, b) =>
        readers(b, uncovered) - readers(a, uncovered) ||
        readers(b, table.agents) - readers(a, table.agents) ||
        byBytes(a, b),
    );
    const chosen = candidates[0] as string;
    if (!SECOND_SKILLS_FOLDER.test(chosen)) {
      throw new Error(
        `The agent table's skills folder ${chosen} is not one folder and skills, which verify needs to find its copies.`,
      );
    }
    folders.push(chosen);
  }
}

/**
 * The agents of `rows` that may load a skill twice when `folders` are
 * written (docs/spec/adapters.md#no-skill-loaded-twice): none while only
 * `.agents/skills` is written; otherwise each agent whose row does not
 * settle that one copy wins (`skills.duplicates` is not `later-wins`) and
 * that reads two of the folders, or whose full list of skill folders is
 * not known (a seeded row, or `skills.reads` under `toVerify`).
 */
export function duplicateRisks(
  rows: readonly AgentRow[],
  folders: readonly string[],
): string[] {
  if (folders.length < 2) return [];
  return rows
    .filter((row) => row.skills.duplicates !== "later-wins")
    .filter(
      (row) =>
        row.skills.reads.filter((folder) => folders.includes(folder)).length >=
          2 ||
        row.state === "seeded" ||
        (row.toVerify ?? []).some((item) => item.field === "skills.reads"),
    )
    .map((row) => row.id);
}

/**
 * Skill copies: every file of `canonical.skills`, copied byte for byte to
 * each second skills folder. Throws a CommandError naming each file whose
 * path is not plain (ADR 0042), because its `.gitattributes` line would
 * not be exact.
 */
function skillCopies(
  folders: readonly string[],
  canonical: Canonical,
): Map<string, Uint8Array> {
  const copies = new Map<string, Uint8Array>();
  const second = folders.filter((folder) => folder !== SKILLS_FOLDER);
  if (second.length === 0) return copies;
  const notPlain = [...canonical.skills.keys()]
    .filter((path) => !PLAIN_PATH.test(path))
    .sort(byBytes);
  if (notPlain.length > 0) {
    throw new CommandError(
      `Skills keelson copies to ${second.join(", ")} hold files whose paths are not plain, so their .gitattributes lines would not be exact.`,
      `Rename each file or folder with ${PLAIN_PATH_HINT}, then run the command again.`,
      notPlain.map((path) => `not plain: ${path}`),
    );
  }
  for (const folder of second) {
    for (const [path, content] of canonical.skills)
      copies.set(copyPath(folder, path), content);
  }
  return copies;
}

/**
 * The agents of `rows` that get native rule copies: each whose row has
 * `rules` and whose state gets them, less Claude Code while Cursor's
 * terminal UI is among the agents (ADR 0050).
 */
function ruleCopyRows(rows: readonly AgentRow[]): AgentRow[] {
  const unscoped = rows.some((row) => row.id === UNSCOPED_READER);
  return rows.filter(
    (row) =>
      row.rules !== undefined &&
      KIND_STATES["rule-copy"].includes(row.state) &&
      !(unscoped && row.id === UNSCOPED_COPIES),
  );
}

/**
 * Native rule copies: for each of `rows`, a copy of each scoped rule in
 * the row's format. Throws a CommandError naming each scoped rule whose
 * name is not plain (ADR 0042), because its `.gitattributes` line would
 * not be exact.
 */
function ruleCopies(
  rows: readonly AgentRow[],
  rules: readonly Rule[],
): Map<string, Uint8Array> {
  const copies = new Map<string, Uint8Array>();
  const scoped = rules.filter((rule) => rule.appliesTo !== undefined);
  if (rows.length === 0 || scoped.length === 0) return copies;
  const notPlain = scoped
    .filter((rule) => !PLAIN_PATH.test(rule.path))
    .map((rule) => rule.path);
  if (notPlain.length > 0) {
    throw new CommandError(
      "Scoped rules keelson copies to the agents' rule folders have names that are not plain, so their .gitattributes lines would not be exact.",
      `Rename each rule with ${PLAIN_PATH_HINT}, then run the command again.`,
      notPlain.map((path) => `not plain: ${path}`),
    );
  }
  for (const row of rows) {
    const format = row.rules as NonNullable<AgentRow["rules"]>;
    for (const rule of scoped)
      copies.set(nativeRulePath(rule, format), nativeRuleCopy(rule, format));
  }
  return copies;
}

/**
 * The entry pointers `rows` need: one per row with `entry.pointer`, in the
 * first file of its `entry.reads`, once per file. Throws an Error for a
 * `sentence` pointer, whose text no row of this version needs yet.
 */
function pointers(rows: readonly AgentRow[]): Pointer[] {
  const found = new Map<string, Pointer>();
  for (const row of rows) {
    const kind = row.entry.pointer;
    if (kind === undefined) continue;
    if (kind !== "import") {
      throw new Error(
        `The agent table's row ${row.id} asks for a ${kind} pointer, which this version of keelson cannot write.`,
      );
    }
    const path = row.entry.reads[0] as string;
    found.set(path, { path, line: IMPORT_POINTER });
  }
  return [...found.values()].sort((a, b) => byBytes(a.path, b.path));
}

/**
 * The MCP files for `rows`, each a row with `mcp` whose state gets MCP
 * config (C46): every row's own file, the file in its `mcp.path`, except
 * for a row that also reads another agent's file (`mcp.alsoReads`) that is
 * the own file of a row that reads nothing else: that row uses those files
 * and gets none of its own, so it reads each server once where it can.
 * One file is written once for all the rows that read it, in the shape the
 * rows that name it as theirs share, with the `type` one of them requires.
 * `duplicates` lists each row that reads two of the files written. Throws
 * an Error when the rows that name one file give it different formats,
 * keys, commands, environment forms or types, which the agent table must
 * not do.
 */
export function mcpFiles(rows: readonly AgentRow[]): {
  files: McpFile[];
  duplicates: string[];
} {
  const owners = new Map<string, AgentRow[]>();
  const own = (row: AgentRow): void => {
    const path = (row.mcp as McpRow).path;
    owners.set(path, [...(owners.get(path) ?? []), row]);
  };
  const fixed = rows.filter((row) => row.mcp?.alsoReads === undefined);
  for (const row of fixed) own(row);
  const required = new Set(owners.keys());
  const readers = new Map<string, string[]>();
  const reads = (path: string, row: AgentRow): void => {
    readers.set(path, [...(readers.get(path) ?? []), row.id]);
  };
  const duplicates: string[] = [];
  for (const row of rows) {
    const mcp = row.mcp as McpRow;
    if (mcp.alsoReads === undefined) {
      reads(mcp.path, row);
      continue;
    }
    const shared = mcp.alsoReads.filter((path) => required.has(path));
    if (shared.length === 0) {
      own(row);
      reads(mcp.path, row);
    } else {
      for (const path of shared) reads(path, row);
      if (shared.length > 1) duplicates.push(row.id);
    }
  }
  const files = [...owners]
    .map(([path, named]): McpFile => {
      const first = named[0] as AgentRow;
      const shape = first.mcp as McpRow;
      for (const row of named) {
        const other = row.mcp as McpRow;
        const same =
          other.format === shape.format &&
          other.alternative === shape.alternative &&
          JSON.stringify(other.key) === JSON.stringify(shape.key) &&
          other.entry.command === shape.entry.command &&
          JSON.stringify(other.entry.env) === JSON.stringify(shape.entry.env);
        if (!same) {
          throw new Error(
            `The agent table's rows ${first.id} and ${row.id} write ${path} in different shapes.`,
          );
        }
      }
      const types = [
        ...new Set(
          named
            .map((row) => row.mcp?.entry.type)
            .filter((t) => t !== undefined),
        ),
      ];
      if (types.length > 1) {
        throw new Error(
          `The agent table's rows for ${path} require different types: ${types.join(", ")}.`,
        );
      }
      return {
        path,
        ...(shape.alternative === undefined
          ? {}
          : { alternative: shape.alternative }),
        format: shape.format,
        keys: shape.key,
        entry: {
          ...shape.entry,
          ...(types[0] === undefined ? {} : { type: types[0] }),
        },
        agents: readers.get(path) ?? [],
      };
    })
    .sort((a, b) => byBytes(a.path, b.path));
  return { files, duplicates };
}

/**
 * The adapter files for the agents `rows`, rows of `table`, from
 * `canonical`, each kind for the rows whose state gets it.
 */
export function planAdapters(
  rows: readonly AgentRow[],
  table: AgentTable,
  canonical: Canonical,
): Adapters {
  const skillRows = rows.filter((row) =>
    KIND_STATES["skills-copy"].includes(row.state),
  );
  const folders = skillFolders(skillRows, table);
  const copies = skillCopies(folders, canonical);
  const ruleRows = ruleCopyRows(rows);
  const rules = ruleCopies(ruleRows, canonical.rules);
  const mcp = mcpFiles(
    rows.filter(
      (row) =>
        row.mcp !== undefined && KIND_STATES["mcp-config"].includes(row.state),
    ),
  );
  const hooks = planHooks(
    rows.filter(
      (row) =>
        row.hooks !== undefined &&
        KIND_STATES["hook-config"].includes(row.state),
    ),
    canonical.hookEvents,
  );
  const files = new Map(
    [...copies, ...rules, ...hooks.generated].sort(([a], [b]) => byBytes(a, b)),
  );
  return {
    skillFolders: folders,
    files,
    pointers: pointers(
      rows.filter((row) => KIND_STATES["entry-pointer"].includes(row.state)),
    ),
    nativeRules: ruleRows.map((row) => row.id),
    ownedFolders: folders.filter((folder) => folder !== SKILLS_FOLDER),
    duplicates: duplicateRisks(skillRows, folders),
    mcp: mcp.files,
    mcpDuplicates: mcp.duplicates,
    hooks: hooks.files,
    hookEvents: hooks.events,
  };
}
