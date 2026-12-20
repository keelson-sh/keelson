// What `keelson sync` and the runner's `sync` share about skill copies
// (docs/spec/adapters.md#skills-folders; ADR 0066): the agents' rows, the
// skills folders chosen for them, and the refusals and folder clean-up
// around the copies. The runner's verify uses the folder choice too, to
// find a project skill that has no copy.
//
// Bundled into the runner, so only `node:*` modules and APIs on the
// runner's Node floor are used (ADR 0031).

import { Buffer } from "node:buffer";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CommandError } from "../cli/command.ts";
import type { AgentRow } from "../formats/agent-table.ts";
import tableJson from "../formats/agent-table.json" with { type: "json" };
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import type { LockedPack } from "../formats/lockfile.ts";
import { PLAIN_PATH, PLAIN_PATH_HINT } from "../formats/primitives.ts";
import { SECOND_SKILLS_FOLDER } from "../formats/skill-copies.ts";
import { closestIds, KNOWN_AGENTS_COMMAND } from "./agent-ids.ts";
import { filesUnder, skillFolderOwners } from "./installed-files.ts";

/** The part of an agent row the skills folders are chosen from. */
export type SkillRow = Pick<AgentRow, "id" | "skills">;

/** The rows of an agent table, or of the runner's slice of one. */
export interface Rows<Row extends Pick<AgentRow, "id">> {
  readonly agents: readonly Row[];
}

/**
 * The shipped agent table's rows, as far as the skills folders need them.
 * The runner bundle holds only this slice of the table.
 */
export const SKILL_ROWS = tableJson as unknown as Rows<SkillRow>;

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** The detail line for the unknown agent `id`, with its closest known ids. */
function unknownLine(id: string, known: readonly string[]): string {
  const close = closestIds(id, known);
  return close.length === 0
    ? `unknown agent: ${id}`
    : `unknown agent: ${id}, closest known: ${close.join(", ")}`;
}

/**
 * The rows of the agents `ids`, in that order. Throws a CommandError naming
 * each id the table has no row for, with its closest known ids, and
 * pointing to `keelson agents known` (ADR 0083).
 */
export function agentRows<Row extends Pick<AgentRow, "id">>(
  ids: readonly string[],
  table: Rows<Row>,
): Row[] {
  const known = table.agents.map((row) => row.id);
  const unknown = ids.filter((id) => !known.includes(id));
  if (unknown.length > 0) {
    throw new CommandError(
      "The keelson file lists agents that keelson's agent table does not know, so keelson cannot write their adapter files.",
      `Correct the agents in the keelson file; ${KNOWN_AGENTS_COMMAND} lists every known id.`,
      unknown.map((id) => unknownLine(id, known)),
    );
  }
  return ids.map((id) => table.agents.find((row) => row.id === id) as Row);
}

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
  rows: readonly SkillRow[],
  table: Rows<SkillRow>,
): string[] {
  const folders = [SKILLS_FOLDER];
  for (;;) {
    const uncovered = rows.filter(
      (row) => !row.skills.reads.some((folder) => folders.includes(folder)),
    );
    if (uncovered.length === 0) return folders;
    const readers = (folder: string, among: readonly SkillRow[]): number =>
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
 * Throws a CommandError naming each of `paths`, files of skills copied to
 * the second skills folders `second`, whose path is not plain (ADR 0042),
 * because its `.gitattributes` line would not be exact.
 */
export function refuseNotPlain(
  second: readonly string[],
  paths: Iterable<string>,
): void {
  const notPlain = [...paths]
    .filter((path) => !PLAIN_PATH.test(path))
    .sort(byBytes);
  if (notPlain.length === 0) return;
  throw new CommandError(
    `Skills keelson copies to ${second.join(", ")} hold files whose paths are not plain, so their .gitattributes lines would not be exact.`,
    `Rename each file or folder with ${PLAIN_PATH_HINT}, then run the command again.`,
    notPlain.map((path) => `not plain: ${path}`),
  );
}

/**
 * Throws a CommandError naming every file under `folders` that `previous`
 * (the lockfile's earlier `adapters`) does not list: keelson did not write
 * it, so it never replaces or deletes it.
 */
export function refuseForeignFiles(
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
export function emptiedFolders(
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
 * The second skills folders the agents `ids` need, chosen from the
 * shipped agent table as `keelson sync` chooses them: every folder of
 * {@link skillFolders} but `.agents/skills`. Every row state gets skill
 * copies (docs/spec/adapters.md#row-states). Throws a CommandError when an
 * agent is not in the table.
 */
export function secondSkillFolders(ids: readonly string[]): string[] {
  return skillFolders(agentRows(ids, SKILL_ROWS), SKILL_ROWS).filter(
    (folder) => folder !== SKILLS_FOLDER,
  );
}

/**
 * Every file of a project-owned skill under `root`: each file inside a
 * skill folder under `.agents/skills/` that no pack of `packs` (a
 * lockfile's `packs`) owns, sorted by the bytes of its path.
 */
export function projectSkillFiles(
  root: string,
  packs: Readonly<Record<string, LockedPack>>,
): string[] {
  const packOwned = skillFolderOwners(packs);
  return filesUnder(root, SKILLS_FOLDER)
    .filter((path) => path.split("/").length >= 4)
    .filter((path) => !packOwned.has(path.split("/").slice(0, 3).join("/")))
    .sort(byBytes);
}
