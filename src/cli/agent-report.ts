// The agent report (docs/spec/adapters.md#reporting-what-an-agent-cannot-use):
// what each of the project's agents gets of the installed content, per
// content type, and the lockfile's `notInstalled`, its record. Computed
// from the rows, the adapter files the generic writer plans for them, and
// what is installed (C49).

import { Buffer } from "node:buffer";
import type { AgentRow, RowState } from "../formats/agent-table.ts";
import { HOOKS_FOLDER, LICENSES_FOLDER } from "../formats/install-paths.ts";
import type { LockedPack } from "../formats/lockfile.ts";
import type { HookEntry, McpEntry } from "../formats/manifest.ts";
import type { Adapters } from "./adapters.ts";

/**
 * One cell of the report:
 * - `ok`: installed for this agent;
 * - `index`: the agent gets rules through the entry file's rule index only;
 * - `none`: the agent has no such feature;
 * - `—`: keelson has no confirmed mapping for it: a seeded row, or, for
 *   hooks, an installed hook's event that the row does not map.
 */
export type ReportValue = "ok" | "index" | "none" | "—";

/** The content types the report has a column for, in column order. */
export type ReportType = "skills" | "rules" | "mcp" | "hooks";

export const REPORT_TYPES: readonly ReportType[] = [
  "skills",
  "rules",
  "mcp",
  "hooks",
];

/** Each column's heading. */
const HEADINGS: Readonly<Record<ReportType, string>> = {
  skills: "skills",
  rules: "rules",
  mcp: "MCP",
  hooks: "hooks",
};

/** One agent's line of the report. */
export interface AgentLine extends Readonly<Record<ReportType, ReportValue>> {
  readonly id: string;
  readonly state: RowState;
}

export interface AgentReport {
  /** One line per agent, in the keelson file's order. */
  readonly agents: readonly AgentLine[];
  /**
   * Per agent, the content types installed content has that the agent
   * does not get (a `none` or `—` cell), in column order; only agents with
   * one, keys sorted. The lockfile's `notInstalled`.
   */
  readonly notInstalled: Readonly<Record<string, readonly ReportType[]>>;
  /** Facts the report states in words, one sentence each. */
  readonly notes: readonly string[];
  /**
   * The agents whose row says they read hooks only from the user's own
   * config (ADR 0064): their `none` for hooks reads "no project hooks".
   */
  readonly userHooks: readonly string[];
}

/** What the installed content has, which decides what can be missing. */
export interface InstalledContent {
  /** True when a skill folder under `.agents/skills/` has a file. */
  readonly skills: boolean;
  /** True when `.agents/rules/` has a rule keelson can read. */
  readonly rules: boolean;
  /** Every installed pack. Its MCP entries and hooks count. */
  readonly packs: Readonly<Record<string, LockedPack>>;
  /** The project's own hooks and MCP entries, which count too (ADR 0065). */
  readonly project: ProjectContent;
}

/** The project's own hooks and MCP entries, from `.agents/project/`. */
export interface ProjectContent {
  readonly hooks: readonly HookEntry[];
  readonly mcp: readonly McpEntry[];
}

/** `a`, `a and b`, `a, b and c`; with `word` "or", `a, b or c`. */
export function listed(items: readonly string[], word = "and"): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1) as string}`;
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** The canonical events the hooks of `locked` are on. */
const eventsOf = (locked: LockedPack): string[] =>
  (locked.hooks ?? []).map((hook) => hook.event);

/**
 * The installed packs whose only content is hooks, sorted: each has hooks,
 * no MCP entries or checks, and installs no file outside its hook modules
 * and its license texts.
 */
function hookOnlyPacks(packs: Readonly<Record<string, LockedPack>>): string[] {
  return Object.entries(packs)
    .filter(
      ([, locked]) =>
        (locked.hooks ?? []).length > 0 &&
        locked.mcp === undefined &&
        locked.checks === undefined &&
        Object.keys(locked.files).every(
          (path) =>
            path.startsWith(`${HOOKS_FOLDER}/`) ||
            path.startsWith(`${LICENSES_FOLDER}/`),
        ),
    )
    .map(([name]) => name)
    .sort(byBytes);
}

/** True when the agent `id` gets a line for each of `events`. */
function gotLines(
  adapters: Adapters,
  id: string,
  events: readonly string[],
): boolean {
  const written: readonly string[] = adapters.hookEvents.get(id) ?? [];
  return events.every((event) => written.includes(event));
}

/**
 * One agent's cells (docs/spec/adapters.md#row-states): skills `ok` when
 * the agent reads a skills folder written, else `none`; rules `ok` when it
 * gets native rule copies, else `index`; MCP `ok` when it reads an MCP
 * file written, `—` for a seeded row and `none` for a row without MCP;
 * hooks `—` for a seeded row, `none` for a row without hooks, `ok` when the
 * agent gets a line for every event of `hookEvents`, the events installed
 * hooks are on, and `—` otherwise (ADR 0059).
 */
function lineOf(
  row: AgentRow,
  adapters: Adapters,
  hookEvents: readonly string[],
): AgentLine {
  const seeded = row.state === "seeded";
  const missing = (has: boolean): ReportValue => {
    if (seeded) return "—";
    return has ? "ok" : "none";
  };
  const mcp = adapters.mcp.some((file) => file.agents.includes(row.id));
  return {
    id: row.id,
    state: row.state,
    skills: row.skills.reads.some((folder) =>
      adapters.skillFolders.includes(folder),
    )
      ? "ok"
      : "none",
    rules: adapters.nativeRules.includes(row.id) ? "ok" : "index",
    mcp: mcp ? "ok" : missing(row.mcp !== undefined),
    hooks:
      seeded || row.hooks === undefined
        ? missing(row.hooks !== undefined)
        : gotLines(adapters, row.id, hookEvents)
          ? "ok"
          : "—",
  };
}

/** Where to report a problem with an agent's files or open a fix (ADR 0094). */
export const KEELSON_REPOSITORY_URL = "https://github.com/keelson-sh/keelson";

/**
 * The note naming the project's agents whose rows are not `verified`, so
 * keelson's files for them are not tested in a real session, with where to
 * report a problem (ADR 0094); undefined when every agent is verified.
 */
export function untestedNote(rows: readonly AgentRow[]): string | undefined {
  const untested = rows.filter((row) => row.state !== "verified");
  if (untested.length === 0) return undefined;
  return `keelson has not tested its files for ${listed(untested.map((row) => row.id))} in a real session yet: a checked agent's files follow its documentation, and a seeded agent's come from public agent lists. If something does not work for one, open an issue or a pull request at ${KEELSON_REPOSITORY_URL}.`;
}

/**
 * The agent report for `rows` and the `adapters` planned for them, given
 * what `installed` has. An agent's type is in `notInstalled` only when
 * installed content has that type (C49). The notes name the agents that
 * may load a skill twice (docs/spec/adapters.md#no-skill-loaded-twice),
 * each agent that reads the MCP servers from two files (C46), for each
 * installed pack whose only content is hooks, the agents that get no line
 * for one of its events, whose users it does not protect, and last the
 * agents not tested in a real session (untestedNote).
 */
export function agentReport(
  rows: readonly AgentRow[],
  adapters: Adapters,
  installed: InstalledContent,
): AgentReport {
  const hookEvents = [
    ...new Set([
      ...Object.values(installed.packs).flatMap(eventsOf),
      ...installed.project.hooks.map((hook) => hook.event),
    ]),
  ];
  const has: Readonly<Record<ReportType, boolean>> = {
    skills: installed.skills,
    rules: installed.rules,
    mcp:
      Object.values(installed.packs).some((pack) => pack.mcp !== undefined) ||
      installed.project.mcp.length > 0,
    hooks: hookEvents.length > 0,
  };
  const agents = rows.map((row) => lineOf(row, adapters, hookEvents));
  const notInstalled: Record<string, ReportType[]> = {};
  for (const line of [...agents].sort((a, b) => byBytes(a.id, b.id))) {
    const types = REPORT_TYPES.filter(
      (type) => has[type] && (line[type] === "none" || line[type] === "—"),
    );
    if (types.length > 0) notInstalled[line.id] = types;
  }

  const notes: string[] = [];
  if (adapters.duplicates.length > 0) {
    notes.push(
      `Skills are in ${listed(adapters.skillFolders.map((folder) => `${folder}/`))}, and it is not known whether each of these agents loads a skill found in more than one of them once or twice: ${adapters.duplicates.join(", ")}.`,
    );
  }
  for (const agent of adapters.mcpDuplicates) {
    const files = adapters.mcp
      .filter((file) => file.agents.includes(agent))
      .map((file) => file.path);
    notes.push(
      `${agent} reads the MCP servers from both ${listed(files)}, which keelson writes for other agents, so it may start each server twice.`,
    );
  }
  for (const pack of hookOnlyPacks(installed.packs)) {
    const events = eventsOf(installed.packs[pack] as LockedPack);
    const unprotected = rows
      .filter((row) => !gotLines(adapters, row.id, events))
      .map((row) => row.id);
    if (unprotected.length === 0) continue;
    notes.push(
      `${pack} holds only hooks, and ${listed(unprotected)} ${unprotected.length === 1 ? "gets" : "get"} no hook config for them, so users of ${unprotected.length === 1 ? "that agent are" : "those agents are"} not protected by it.`,
    );
  }
  const untested = untestedNote(rows);
  if (untested !== undefined) notes.push(untested);
  const userHooks = rows
    .filter((row) => row.userHooks === true)
    .map((row) => row.id);
  return { agents, notInstalled, notes, userHooks };
}

/**
 * The words after an agent's line, or none: what it lacks and why. With
 * `userHooks`, its `none` for hooks reads "no project hooks".
 */
function annotation(
  line: AgentLine,
  missing: readonly ReportType[] | undefined,
  userHooks: boolean,
): string | undefined {
  if (missing === undefined) return undefined;
  const parts: string[] = [];
  const none = missing.filter((type) => line[type] === "none");
  const projectHooks = userHooks && none.includes("hooks");
  const lacking = projectHooks ? none.filter((type) => type !== "hooks") : none;
  if (lacking.length > 0)
    parts.push(
      `no ${listed(
        lacking.map((type) => HEADINGS[type]),
        "or",
      )}`,
    );
  if (projectHooks) parts.push("no project hooks");
  if (line.state === "seeded") parts.push("seeded row: not installed");
  else if (missing.includes("hooks") && line.hooks === "—")
    parts.push("hook not installed");
  return parts.length === 0 ? undefined : parts.join("; ");
}

/**
 * The report as text lines, one table: a heading line, then one line per
 * agent with its cells, and `← ` with what it lacks when it has no such
 * feature, its row is seeded, or its row does not map an installed hook's
 * event (ADR 0024). With `options.state`, a column with each
 * row's state follows the agent's id; with `options.names`, a column with
 * each agent's name from it follows (ADR 0084). No lines when there is no
 * agent.
 */
export function formatReport(
  report: AgentReport,
  options: {
    readonly state?: boolean;
    readonly names?: Readonly<Record<string, string>>;
  } = {},
): string[] {
  if (report.agents.length === 0) return [];
  const { names } = options;
  const nameOf = (id: string): string => names?.[id] ?? "";
  const idWidth = Math.max(...report.agents.map((line) => line.id.length)) + 3;
  const stateWidth =
    Math.max(...report.agents.map((line) => line.state.length)) + 3;
  const nameWidth =
    Math.max(4, ...report.agents.map((line) => nameOf(line.id).length)) + 3;
  const width = 9;
  const row = (
    id: string,
    state: string,
    name: string,
    cells: readonly string[],
  ): string =>
    `${id.padEnd(idWidth)}${options.state === true ? state.padEnd(stateWidth) : ""}${names === undefined ? "" : name.padEnd(nameWidth)}${cells.map((cell) => cell.padEnd(width)).join("")}`;
  const lines = [
    row(
      "",
      "state",
      "name",
      REPORT_TYPES.map((type) => HEADINGS[type]),
    ).trimEnd(),
  ];
  for (const line of report.agents) {
    const words = annotation(
      line,
      report.notInstalled[line.id],
      report.userHooks.includes(line.id),
    );
    const text = row(
      line.id,
      line.state,
      nameOf(line.id),
      REPORT_TYPES.map((type) => line[type]),
    );
    lines.push(
      words === undefined ? text.trimEnd() : `${text} ← ${words}`.trimEnd(),
    );
  }
  return lines;
}

/** The report as `--json` data: the agents' lines and `notInstalled`. */
export function reportData(report: AgentReport): Record<string, unknown> {
  return { agents: report.agents, notInstalled: report.notInstalled };
}
