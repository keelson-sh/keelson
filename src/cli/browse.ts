// The browse command: `keelson browse` (docs/spec/cli.md#browse, ADR 0101).
// It shows the packs the official catalog and local-folder sources offer,
// as a tree by category from their catalog indexes, with each pack's state
// in this repository and the command that adds it, and the official
// index's outside skills as links. It reads and prints; it never writes,
// plans or asks.

import type { KeelsonConfig } from "../formats/config.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { sourceKind } from "../formats/primitives.ts";
import { OFFICIAL_URL } from "./adopt.ts";
import {
  readSourceIndex,
  type BrowseSource,
  type IndexedLink,
  type IndexedPack,
  type SourceIndex,
} from "./browse-index.ts";
import { CommandError, type Command, type CommandIo } from "./command.ts";
import type { SourceRef } from "./resolver.ts";
import { loadKeelsonFiles } from "./repository.ts";

/** What the person asked to see. */
interface Filters {
  readonly category?: string;
  readonly role?: string;
  readonly language?: string;
}

/** A pack's state in this repository. */
type PackState = "installed" | "forked" | "declined" | "not-installed";

/** One pack as browse reports it. */
interface PackRow {
  /** With its namespace, such as `official/tdd`. */
  readonly name: string;
  readonly source: BrowseSource;
  /** True for a pack from a source that is not official. */
  readonly unverified: boolean;
  readonly category: string;
  readonly roles: readonly string[];
  readonly languages?: readonly string[];
  readonly projectLanguage?: true;
  readonly description: string;
  /** The bundles that list it, with their namespace. */
  readonly bundles: readonly string[];
  /** The newest tagged version that is not a pre-release; absent when none. */
  readonly version?: string;
  readonly state: PackState;
  /** For an installed pack: its version, and the bundle it came through or null. */
  readonly installed?: {
    readonly version: string;
    readonly via: string | null;
  };
  /** For a forked pack: the fork's name. */
  readonly fork?: string;
  /** For a declined pack: the bundles that declined it. */
  readonly declinedIn?: readonly string[];
  /**
   * The commands that add it, in order, for a pack that is released and
   * not installed or forked; `keelson source add` first when there is no
   * keelson file.
   */
  readonly commands?: readonly string[];
}

/** A source browse read no index from, with the reason. */
interface WithoutIndex {
  readonly source: BrowseSource;
  readonly reason: "not-read" | "no-index";
}

/** A source browse could not read. */
interface Unreachable {
  readonly source: string;
  readonly reason: string;
}

/** browse's report: the `--json` document. */
interface Report {
  readonly packs: readonly PackRow[];
  readonly listed: readonly IndexedLink[];
  readonly categories: readonly { name: string; description: string }[];
  readonly roles: readonly { name: string; description: string }[];
  readonly withoutIndex: readonly WithoutIndex[];
  readonly unreachable: readonly Unreachable[];
  readonly notes: readonly string[];
}

/**
 * The sources browse reads: the keelson file's, or the official catalog
 * when there is no keelson file.
 */
function sourcesOf(config: KeelsonConfig | undefined): SourceRef[] {
  if (config === undefined)
    return [{ name: "official", location: OFFICIAL_URL }];
  return Object.entries(config.sources).map(([name, location]) => ({
    name,
    location,
  }));
}

/** The pack `name`'s state, with what goes with it, from the keelson file and lockfile. */
function stateOf(
  name: string,
  config: KeelsonConfig | undefined,
  lockfile: Lockfile | undefined,
): Pick<PackRow, "state" | "installed" | "fork" | "declinedIn"> {
  const locked = lockfile?.packs[name];
  if (locked !== undefined)
    return {
      state: "installed",
      installed: { version: locked.version, via: locked.via ?? null },
    };
  const fork = Object.entries(lockfile?.forks ?? {}).find(
    ([, entry]) => entry.from === name,
  );
  if (fork !== undefined) return { state: "forked", fork: fork[0] };
  const declinedIn = Object.entries(config?.bundles ?? {})
    .filter(([, entry]) => entry.declined?.includes(name) === true)
    .map(([bundle]) => bundle)
    .sort();
  if (declinedIn.length > 0) return { state: "declined", declinedIn };
  return { state: "not-installed" };
}

/** The rows of one source's packs. */
function packRows(
  index: SourceIndex,
  config: KeelsonConfig | undefined,
  lockfile: Lockfile | undefined,
): PackRow[] {
  const { source } = index;
  return index.packs.map((pack: IndexedPack): PackRow => {
    const name = `${source.name}/${pack.name}`;
    const state = stateOf(name, config, lockfile);
    const addable =
      pack.version !== undefined &&
      (state.state === "not-installed" || state.state === "declined");
    return {
      name,
      source,
      unverified: source.kind !== "official",
      category: pack.category,
      roles: pack.roles,
      ...(pack.languages === undefined ? {} : { languages: pack.languages }),
      ...(pack.projectLanguage ? { projectLanguage: true as const } : {}),
      description: pack.description,
      bundles: pack.bundles.map((bundle) => `${source.name}/${bundle}`),
      ...(pack.version === undefined ? {} : { version: pack.version }),
      ...state,
      ...(addable
        ? {
            commands: [
              ...(config === undefined
                ? [`keelson source add ${source.name} ${source.location}`]
                : []),
              `keelson add ${name}`,
            ],
          }
        : {}),
    };
  });
}

/** Whether `tags` holds `wanted`, or a tag of it with a region such as `pt-BR` for `pt`. */
function hasLanguage(tags: readonly string[], wanted: string): boolean {
  const lower = wanted.toLowerCase();
  return tags.some((tag) => {
    const own = tag.toLowerCase();
    return own === lower || own.startsWith(`${lower}-`);
  });
}

/** Every term of `indexes`' `key` lists, the first description of each name kept. */
function terms(
  indexes: readonly SourceIndex[],
  key: "categories" | "roles",
): { name: string; description: string }[] {
  const merged = new Map<string, string>();
  for (const index of indexes)
    for (const [name, description] of index[key])
      if (!merged.has(name)) merged.set(name, description);
  return [...merged].map(([name, description]) => ({ name, description }));
}

/**
 * Throws a CommandError when `value`, a `--category` or `--role` value, is
 * not among `known`, naming the known ones.
 */
function checkTerm(
  value: string | undefined,
  known: readonly { name: string }[],
  what: "category" | "role",
): void {
  if (value === undefined || known.some((term) => term.name === value)) return;
  const names = known.map((term) => term.name);
  throw new CommandError(
    `The catalog index has no ${what} named ${value}.`,
    names.length === 0
      ? `No source read has a ${what}; run keelson browse without --${what}.`
      : `Give one of: ${names.join(", ")}.`,
  );
}

/** Whether `row` passes `filters`. */
function matches(
  row: {
    readonly category: string;
    readonly roles: readonly string[];
    readonly languages?: readonly string[];
    readonly projectLanguage?: true;
  },
  filters: Filters,
): boolean {
  if (filters.category !== undefined && row.category !== filters.category)
    return false;
  if (filters.role !== undefined && !row.roles.includes(filters.role))
    return false;
  if (filters.language === undefined) return true;
  return (
    row.projectLanguage === true ||
    hasLanguage(row.languages ?? [], filters.language)
  );
}

/** One source as text, such as `acme (https://git.example.com/acme.git)`. */
const sourceLine = (source: BrowseSource): string =>
  `${source.name} (${source.location})`;

/** The state of `row` as a sentence. */
function stateLine(row: PackRow): string {
  switch (row.state) {
    case "installed": {
      const { version, via } = row.installed as NonNullable<
        PackRow["installed"]
      >;
      return `Installed: ${version}${via === null ? "" : `, through ${via}`}.`;
    }
    case "forked":
      return `Forked as ${row.fork ?? ""}.`;
    case "declined":
      return `Declined in ${(row.declinedIn ?? []).join(", ")}.`;
    default:
      return "Not installed.";
  }
}

/** The lines for one pack. */
function packLines(row: PackRow): string[] {
  const label = [
    row.version ?? "not yet released",
    ...(row.unverified ? ["unverified"] : []),
  ].join(", ");
  const facts = [
    `Roles: ${row.roles.join(", ")}.`,
    ...(row.bundles.length === 0
      ? []
      : [`Bundles: ${row.bundles.join(", ")}.`]),
    ...(row.projectLanguage === true
      ? ["Writes in the project's language."]
      : []),
    ...(row.languages === undefined
      ? []
      : [`Languages: ${row.languages.join(", ")}.`]),
  ];
  const add =
    row.commands === undefined ? [] : [`Add it: ${row.commands.join(" && ")}`];
  return [
    `  ${row.name} (${label})`,
    `    ${row.description}`,
    `    ${facts.join(" ")}`,
    `    ${stateLine(row)}`,
    ...add.map((line) => `    ${line}`),
  ];
}

/** The report as text: the tree by category, the links, then the notes. */
function formatReport(report: Report): string {
  const lines: string[] = [];
  // Categories in the index's order, each with its packs by source and name.
  for (const { name, description } of report.categories) {
    const rows = report.packs.filter((row) => row.category === name);
    if (rows.length === 0) continue;
    if (lines.length > 0) lines.push("");
    lines.push(`${name}: ${description}`);
    for (const row of rows) lines.push(...packLines(row));
  }
  if (report.packs.length === 0) lines.push("No pack matches.");
  if (report.listed.length > 0) {
    lines.push("", "Outside skills, not installable with keelson:");
    for (const link of report.listed)
      lines.push(
        `  ${link.name} (${link.category}; ${link.license}): ${link.url}`,
        `    ${link.description}`,
        `    Roles: ${link.roles.join(", ")}.`,
      );
  }
  const plain = report.withoutIndex.filter(
    (entry) => entry.reason === "no-index",
  );
  const other = report.withoutIndex.filter(
    (entry) => entry.reason === "not-read",
  );
  const after = [
    ...plain.map(
      ({ source }) => `The source ${sourceLine(source)} has no catalog index.`,
    ),
    ...other.map(
      ({ source }) =>
        `The source ${sourceLine(source)} is not browsed: browse reads the official catalog and local folders only.`,
    ),
    ...report.unreachable.map(
      (entry) =>
        `${entry.reason} keelson browse goes on without ${entry.source}.`,
    ),
    ...report.notes,
  ];
  if (after.length > 0) lines.push("", ...after);
  return `${lines.join("\n")}\n`;
}

/**
 * Reads each source browse reads, in order, each one on its own: a source
 * that cannot be read is named in `unreachable`, and one browse does not
 * read, or that has no index, in `withoutIndex`.
 */
async function readSources(
  sources: readonly SourceRef[],
  io: CommandIo,
): Promise<{
  indexes: SourceIndex[];
  withoutIndex: WithoutIndex[];
  unreachable: Unreachable[];
}> {
  const indexes: SourceIndex[] = [];
  const withoutIndex: WithoutIndex[] = [];
  const unreachable: Unreachable[] = [];
  const read = await Promise.all(
    sources.map(async (source) => {
      const kind = sourceKind(source.location);
      if (kind === "git") return { source, kind, result: "not-read" as const };
      try {
        return { source, kind, result: await readSourceIndex(source, io) };
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
        return { source, kind, result: error };
      }
    }),
  );
  for (const { source, kind, result } of read) {
    const shown: BrowseSource = { ...source, kind };
    if (result === "not-read")
      withoutIndex.push({ source: shown, reason: "not-read" });
    else if (result === undefined)
      withoutIndex.push({ source: shown, reason: "no-index" });
    else if (result instanceof CommandError)
      unreachable.push({ source: source.name, reason: result.message });
    else indexes.push(result);
  }
  return { indexes, withoutIndex, unreachable };
}

/** Reads the sources and prints what they offer, as text or as one JSON document. */
async function browse(
  filters: Filters,
  json: boolean,
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = loadKeelsonFiles(io.cwd);
  const sources = sourcesOf(config);
  const browsed = sources.filter(
    (source) => sourceKind(source.location) !== "git",
  );
  if (io.terminal && browsed.length > 0)
    io.err(
      `Reading the catalog index of ${browsed.map((source) => source.name).join(", ")}…\n`,
    );
  const { indexes, withoutIndex, unreachable } = await readSources(sources, io);
  if (browsed.length > 0 && unreachable.length === browsed.length) {
    throw new CommandError(
      "No source can be read, so there is nothing to browse.",
      "Check that your git can read the sources and that each local folder is a source, then run the command again.",
      unreachable.map((entry) => `  ${entry.reason}`),
    );
  }
  const categories = terms(indexes, "categories");
  const roles = terms(indexes, "roles");
  checkTerm(filters.category, categories, "category");
  checkTerm(filters.role, roles, "role");
  const report: Report = {
    packs: indexes
      .flatMap((index) => packRows(index, config, lockfile))
      .filter((row) => matches(row, filters)),
    listed: indexes
      .flatMap((index) => index.listed)
      .filter((link) => matches(link, filters)),
    categories,
    roles,
    withoutIndex,
    unreachable,
    notes: indexes.flatMap((index) => index.notes),
  };
  io.out(json ? `${JSON.stringify(report, null, 2)}\n` : formatReport(report));
  return 0;
}

export const browseCommand: Command = {
  name: "browse",
  args: "",
  summary:
    "Show the packs the official catalog and local-folder sources offer, by category.",
  valueOptions: {
    category: {
      value: "<name>",
      description: "Show only the packs of this category.",
    },
    role: {
      value: "<name>",
      description: "Show only the packs for this role.",
    },
    language: {
      value: "<tag>",
      description:
        "Show only the packs for this language, and those that write in the project's language.",
    },
  },
  run({ args, values, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson browse: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return browse(
      {
        ...(values?.category === undefined
          ? {}
          : { category: values.category }),
        ...(values?.role === undefined ? {} : { role: values.role }),
        ...(values?.language === undefined
          ? {}
          : { language: values.language }),
      },
      globals.json,
      io,
    );
  },
};
