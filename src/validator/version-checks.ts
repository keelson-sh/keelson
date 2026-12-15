// The version checks of a source's CI (docs/spec/validator.md#versions,
// ADR 0018, ADR 0048): each pack and bundle at the commit being released is
// compared with the tag of its own version, or else with its highest tagged
// version below that, using the mechanical rows of
// docs/spec/pack-format.md#version-numbers.

import { isDeepStrictEqual } from "node:util";
import type { Bundle } from "../formats/bundle.ts";
import type { Manifest } from "../formats/manifest.ts";
import { compareVersions, majorOf } from "../formats/semver.ts";
import { hashFiles } from "../hash/content-hash.ts";
import type { Finding } from "./finding.ts";
import { installedFiles } from "./listed-files.ts";
import type { LoadedDocument, LoadedPack, Target } from "./load.ts";

/** One version tag of a pack or bundle, with the commit it points at. */
export interface TaggedVersion {
  readonly version: string;
  readonly commit: string;
}

/**
 * The tag a manifest's `version` is compared with, among `tags`: the tag of
 * that very version (`same`), or else the one with the highest version
 * below it, by semantic version precedence. Undefined when neither exists.
 */
export function comparedTag(
  version: string,
  tags: readonly TaggedVersion[],
): { readonly tag: TaggedVersion; readonly same: boolean } | undefined {
  const same = tags.find((tag) => tag.version === version);
  if (same !== undefined) return { tag: same, same: true };
  const lower = tags
    .filter((tag) => compareVersions(tag.version, version) < 0)
    .sort((a, b) => compareVersions(b.version, a.version));
  const [highest] = lower;
  return highest === undefined ? undefined : { tag: highest, same: false };
}

/** A pack or bundle to tag at the commit being released. */
export interface Release {
  readonly kind: "pack" | "bundle";
  readonly name: string;
  readonly version: string;
}

export interface VersionCheck {
  /** Version-rule failures, all errors. */
  readonly findings: readonly Finding[];
  /** What to tag, packs first, each sorted by name. */
  readonly releases: readonly Release[];
}

function validManifest(pack: LoadedPack): Manifest | undefined {
  return pack.manifest.valid ? (pack.manifest.value as Manifest) : undefined;
}

function validBundle(document: LoadedDocument): Bundle | undefined {
  return document.valid ? (document.value as Bundle) : undefined;
}

function withoutVersion(value: Manifest | Bundle): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...value };
  delete copy.version;
  return copy;
}

/** The files a pack installs, by path inside the pack. */
function installed(pack: LoadedPack, manifest: Manifest): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const [path, file] of installedFiles(manifest, pack.files))
    files.set(path, file.bytes);
  return files;
}

/**
 * True when two copies of a pack have the same content (ADR 0048): the same
 * pack hash, over the files it installs, and the same manifest apart from
 * `version`, compared as parsed JSON.
 */
function samePack(
  a: { pack: LoadedPack; manifest: Manifest },
  b: { pack: LoadedPack; manifest: Manifest },
): boolean {
  const hash = (pack: LoadedPack, manifest: Manifest): string =>
    hashFiles(
      [...installed(pack, manifest)].map(([path, content]) => ({
        path,
        content,
      })),
    );
  return (
    hash(a.pack, a.manifest) === hash(b.pack, b.manifest) &&
    isDeepStrictEqual(withoutVersion(a.manifest), withoutVersion(b.manifest))
  );
}

/** The names `before` has and `after` lacks, in `before`'s order. */
function missing(
  before: readonly string[],
  after: readonly string[],
): string[] {
  return before.filter((name) => !after.includes(name));
}

/**
 * The changes from `before` to `after` that need a major version, by the
 * mechanical rows of docs/spec/pack-format.md#version-numbers: a skill,
 * rule, hook, check or MCP entry removed or renamed; a hook or MCP entry
 * added; an `auto` skill added or a `manual` skill made `auto`; an
 * installed file removed. A file is named only when the entry it belongs
 * to is not already named as removed. One phrase per change.
 */
export function packMajorChanges(
  before: { readonly pack: LoadedPack; readonly manifest: Manifest },
  after: { readonly pack: LoadedPack; readonly manifest: Manifest },
): string[] {
  const old = before.manifest;
  const now = after.manifest;
  const skills = (m: Manifest): string[] => (m.skills ?? []).map((s) => s.name);
  const hooks = (m: Manifest): string[] => (m.hooks ?? []).map((h) => h.id);
  const checks = (m: Manifest): string[] => (m.checks ?? []).map((c) => c.id);
  const mcp = (m: Manifest): string[] => (m.mcp ?? []).map((e) => e.name);

  const changes: string[] = [];
  const removedSkills = missing(skills(old), skills(now));
  const removedRules = missing(old.rules ?? [], now.rules ?? []);
  const removedHooks = missing(hooks(old), hooks(now));
  const removedChecks = missing(checks(old), checks(now));
  for (const name of removedSkills)
    changes.push(`the skill ${name} is removed`);
  for (const path of removedRules) changes.push(`the rule ${path} is removed`);
  for (const id of removedHooks) changes.push(`the hook ${id} is removed`);
  for (const id of removedChecks) changes.push(`the check ${id} is removed`);
  for (const name of missing(mcp(old), mcp(now)))
    changes.push(`the MCP entry ${name} is removed`);
  for (const id of missing(hooks(now), hooks(old)))
    changes.push(`the hook ${id} is added`);
  for (const name of missing(mcp(now), mcp(old)))
    changes.push(`the MCP entry ${name} is added`);
  for (const skill of now.skills ?? []) {
    if (skill.invocation !== "auto") continue;
    const was = (old.skills ?? []).find((s) => s.name === skill.name);
    if (was === undefined)
      changes.push(`the auto skill ${skill.name} is added`);
    else if (was.invocation === "manual")
      changes.push(`the skill ${skill.name} becomes auto`);
  }

  const named = new Set<string>([
    ...removedRules,
    ...(old.hooks ?? [])
      .filter((h) => removedHooks.includes(h.id))
      .map((h) => h.module),
    ...(old.checks ?? [])
      .filter((c) => removedChecks.includes(c.id))
      .map((c) => c.script),
  ]);
  const kept = installed(after.pack, now);
  for (const path of installed(before.pack, old).keys()) {
    if (kept.has(path) || named.has(path)) continue;
    const parts = path.split("/");
    if (parts[0] === "skills" && removedSkills.includes(parts[1] ?? ""))
      continue;
    changes.push(`the file ${path} is removed`);
  }
  return changes;
}

/**
 * The changes from `before` to `after` that need a major version: each pack
 * removed from the bundle, which also covers one swapped for another.
 */
export function bundleMajorChanges(before: Bundle, after: Bundle): string[] {
  return missing(before.packs, after.packs).map(
    (name) => `the pack ${name} is removed from the bundle`,
  );
}

/** The packs of `target` with a valid manifest, by name, first one kept. */
function packsByName(
  target: Target,
): Map<string, { pack: LoadedPack; manifest: Manifest }> {
  const packs = new Map<string, { pack: LoadedPack; manifest: Manifest }>();
  for (const pack of target.packs) {
    const manifest = validManifest(pack);
    if (manifest !== undefined && !packs.has(manifest.name))
      packs.set(manifest.name, { pack, manifest });
  }
  return packs;
}

/** The bundles of `target` with a valid bundle.json, by name, first one kept. */
function bundlesByName(
  target: Target,
): Map<string, { document: LoadedDocument; bundle: Bundle }> {
  const bundles = new Map<
    string,
    { document: LoadedDocument; bundle: Bundle }
  >();
  for (const { document } of target.bundles) {
    const bundle = validBundle(document);
    if (bundle !== undefined && !bundles.has(bundle.name))
      bundles.set(bundle.name, { document, bundle });
  }
  return bundles;
}

function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The commits {@link checkVersions} needs to read: for each pack and bundle
 * of `head`, the commit of its {@link comparedTag}.
 */
export function comparedCommits(
  head: Target,
  tags: ReadonlyMap<string, readonly TaggedVersion[]>,
): Set<string> {
  const commits = new Set<string>();
  const items = [
    ...[...packsByName(head)].map(
      ([name, { manifest }]) => [name, manifest.version] as const,
    ),
    ...[...bundlesByName(head)].map(
      ([name, { bundle }]) => [name, bundle.version] as const,
    ),
  ];
  for (const [name, version] of items) {
    const compared = comparedTag(version, tags.get(name) ?? []);
    if (compared !== undefined) commits.add(compared.tag.commit);
  }
  return commits;
}

/** How one pack or bundle compares with its tag. */
type Verdict =
  | { readonly kind: "tag" }
  | { readonly kind: "tagged" }
  | { readonly kind: "not-raised"; readonly tag: TaggedVersion }
  | {
      readonly kind: "major";
      readonly tag: TaggedVersion;
      readonly changes: readonly string[];
    };

/**
 * The verdict for a pack or bundle at `version` whose tags are `tags`.
 * `same(at)` says whether the content at the commit `at` equals HEAD's, and
 * `major(at)` gives the major-level changes since it; either is undefined
 * when that commit holds no readable pack or bundle of the name.
 */
function verdict(
  version: string,
  tags: readonly TaggedVersion[],
  same: (commit: string) => boolean | undefined,
  major: (commit: string) => readonly string[] | undefined,
): Verdict {
  const compared = comparedTag(version, tags);
  if (compared === undefined) return { kind: "tag" };
  const { tag } = compared;
  const unchanged = same(tag.commit) === true;
  if (compared.same)
    return unchanged ? { kind: "tagged" } : { kind: "not-raised", tag };
  if (unchanged || majorOf(version) > majorOf(tag.version))
    return { kind: "tag" };
  const changes = major(tag.commit) ?? [];
  return changes.length === 0
    ? { kind: "tag" }
    : { kind: "major", tag, changes };
}

/**
 * The version checks of `head`, the source at the commit being released,
 * against `tags`, each name's version tags, and `targets`, the source at
 * each commit of {@link comparedCommits} (undefined when that commit is not
 * a source). For each pack and bundle of `head`:
 * - with no tag of its version or below, its version is to be tagged;
 * - with a tag of its version, it is tagged already when the content is
 *   the same, and fails `version-not-raised` when it is not;
 * - otherwise it is compared with its highest lower tag: the same content
 *   (only the version raised) or a major bump is tagged, and a change that
 *   needs a major version without a major bump fails `major-not-raised`,
 *   naming each change.
 * A pack's content is its pack hash with its manifest apart from `version`;
 * a bundle's is its bundle.json apart from `version` (ADR 0048).
 */
export function checkVersions(
  head: Target,
  tags: ReadonlyMap<string, readonly TaggedVersion[]>,
  targets: ReadonlyMap<string, Target | undefined>,
): VersionCheck {
  const findings: Finding[] = [];
  const releases: Release[] = [];
  const report = (
    kind: "pack" | "bundle",
    name: string,
    version: string,
    document: LoadedDocument,
    result: Verdict,
  ): void => {
    if (result.kind === "tag") releases.push({ kind, name, version });
    if (result.kind === "tag" || result.kind === "tagged") return;
    const file = kind === "pack" ? "pack.json" : "bundle.json";
    const tagged = `keelson/${name}/v${result.tag.version}`;
    findings.push(
      result.kind === "not-raised"
        ? {
            rule: "version-not-raised",
            severity: "error",
            file: document.file,
            line: document.lineOf("/version"),
            message: `The ${kind} ${name} is at version ${version}, which the tag ${tagged} already names for other content.`,
            fix: `Raise the version in ${file}.`,
          }
        : {
            rule: "major-not-raised",
            severity: "error",
            file: document.file,
            line: document.lineOf("/version"),
            message: `The ${kind} ${name} goes from ${result.tag.version} (${tagged}) to ${version} with changes that need a major version: ${result.changes.join("; ")}.`,
            fix: `Raise the major version in ${file}.`,
          },
    );
  };

  for (const [name, now] of [...packsByName(head)].sort(([a], [b]) =>
    byName(a, b),
  )) {
    const at = (commit: string) => {
      const target = targets.get(commit);
      return target === undefined ? undefined : packsByName(target).get(name);
    };
    report(
      "pack",
      name,
      now.manifest.version,
      now.pack.manifest,
      verdict(
        now.manifest.version,
        tags.get(name) ?? [],
        (commit) => {
          const before = at(commit);
          return before === undefined ? undefined : samePack(before, now);
        },
        (commit) => {
          const before = at(commit);
          return before === undefined
            ? undefined
            : packMajorChanges(before, now);
        },
      ),
    );
  }
  for (const [name, now] of [...bundlesByName(head)].sort(([a], [b]) =>
    byName(a, b),
  )) {
    const at = (commit: string) => {
      const target = targets.get(commit);
      return target === undefined
        ? undefined
        : bundlesByName(target).get(name)?.bundle;
    };
    report(
      "bundle",
      name,
      now.bundle.version,
      now.document,
      verdict(
        now.bundle.version,
        tags.get(name) ?? [],
        (commit) => {
          const before = at(commit);
          return before === undefined
            ? undefined
            : isDeepStrictEqual(
                withoutVersion(before),
                withoutVersion(now.bundle),
              );
        },
        (commit) => {
          const before = at(commit);
          return before === undefined
            ? undefined
            : bundleMajorChanges(before, now.bundle);
        },
      ),
    );
  }
  return { findings, releases };
}
