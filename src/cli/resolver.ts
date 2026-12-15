// Resolving a pack: reading its manifest, version, commit and files from a
// source, apart from installing it (ADR 0038). Which resolver serves a source
// depends on its kind (docs/spec/sources-and-trust.md).

import type { Manifest } from "../formats/manifest.ts";
import { sourceKind } from "../formats/primitives.ts";
import type { Finding } from "../validator/index.ts";
import { CommandError, type CommandIo } from "./command.ts";
import { localResolver } from "./local-source.ts";

/** A source as the keelson file names it. */
export interface SourceRef {
  /** The short name, the namespace of its packs. */
  readonly name: string;
  /** The `sources` value: a git URL, or a folder path as given. */
  readonly location: string;
}

/** A pack read from a source, ready to install. */
export interface ResolvedPack {
  readonly manifest: Manifest;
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

/**
 * - `pack`: the name is a pack, read and validated;
 * - `invalid`: the name is a pack whose manifest cannot be read, with the
 *   findings that say why;
 * - `bundle`: the name is a bundle, not a pack;
 * - `not-found`: the source has no pack or bundle of that name.
 */
export type Resolution =
  | { readonly kind: "pack"; readonly pack: ResolvedPack }
  | { readonly kind: "invalid"; readonly findings: readonly Finding[] }
  | { readonly kind: "bundle" }
  | { readonly kind: "not-found" };

/** Reads packs from one kind of source. */
export interface Resolver {
  /**
   * Resolves the pack or bundle `name` (without namespace) in `source`. A
   * source that cannot be read throws a CommandError.
   */
  resolve(source: SourceRef, name: string): Promise<Resolution>;
}

/**
 * The resolver for `source`'s kind: a local folder is read by the
 * local-folder resolver, relative to `io.cwd`; a git URL, official or not,
 * by `io.gitResolver`. Without one, as in the CLI as shipped, a git URL
 * throws a CommandError that says git sources are not supported yet.
 */
export function resolverFor(source: SourceRef, io: CommandIo): Resolver {
  if (sourceKind(source.location) === "local") return localResolver(io.cwd);
  if (io.gitResolver !== undefined) return io.gitResolver;
  throw new CommandError(
    `The source ${source.name} is a git URL, and this version of keelson cannot read git sources yet.`,
    "Use a local folder source for now; git sources arrive in a later version of keelson.",
  );
}
