// Reading one source for browse (ADR 0100, ADR 0101): its catalog index and
// manifests at one commit, a git source's default branch or a local folder
// as it is, and its versions from its tags. Every string from the index or
// a manifest is cleaned, and an entry whose identifiers fail their
// patterns is left out with a note.

import { resolve } from "node:path";
import type { Bundle } from "../formats/bundle.ts";
import {
  catalogPackSchema,
  COMMIT_SHA1,
  listedSkillSchema,
  type CatalogPackEntry,
  type ListedSkill,
} from "../formats/catalog.ts";
import type { Manifest } from "../formats/manifest.ts";
import {
  NAME,
  RELATIVE_PATH,
  sourceKind,
  SPDX,
  type SourceKind,
} from "../formats/primitives.ts";
import { validate } from "../formats/schema.ts";
import type { LoadedDocument, Target } from "../validator/load.ts";
import { CommandError, type CommandIo } from "./command.ts";
import { fetchHead, gitResolver } from "./git-source.ts";
import { NO_COMMIT, openSourceFolder } from "./local-source.ts";
import { listTarget, openSource } from "./read-source.ts";
import type { SourceListing, SourceRef } from "./resolver.ts";
import {
  cleanText,
  DESCRIPTION_LIMIT,
  isSafeIdentifier,
} from "./untrusted-text.ts";
import { newestRelease } from "./versions.ts";

/** A source as browse shows it. */
export interface BrowseSource {
  readonly name: string;
  readonly location: string;
  readonly kind: SourceKind;
}

/** A pack of a source's index, with what its manifest and tags say. */
export interface IndexedPack {
  /** Its name without the namespace. */
  readonly name: string;
  readonly category: string;
  readonly roles: readonly string[];
  /** The index's language tags; absent when it gives none. */
  readonly languages?: readonly string[];
  /** True when its facts read `language.ui` or `language.prose`. */
  readonly projectLanguage: boolean;
  /** The manifest's description, cleaned. */
  readonly description: string;
  /** The bundles that list it, without their namespace. */
  readonly bundles: readonly string[];
  /** Its newest version that is not a pre-release; absent when none is tagged. */
  readonly version?: string;
}

/** An outside skill of the index, shown as a link. */
export interface IndexedLink {
  readonly name: string;
  /** The link to the skill's folder at its commit. */
  readonly url: string;
  readonly repository: string;
  readonly path: string;
  readonly commit: string;
  readonly license: string;
  readonly category: string;
  readonly roles: readonly string[];
  readonly description: string;
}

/** What browse read from one source with an index. */
export interface SourceIndex {
  readonly source: BrowseSource;
  /** Category name to its description, cleaned, in the index's order. */
  readonly categories: ReadonlyMap<string, string>;
  /** Role name to its description, cleaned, in the index's order. */
  readonly roles: ReadonlyMap<string, string>;
  /** By name. */
  readonly packs: readonly IndexedPack[];
  readonly listed: readonly IndexedLink[];
  /** One line per entry left out, and why. */
  readonly notes: readonly string[];
}

/** An `https` URL of plain characters, which a terminal shows as it is. */
const SAFE_URL =
  /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[A-Za-z0-9._~%!$&'()*+,;=:@-]*)*$/;

/** A path of plain characters, which a URL holds as it is. */
const SAFE_PATH = /^[A-Za-z0-9._~@+-]+(?:\/[A-Za-z0-9._~@+-]+)*$/;

/** The longest repository URL shown. */
const URL_LIMIT = 200;

/** The facts that make a pack write in the project's language (ADR 0100). */
const LANGUAGE_FACTS = ["language.ui", "language.prose"];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/**
 * The terms of a `categories` or `roles` object: each name that is a
 * plain name, with its description cleaned. A name that is not is left
 * out with a note.
 */
function readTerms(
  value: unknown,
  what: string,
  notes: string[],
): Map<string, string> {
  const terms = new Map<string, string>();
  if (!isObject(value)) return terms;
  for (const [name, description] of Object.entries(value)) {
    if (isSafeIdentifier(name, NAME) && typeof description === "string") {
      terms.set(name, cleanText(description, DESCRIPTION_LIMIT));
    } else {
      notes.push(
        `A ${what} of the index is left out: its name or description is not valid.`,
      );
    }
  }
  return terms;
}

/** Whether `entry` names a category and roles of the index. */
function knownTerms(
  entry: { readonly category: string; readonly roles: readonly string[] },
  categories: ReadonlyMap<string, string>,
  roles: ReadonlyMap<string, string>,
): boolean {
  return (
    categories.has(entry.category) &&
    entry.roles.every((role) => roles.has(role))
  );
}

/** `what`, with `name` after it when the name can be shown as it is. */
function entryName(what: string, name: unknown): string {
  return isSafeIdentifier(name, NAME) ? `${what} ${name}` : what;
}

/** The parts of an index browse can use, each entry checked on its own. */
interface IndexEntries {
  readonly categories: Map<string, string>;
  readonly roles: Map<string, string>;
  readonly packs: Map<string, CatalogPackEntry>;
  readonly listed: IndexedLink[];
}

/**
 * Reads the index `document` of the source `shown`. Throws a CommandError
 * when it is not a JSON object of format 1. Each pack entry and listed
 * skill that fails its schema, names an unknown category or role, or has
 * an identifier that fails its pattern is left out with a note.
 */
function readEntries(
  document: LoadedDocument,
  shown: string,
  notes: string[],
): IndexEntries {
  const value = document.value;
  if (!isObject(value) || value.schema !== 1) {
    throw new CommandError(
      `The catalog index of the source ${shown} cannot be read.`,
      "Update keelson and run the command again; if it still cannot be read, report it to the source.",
    );
  }
  const categories = readTerms(value.categories, "category", notes);
  const roles = readTerms(value.roles, "role", notes);
  const packs = new Map<string, CatalogPackEntry>();
  if (isObject(value.packs)) {
    for (const [name, entry] of Object.entries(value.packs)) {
      const ok =
        isSafeIdentifier(name, NAME) &&
        !validate(catalogPackSchema, entry, "catalog-index-field").some(
          (issue) => issue.severity === "error",
        ) &&
        knownTerms(entry as CatalogPackEntry, categories, roles);
      if (ok) packs.set(name, entry as CatalogPackEntry);
      else
        notes.push(
          `${entryName("The entry", name)} is left out: it is not valid.`,
        );
    }
  }
  const listed: IndexedLink[] = [];
  for (const entry of Array.isArray(value.listed) ? value.listed : []) {
    const link = listedLink(entry, categories, roles);
    if (link === undefined) {
      const name = isObject(entry) ? entry.name : undefined;
      notes.push(
        `${entryName("The outside skill", name)} is left out: it is not valid.`,
      );
    } else listed.push(link);
  }
  return { categories, roles, packs, listed: listed.sort(byName) };
}

/**
 * The outside skill `entry` as a link to its folder at its commit, or none
 * when it fails its schema, names an unknown category or role, or has a
 * name, URL, path, commit or licence that fails its pattern or would need
 * cleaning.
 */
function listedLink(
  entry: unknown,
  categories: ReadonlyMap<string, string>,
  roles: ReadonlyMap<string, string>,
): IndexedLink | undefined {
  const failed = validate(listedSkillSchema, entry, "catalog-index-field").some(
    (issue) => issue.severity === "error",
  );
  if (failed) return undefined;
  const skill = entry as ListedSkill;
  if (
    !isSafeIdentifier(skill.name, NAME) ||
    !isSafeIdentifier(skill.repository, SAFE_URL, URL_LIMIT) ||
    !isSafeIdentifier(skill.path, RELATIVE_PATH, URL_LIMIT) ||
    !isSafeIdentifier(skill.path, SAFE_PATH, URL_LIMIT) ||
    !isSafeIdentifier(skill.commit, COMMIT_SHA1) ||
    !isSafeIdentifier(skill.license, SPDX) ||
    !knownTerms(skill, categories, roles)
  )
    return undefined;
  const repository = skill.repository.replace(/\/+$/, "").replace(/\.git$/, "");
  return {
    name: skill.name,
    url: `${repository}/tree/${skill.commit}/${skill.path}`,
    repository: skill.repository,
    path: skill.path,
    commit: skill.commit,
    license: skill.license,
    category: skill.category,
    roles: skill.roles,
    description: cleanText(skill.description, DESCRIPTION_LIMIT),
  };
}

/**
 * The packs of `target` that the index lists, with their manifests'
 * descriptions and facts, the bundles at the same commit that list them,
 * and their newest released versions in `listing`. A pack whose manifest
 * cannot be read, or that the index has no entry for, is left out with a
 * note.
 */
function indexedPacks(
  target: Target,
  entries: ReadonlyMap<string, CatalogPackEntry>,
  listing: SourceListing,
  notes: string[],
): IndexedPack[] {
  const bundles = target.bundles
    .filter((bundle) => bundle.document.valid)
    .map((bundle) => bundle.document.value as Bundle);
  const packs: IndexedPack[] = [];
  for (const loaded of target.packs) {
    if (!loaded.manifest.valid) {
      notes.push(
        `The pack in packs/${loaded.folder} is left out: its manifest cannot be read.`,
      );
      continue;
    }
    const manifest = loaded.manifest.value as Manifest;
    const entry = entries.get(manifest.name);
    if (entry === undefined) {
      notes.push(
        `The pack ${manifest.name} is left out: the index has no valid entry for it.`,
      );
      continue;
    }
    const facts = [
      ...(manifest.facts?.requires ?? []),
      ...(manifest.facts?.reads ?? []),
    ];
    const version = newestRelease(
      listing.versions.get(manifest.name) ?? [],
    )?.version;
    packs.push({
      name: manifest.name,
      category: entry.category,
      roles: entry.roles,
      ...(entry.languages === undefined ? {} : { languages: entry.languages }),
      projectLanguage: LANGUAGE_FACTS.some((fact) => facts.includes(fact)),
      description: cleanText(manifest.description, DESCRIPTION_LIMIT),
      bundles: bundles
        .filter((bundle) => bundle.packs.includes(manifest.name))
        .map((bundle) => bundle.name)
        .sort(),
      ...(version === undefined ? {} : { version }),
    });
  }
  return packs.sort(byName);
}

/** The source's files and versions, before its index is read. */
interface ReadSource {
  readonly target: Target;
  readonly listing: SourceListing;
}

/**
 * A local folder as it is on disk, read relative to `cwd`; its versions
 * are the ones its manifests name, as add reads them.
 */
function readFolder(source: SourceRef, cwd: string): ReadSource {
  const target = openSourceFolder(
    resolve(cwd, source.location),
    source.location,
  );
  return { target, listing: listTarget(target, NO_COMMIT) };
}

/**
 * A git source's default branch, with one shallow fetch, and its versions
 * from its tags.
 */
async function readBranch(
  source: SourceRef,
  env: CommandIo["env"],
): Promise<ReadSource> {
  const [target, listing] = await Promise.all([
    fetchHead(env, source, (tree) =>
      openSource(
        tree,
        {
          root: `The default branch of the source ${source.name}`,
          sourceFile: `keelson-source.json of the source ${source.name}`,
        },
        "Ask the source's maintainers to keep packs/ and bundles/ on the default branch, as keelson-source.json says.",
      ),
    ),
    gitResolver(env).list(source),
  ]);
  return { target, listing };
}

/**
 * Reads the source `source` for browse: a local folder from disk relative
 * to `io.cwd`, any other from its default branch and its tags. Resolves to
 * `undefined` when the source has no catalog index. Throws a CommandError
 * when the source cannot be read or its index is not an object of format
 * 1.
 */
export async function readSourceIndex(
  source: SourceRef,
  io: CommandIo,
): Promise<SourceIndex | undefined> {
  const kind = sourceKind(source.location);
  const { target, listing } =
    kind === "local"
      ? readFolder(source, io.cwd)
      : await readBranch(source, io.env);
  if (target.catalog === undefined) return undefined;
  const notes: string[] = [];
  const entries = readEntries(target.catalog, source.name, notes);
  return {
    source: { name: source.name, location: source.location, kind },
    categories: entries.categories,
    roles: entries.roles,
    packs: indexedPacks(target, entries.packs, listing, notes),
    listed: kind === "official" ? entries.listed : [],
    notes: notes.map((note) => `${source.name}: ${note}`),
  };
}
