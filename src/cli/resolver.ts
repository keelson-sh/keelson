// Resolving a pack: reading its manifest, version, commit and files from a
// source, apart from installing it (ADR 0038). Which resolver serves a source
// depends on its kind (docs/spec/sources-and-trust.md).

import type { Bundle } from "../formats/bundle.ts";
import type { Manifest } from "../formats/manifest.ts";
import { sourceKind } from "../formats/primitives.ts";
import type { Finding } from "../validator/index.ts";
import type { CommandIo } from "./command.ts";
import { gitResolver } from "./git-source.ts";
import { localResolver } from "./local-source.ts";

/** A source as the keelson file names it. */
export interface SourceRef {
  /** The short name, the namespace of its packs. */
  readonly name: string;
  /** The `sources` value: a git URL, or a folder path as given. */
  readonly location: string;
}

/** One version of a pack or bundle that a source offers. */
export interface SourceVersion {
  readonly version: string;
  /** The commit its tag points at; 40 zeros for a local folder. */
  readonly commit: string;
}

/** What a source offers, without reading any pack's files. */
export interface SourceListing {
  /** Each pack and bundle name, with its versions, newest first. */
  readonly versions: ReadonlyMap<string, readonly SourceVersion[]>;
  /**
   * Packs and bundles whose manifest or bundle.json cannot be read, so they
   * have no version, by name, with the findings that say why. Only a local
   * folder has them: a git source's versions come from its tags.
   */
  readonly unreadable: ReadonlyMap<string, readonly Finding[]>;
}

/** A pack read from a source, ready to install. */
export interface ResolvedPack {
  readonly manifest: Manifest;
  /**
   * The pack's folder in its source, relative to the source's root, with
   * `/`, such as `packs/tdd`, or `agents/packs/tdd` under the content root
   * `keelson-source.json` names. A patch for the source names its files
   * under it (ADR 0071).
   */
  readonly folder: string;
  /** The manifest's version. */
  readonly version: string;
  /** The commit the files were read at; 40 zeros for a local folder. */
  readonly commit: string;
  /**
   * The files the pack installs, by path inside the pack (such as
   * `skills/tdd/SKILL.md`), with their bytes exactly as the source holds them.
   * `pack.json`, `README.md` and `NOTICE.md` at the pack root are not in it.
   */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** The content hash of `files` (ADR 0035). */
  readonly hash: string;
  /**
   * The validator's findings for the pack. The caller decides what they
   * mean: an error stops a non-official install.
   */
  readonly findings: readonly Finding[];
}

/** A bundle read from a source. */
export interface ResolvedBundle {
  /** Its bundle.json: name, version, description and packs. */
  readonly bundle: Bundle;
  /** The bundle's version. */
  readonly version: string;
  /** The commit bundle.json was read at; 40 zeros for a local folder. */
  readonly commit: string;
}

/**
 * - `pack`: the name is a pack, read and validated;
 * - `invalid`: the name is a pack or bundle whose manifest or bundle.json
 *   cannot be read, with the findings that say why;
 * - `bundle`: the name is a bundle, read;
 * - `not-found`: the source has no pack or bundle of that name at that
 *   version.
 */
export type Resolution =
  | { readonly kind: "pack"; readonly pack: ResolvedPack }
  | { readonly kind: "invalid"; readonly findings: readonly Finding[] }
  | { readonly kind: "bundle"; readonly bundle: ResolvedBundle }
  | { readonly kind: "not-found" };

/** Reads packs and bundles from one kind of source. */
export interface Resolver {
  /**
   * What `source` offers: a git source's tags, listed once per resolver; a
   * local folder's packs and bundles, each at the one version the folder
   * holds. A source that cannot be read throws a CommandError.
   */
  list(source: SourceRef): Promise<SourceListing>;
  /**
   * Resolves the pack or bundle `name` (without namespace) at `version`, one
   * of the versions {@link list} gives; any other version is `not-found`. A
   * source that cannot be read throws a CommandError.
   */
  resolve(
    source: SourceRef,
    name: string,
    version: string,
  ): Promise<Resolution>;
}

/**
 * The resolver for `source`'s kind: a local folder is read by the
 * local-folder resolver, relative to `io.cwd`; a git URL, official or not,
 * by a new git resolver that runs git with `io.env`.
 */
export function resolverFor(source: SourceRef, io: CommandIo): Resolver {
  return sourceKind(source.location) === "local"
    ? localResolver(io.cwd)
    : gitResolver(io.env);
}
