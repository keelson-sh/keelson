// The list command: `keelson list` (docs/spec/cli.md#list). It shows what is
// installed, the project-owned skills and rules beside it, and the
// repository's passive context cost (docs/spec/validator.md, "Size and
// context cost"). It never writes.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { KeelsonConfig } from "../formats/config.ts";
import { parseFrontmatter, type Frontmatter } from "../formats/frontmatter.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { sourceKind, type SourceKind } from "../formats/primitives.ts";
import {
  rulePassiveTokens,
  skillPassiveTokens,
} from "../validator/pack-checks.ts";
import type { Command, CommandIo } from "./command.ts";
import { isUnmodified } from "./fork-content.ts";
import { RULES_FOLDER, SKILLS_FOLDER } from "../formats/install-paths.ts";
import { ownersByPath, skillFolderOwners } from "../runner/installed-files.ts";
import { loadKeelsonFiles } from "./repository.ts";

interface PackRow {
  readonly name: string;
  readonly version: string;
  /** The pack's source; location and kind are null when the keelson file does not name it. */
  readonly source: {
    readonly name: string;
    readonly location: string | null;
    readonly kind: SourceKind | null;
  };
  /** True for a pack from a source that is not official. */
  readonly unverified: boolean;
  /** The bundle the pack came through, or null when it was added directly. */
  readonly via: string | null;
}

/** One `auto` skill or `always` rule, and the tokens it puts in every session. */
interface CostItem {
  readonly kind: "skill" | "rule";
  readonly name: string;
  readonly path: string;
  /** The pack that owns it, or null when it is project-owned. */
  readonly pack: string | null;
  readonly tokens: number;
}

interface Listing {
  readonly packs: readonly PackRow[];
  readonly bundles: readonly { name: string; version: string }[];
  readonly forks: readonly {
    name: string;
    from: string;
    version: string;
    /** True when its files still equal its base (ADR 0071). */
    unmodified: boolean;
  }[];
  readonly projectOwned: {
    readonly skills: readonly string[];
    readonly rules: readonly string[];
  };
  readonly passiveCost: {
    readonly items: readonly CostItem[];
    readonly total: number;
    /** Always true: token counts are estimated from bytes. */
    readonly estimate: true;
  };
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function packRows(
  config: KeelsonConfig | undefined,
  lockfile: Lockfile | undefined,
): PackRow[] {
  return Object.entries(lockfile?.packs ?? {})
    .sort(([a], [b]) => byName(a, b))
    .map(([name, locked]) => {
      const source = name.split("/")[0] as string;
      const location =
        config !== undefined && Object.hasOwn(config.sources, source)
          ? (config.sources[source] as string)
          : null;
      const kind = location === null ? null : sourceKind(location);
      return {
        name,
        version: locked.version,
        source: { name: source, location, kind },
        unverified: kind !== "official",
        via: locked.via ?? null,
      };
    });
}

/** The entries of `folder` under `root` that `keep` accepts, by name; none when it is missing. */
function entriesOf(
  root: string,
  folder: string,
  keep: (entry: { name: string; isDirectory(): boolean }) => boolean,
): string[] {
  const absolute = join(root, folder);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true })
    .filter(keep)
    .map((entry) => entry.name)
    .sort(byName);
}

/** The frontmatter of the Markdown file at `path`, or none when it is missing or broken. */
function frontmatterOf(
  root: string,
  path: string,
): { frontmatter: Frontmatter; bytes: Buffer } | undefined {
  const absolute = join(root, path);
  if (!existsSync(absolute)) return undefined;
  const bytes = readFileSync(absolute);
  const result = parseFrontmatter(bytes.toString("utf8"));
  return result.ok ? { frontmatter: result.frontmatter, bytes } : undefined;
}

/**
 * What the repository at `root` holds: installed packs, bundles and forks
 * from the lockfile; skill folders under `.agents/skills/` and `.md` rules
 * under `.agents/rules/` that no locked pack owns; and the passive cost of
 * every `auto` skill (no `disable-model-invocation: true` in its
 * `SKILL.md`) and every `always` rule, pack-owned and project-owned, as the
 * validator estimates it. A skill or rule whose frontmatter cannot be read
 * costs nothing, as in the validator.
 */
function listing(
  root: string,
  config: KeelsonConfig | undefined,
  lockfile: Lockfile | undefined,
): Listing {
  const packs = lockfile?.packs ?? {};
  const fileOwners = ownersByPath(packs);
  const folderOwners = skillFolderOwners(packs);
  const items: CostItem[] = [];
  const ownSkills: string[] = [];
  const ownRules: string[] = [];

  for (const name of entriesOf(root, SKILLS_FOLDER, (e) => e.isDirectory())) {
    const folder = `${SKILLS_FOLDER}/${name}`;
    const pack = folderOwners.get(folder) ?? null;
    if (pack === null) ownSkills.push(`${folder}/`);
    const path = `${folder}/SKILL.md`;
    const read = frontmatterOf(root, path);
    if (
      read === undefined ||
      read.frontmatter.data["disable-model-invocation"] === true
    )
      continue;
    const tokens = skillPassiveTokens(name, read.frontmatter);
    items.push({ kind: "skill", name, path, pack, tokens });
  }
  for (const file of entriesOf(
    root,
    RULES_FOLDER,
    (e) => !e.isDirectory() && e.name.endsWith(".md"),
  )) {
    const path = `${RULES_FOLDER}/${file}`;
    const pack = fileOwners.get(path) ?? null;
    if (pack === null) ownRules.push(path);
    const read = frontmatterOf(root, path);
    if (read?.frontmatter.data.always !== true) continue;
    const name = file.slice(0, -".md".length);
    const tokens = rulePassiveTokens(read.bytes);
    items.push({ kind: "rule", name, path, pack, tokens });
  }
  // Pack-owned first, by pack; then project-owned; skills before rules.
  items.sort(
    (a, b) =>
      Number(a.pack === null) - Number(b.pack === null) ||
      byName(a.pack ?? "", b.pack ?? "") ||
      Number(a.kind === "rule") - Number(b.kind === "rule") ||
      byName(a.path, b.path),
  );

  return {
    packs: packRows(config, lockfile),
    bundles: Object.entries(lockfile?.bundles ?? {})
      .sort(([a], [b]) => byName(a, b))
      .map(([name, bundle]) => ({ name, version: bundle.version })),
    forks: Object.entries(lockfile?.forks ?? {})
      .sort(([a], [b]) => byName(a, b))
      .map(([name, fork]) => ({
        name,
        from: fork.from,
        version: fork.version,
        unmodified: isUnmodified(root, name, fork),
      })),
    projectOwned: { skills: ownSkills, rules: ownRules },
    passiveCost: {
      items,
      total: items.reduce((sum, item) => sum + item.tokens, 0),
      estimate: true,
    },
  };
}

const KIND_LABELS: Readonly<Record<SourceKind, string>> = {
  official: "official",
  git: "git",
  local: "local folder",
};

/** Rows of cells as lines, each column padded to its widest cell. */
function table(rows: readonly (readonly string[])[]): string[] {
  const widths: number[] = [];
  for (const row of rows)
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, cell.length);
    });
  return rows.map((row) =>
    `  ${row
      .map((cell, i) =>
        i === row.length - 1 ? cell : cell.padEnd(widths[i] ?? 0),
      )
      .join("  ")}`.trimEnd(),
  );
}

/** The listing as text, one section per kind of content. */
function formatListing(list: Listing): string {
  const lines: string[] = [];
  if (list.packs.length === 0) {
    lines.push("No packs are installed.");
  } else {
    lines.push(
      "Packs:",
      ...table(
        list.packs.map((pack) => [
          pack.name,
          pack.version,
          pack.source.name,
          pack.source.location ?? "(not in the keelson file)",
          pack.source.kind === null ? "" : KIND_LABELS[pack.source.kind],
          pack.unverified ? "unverified" : "",
          pack.via === null ? "" : `through ${pack.via}`,
        ]),
      ),
    );
  }
  if (list.bundles.length > 0) {
    lines.push(
      "Bundles:",
      ...table(list.bundles.map((bundle) => [bundle.name, bundle.version])),
    );
  }
  if (list.forks.length > 0) {
    lines.push(
      "Forks:",
      ...table(
        list.forks.map((fork) => [
          fork.name,
          `from ${fork.from} ${fork.version}${fork.unmodified ? ", unmodified" : ""}`,
        ]),
      ),
    );
  }
  const { skills, rules } = list.projectOwned;
  if (skills.length > 0)
    lines.push("Project-owned skills:", ...skills.map((path) => `  ${path}`));
  if (rules.length > 0)
    lines.push("Project-owned rules:", ...rules.map((path) => `  ${path}`));
  const { items, total } = list.passiveCost;
  if (items.length > 0) {
    lines.push(
      "Passive context cost, in tokens in every session (estimate):",
      ...table([
        ...items.map((item) => [
          item.pack ?? "project-owned",
          `${item.kind} ${item.name}`,
          String(item.tokens).padStart(String(total).length),
        ]),
        ["Total", "", String(total)],
      ]),
      "Tokens are estimated from bytes, about 4 bytes per token, and the estimate is weaker for non-Latin text.",
    );
  }
  return `${lines.join("\n")}\n`;
}

/** Prints what is installed under `io.cwd`, as text or as one JSON document. */
function listRepository(json: boolean, io: CommandIo): number {
  const { config, lockfile } = loadKeelsonFiles(io.cwd);
  const list = listing(io.cwd, config, lockfile);
  io.out(json ? `${JSON.stringify(list, null, 2)}\n` : formatListing(list));
  return 0;
}

export const listCommand: Command = {
  name: "list",
  args: "",
  summary:
    "Show the installed packs, project-owned content and passive context cost.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson list: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return listRepository(globals.json, io);
  },
};
