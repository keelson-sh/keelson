// The generic writer (docs/spec/adapters.md#the-generic-writer): turns the
// rows of the project's agents and the canonical content into adapter
// files. Each kind of adapter file is one function of the rows and the
// content, and states which row states get it
// (docs/spec/adapters.md#row-states). This version writes one kind, skill
// copies; the entry pointer, native rule copies, MCP and hook config plug in
// as more kinds.

import { Buffer } from "node:buffer";
import type { AgentRow, AgentTable, RowState } from "../formats/agent-table.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import { PLAIN_PATH, PLAIN_PATH_HINT } from "../formats/primitives.ts";
import { copyPath, SECOND_SKILLS_FOLDER } from "../formats/skill-copies.ts";
import { CommandError } from "./command.ts";

/** The content adapter files are made from, as it is once a plan is applied. */
export interface Canonical {
  /**
   * Every file inside a skill folder under `.agents/skills/`, pack-owned
   * and project-owned alike, by path (`.agents/skills/<name>/...`).
   */
  readonly skills: ReadonlyMap<string, Uint8Array>;
}

/** The adapter files for a project's agents. */
export interface Adapters {
  /** The skills folders written, `.agents/skills` first. */
  readonly skillFolders: readonly string[];
  /** Every adapter file, by path, sorted by path. */
  readonly files: ReadonlyMap<string, Uint8Array>;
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
}

/**
 * The row states that get each kind of adapter file
 * (docs/spec/adapters.md#row-states): skills and the entry pointer go to
 * every row; MCP config, hook config and native rule copies, which touch an
 * agent's own settings, only to `verified` and `checked` rows.
 */
const KIND_STATES: Readonly<Record<"skills-copy", readonly RowState[]>> = {
  "skills-copy": ["verified", "checked", "seeded"],
};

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
  const files = new Map([...copies].sort(([a], [b]) => byBytes(a, b)));
  return {
    skillFolders: folders,
    files,
    ownedFolders: folders.filter((folder) => folder !== SKILLS_FOLDER),
    duplicates: duplicateRisks(skillRows, folders),
  };
}
