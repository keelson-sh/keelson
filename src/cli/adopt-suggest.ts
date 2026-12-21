// What adopt suggests and prints at the end (ADR 0068, D5 and D8): the
// packs whose `detect` matches the repository, at its root or in a
// workspace, from every source in the keelson file; the bundles that list
// one of them; the one line for each source that cannot be read; the CI
// step for verify; and the discover and find-packs suggestions when they
// can be acted on.

import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { KeelsonConfig } from "../formats/config.ts";
import { RULES_FOLDER, SKILLS_FOLDER } from "../formats/install-paths.ts";
import { RUNNER_PATH } from "../formats/keelson-files.ts";
import type { Manifest } from "../formats/manifest.ts";
import { CommandError, type CommandIo } from "./command.ts";
import {
  resolverFor,
  type Resolution,
  type SourceListing,
  type SourceRef,
} from "./resolver.ts";
import { newestRelease } from "./versions.ts";

/** A pack or bundle adopt suggests. */
export interface Suggested {
  /** Its namespaced name. */
  readonly name: string;
  readonly kind: "pack" | "bundle";
  /** The source it comes from. */
  readonly source: string;
  /**
   * For a pack, each file its `detect` found, as a path from the root, such
   * as `services/api/pyproject.toml`; for a bundle, each pack it lists
   * that is suggested.
   */
  readonly matched: readonly string[];
  /**
   * Each skill and rule name it shares with the project's own, such as
   * `skill review` (a bundle's are its packs').
   */
  readonly shared: readonly string[];
}

/** A source adopt could not read, with the reason. */
export interface Unreachable {
  readonly source: string;
  readonly reason: string;
}

/** What the sources offer the repository. */
export interface Suggestions {
  /** Bundles first, then packs, each group by source, then by name. */
  readonly suggested: readonly Suggested[];
  readonly unreachable: readonly Unreachable[];
  /** The namespaced name of each pack named `discover` the sources have. */
  readonly discover: readonly string[];
  /** The namespaced name of each pack named `find-packs` the sources have. */
  readonly findPacks: readonly string[];
}

/** What the suggestions are checked against. */
export interface SuggestContext {
  /** The repository root, absolute. */
  readonly root: string;
  /** The folders `detect` is checked in: the root (`""`) and each workspace. */
  readonly folders: readonly string[];
  /** The skill names the plan moves into `.agents/skills/`. */
  readonly moved: readonly string[];
  /** Packs and bundles the keelson file lists already; not suggested again. */
  readonly listed: ReadonlySet<string>;
}

/** Each file a pack's `detect` finds in `folders`, as a path from the root. */
export function detected(
  manifest: Manifest,
  root: string,
  folders: readonly string[],
): string[] {
  const found: string[] = [];
  for (const hint of manifest.detect ?? []) {
    for (const folder of folders) {
      for (const file of hint.anyFile) {
        const path = folder === "" ? file : `${folder}/${file}`;
        if (!found.includes(path) && existsSync(join(root, path)))
          found.push(path);
      }
    }
  }
  return found;
}

/** The skill and rule names of `manifest` the project already uses. */
function sharedNames(manifest: Manifest, context: SuggestContext): string[] {
  const shared: string[] = [];
  for (const skill of manifest.skills ?? []) {
    if (
      context.moved.includes(skill.name) ||
      existsSync(join(context.root, SKILLS_FOLDER, skill.name))
    )
      shared.push(`skill ${skill.name}`);
  }
  for (const rule of manifest.rules ?? []) {
    const name = rule.slice("rules/".length, -".md".length);
    if (existsSync(join(context.root, RULES_FOLDER, `${name}.md`)))
      shared.push(`rule ${name}`);
  }
  return shared;
}

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/**
 * Reads every source of `config` and suggests from it (D5): each pack, at
 * its newest version that is not a pre-release, whose `detect` finds a
 * file at the root or in a workspace; and each bundle that lists such a
 * pack. A source that cannot be listed is named with the reason, and
 * nothing is suggested from it; a pack or bundle that cannot be read, or
 * has only pre-release versions, is left out without a word. A name the
 * keelson file lists already is not suggested.
 */
export async function suggest(
  config: KeelsonConfig,
  context: SuggestContext,
  io: CommandIo,
): Promise<Suggestions> {
  const packs: Suggested[] = [];
  const bundles: Suggested[] = [];
  const unreachable: Unreachable[] = [];
  const discover: string[] = [];
  const findPacks: string[] = [];
  for (const [name, location] of Object.entries(config.sources)) {
    const source: SourceRef = { name, location };
    const resolver = resolverFor(source, io);
    let listing: SourceListing;
    try {
      listing = await resolver.list(source);
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      unreachable.push({ source: name, reason: error.message });
      continue;
    }
    if (listing.versions.has("discover")) discover.push(`${name}/discover`);
    if (listing.versions.has("find-packs"))
      findPacks.push(`${name}/find-packs`);
    const manifests = new Map<string, Manifest>();
    const lists = new Map<string, readonly string[]>();
    for (const [bare, versions] of [...listing.versions].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      const newest = newestRelease(versions);
      if (newest === undefined) continue;
      let resolution: Resolution;
      try {
        resolution = await resolver.resolve(source, bare, newest.version);
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
        continue;
      }
      if (resolution.kind === "pack")
        manifests.set(bare, resolution.pack.manifest);
      else if (resolution.kind === "bundle")
        lists.set(bare, resolution.bundle.bundle.packs);
    }
    const matching = new Set<string>();
    for (const [bare, manifest] of manifests) {
      const found = detected(manifest, context.root, context.folders);
      if (found.length === 0) continue;
      matching.add(bare);
      const full = `${name}/${bare}`;
      if (context.listed.has(full)) continue;
      packs.push({
        name: full,
        kind: "pack",
        source: name,
        matched: found,
        shared: sharedNames(manifest, context),
      });
    }
    for (const [bare, listed] of lists) {
      const full = `${name}/${bare}`;
      const matched = listed.filter((pack) => matching.has(pack));
      if (matched.length === 0 || context.listed.has(full)) continue;
      const shared = listed.flatMap((pack) => {
        const manifest = manifests.get(pack);
        return manifest === undefined ? [] : sharedNames(manifest, context);
      });
      bundles.push({
        name: full,
        kind: "bundle",
        source: name,
        matched: matched.map((pack) => `${name}/${pack}`),
        shared: [...new Set(shared)],
      });
    }
  }
  return {
    suggested: [...bundles.sort(byName), ...packs.sort(byName)],
    unreachable,
    discover,
    findPacks,
  };
}

/** One suggestion as a line, such as `acme/tools (pack; package.json)`. */
export function suggestionLine(item: Suggested): string {
  const why =
    item.kind === "bundle"
      ? `bundle of ${item.matched.join(", ")}, which match this repository`
      : `pack; found ${item.matched.join(", ")}`;
  const shared =
    item.shared.length === 0
      ? ""
      : `; shares ${item.shared.join(", ")} with your project`;
  return `${item.name} (${why}${shared})`;
}

/** The line for a source adopt could not read. */
export function unreachableLine(entry: Unreachable): string {
  return `${entry.reason} Adopt goes on without suggestions from ${entry.source}.`;
}

/**
 * The suggestions the person picks (D5): a list to tick from, each entry
 * named with why it is suggested; nothing ticked picks none (ADR 0092).
 */
export async function pickSuggestions(
  suggested: readonly Suggested[],
  io: CommandIo,
): Promise<Suggested[]> {
  if (suggested.length === 0) return [];
  const picked = new Set(
    await io.multiselect(
      "Suggested for this repository. Install which?",
      suggested.map((item) => ({
        value: item.name,
        label: suggestionLine(item),
      })),
    ),
  );
  return suggested.filter((item) => picked.has(item.name));
}

/** The skill names `skills-lock.json` lists, or none when it cannot be read. */
export function skillsLockNames(root: string): string[] {
  try {
    const parsed = JSON.parse(
      readFileSync(join(root, "skills-lock.json"), "utf8"),
    ) as unknown;
    const skills = (parsed as { skills?: unknown }).skills;
    if (typeof skills !== "object" || skills === null) return [];
    return Array.isArray(skills)
      ? skills
          .map((entry) => (entry as { name?: unknown }).name)
          .filter((name): name is string => typeof name === "string")
      : Object.keys(skills);
  } catch {
    return [];
  }
}

/** The CI step for verify, for one kind of CI (D8). */
export interface CiStep {
  readonly kind: "github" | "gitlab" | "plain";
  /** The lines to paste. */
  readonly lines: readonly string[];
}

/**
 * The CI step for verify and checks (D8): a GitHub Actions step when
 * `.github/workflows/` exists, the GitLab script lines when
 * `.gitlab-ci.yml` exists, both when both do, and otherwise the plain
 * commands. Adopt never writes a CI file.
 */
export function ciSteps(root: string): CiStep[] {
  const commands = ["verify", "checks"].map(
    (command) => `node ${RUNNER_PATH} ${command}`,
  );
  const steps: CiStep[] = [];
  let workflows: boolean;
  try {
    workflows = statSync(join(root, ".github/workflows")).isDirectory();
  } catch {
    workflows = false;
  }
  if (workflows)
    steps.push({
      kind: "github",
      lines: commands.map((command) => `- run: ${command}`),
    });
  if (existsSync(join(root, ".gitlab-ci.yml")))
    steps.push({
      kind: "gitlab",
      lines: commands.map((command) => `- ${command}`),
    });
  if (steps.length === 0) steps.push({ kind: "plain", lines: commands });
  return steps;
}

/** The CI steps as the lines adopt prints once it has written. */
export function ciLines(steps: readonly CiStep[]): string[] {
  const heading = {
    github: "Add these steps to a job in .github/workflows/ so CI runs verify:",
    gitlab: "Add these lines to your job's script: in .gitlab-ci.yml:",
    plain: "Run these commands in your CI:",
  };
  return steps.flatMap((step) => [
    heading[step.kind],
    ...step.lines.map((line) => `  ${line}`),
  ]);
}

/**
 * The line that suggests a skill's pack, when it can be acted on: `run`
 * when one of `names` is in the plan, `add` with the first of them when a
 * source has one, and nothing otherwise.
 */
function skillLine(
  names: readonly string[],
  installed: ReadonlySet<string>,
  run: string,
  add: (name: string) => string,
): string | undefined {
  if (names.some((name) => installed.has(name))) return run;
  const first = names[0];
  return first === undefined ? undefined : add(first);
}

/**
 * The discover suggestion, when it can be acted on: run the skill when a
 * pack named `discover` is in the plan, add it when a source has one, and
 * nothing otherwise (journey step 6).
 */
export function discoverLine(
  discover: readonly string[],
  installed: ReadonlySet<string>,
): string | undefined {
  return skillLine(
    discover,
    installed,
    "Run the discover skill in your agent: it reads the codebase and drafts rules for the conventions it finds.",
    (name) =>
      `Add ${name} with keelson add ${name}, then run its discover skill in your agent to draft rules for this codebase's conventions.`,
  );
}

/**
 * The find-packs suggestion, named as discover is (ADR 0102): run the skill
 * when a pack named `find-packs` is in the plan, add it when a source has
 * one, and nothing otherwise.
 */
export function findPacksLine(
  findPacks: readonly string[],
  installed: ReadonlySet<string>,
): string | undefined {
  return skillLine(
    findPacks,
    installed,
    "Run the find-packs skill in your agent to find more packs that fit this project, in your own words.",
    (name) =>
      `Add ${name} with keelson add ${name}, then run its find-packs skill in your agent to find more packs that fit this project.`,
  );
}
