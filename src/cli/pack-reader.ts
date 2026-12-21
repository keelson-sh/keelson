// Reading the packs one add or update installs (docs/spec/cli.md#add,
// docs/spec/cli.md#update): each from the source its namespace names in the
// keelson file, at the version the command picks. Each source is listed
// once per command, a git source is checked for moved tags when it is
// listed (docs/spec/lockfile-and-updates.md#conflicts), and each name is
// read at each version once. A name may be a pack or a bundle
// (docs/spec/pack-format.md#bundles).

import type { KeelsonConfig } from "../formats/config.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { sourceKind, type SourceKind } from "../formats/primitives.ts";
import type { Finding } from "../validator/index.ts";
import { CommandError, type CommandIo } from "./command.ts";
import { checkMovedTags } from "./git-source.ts";
import { findingLine } from "./install-plan.ts";
import {
  resolverFor,
  type Resolution,
  type ResolvedBundle,
  type ResolvedPack,
  type Resolver,
  type SourceListing,
  type SourceRef,
  type SourceVersion,
} from "./resolver.ts";
import { newestRelease } from "./versions.ts";

/** A pack read for an add or update, with the kind of the source it came from. */
export interface ReadPack {
  readonly pack: ResolvedPack;
  readonly kind: SourceKind;
}

/** A bundle read for an add or update, with the kind of the source it came from. */
export interface ReadBundle {
  readonly bundle: ResolvedBundle;
  readonly kind: SourceKind;
}

/** A name read from its source: a pack or a bundle. */
export type ReadItem =
  | ({ readonly type: "pack" } & ReadPack)
  | ({ readonly type: "bundle" } & ReadBundle);

/** The versions a source offers of one pack or bundle. */
export interface PackVersions {
  /** Newest first; none when the source has no pack of that name. */
  readonly versions: readonly SourceVersion[];
  readonly kind: SourceKind;
}

/** Reads packs for one add or update. */
export interface PackReader {
  /**
   * The versions the source of `name` (`<source>/<name>`) offers of it,
   * listing the source the first time. Throws a CommandError when the
   * keelson file has no such source, a tag moved, or the pack's manifest
   * or bundle's bundle.json cannot be read.
   */
  versions(name: string): Promise<PackVersions>;
  /**
   * Reads the pack or bundle `name` (`<source>/<name>`) at the version
   * {@link chooseVersion} picks for `wanted`. Throws a CommandError saying
   * why it cannot: no such source, a moved tag, a manifest or bundle.json
   * that cannot be read, no such pack or bundle, or no version to install.
   */
  resolve(name: string, wanted?: string): Promise<ReadItem>;
  /**
   * Reads the pack `name` as {@link resolve} does, and throws a
   * CommandError when the name is a bundle.
   */
  read(name: string, wanted?: string): Promise<ReadPack>;
}

interface OpenSource {
  readonly source: SourceRef;
  readonly resolver: Resolver;
  readonly listing: SourceListing;
}

/**
 * The error for a pack or bundle whose manifest or bundle.json cannot be
 * read. Its fix is one a consumer can act on: a newer keelson may read it,
 * and otherwise only the source can fix it (ADR 0103). The findings stay
 * listed for the pack's author.
 */
function unreadable(name: string, findings: readonly Finding[]): CommandError {
  return new CommandError(
    `The manifest of ${name} cannot be read.`,
    "Update keelson and run the command again; if it still cannot be read, report the errors above to the pack's source.",
    findings.map(findingLine),
  );
}

/** The error for a name the source has no pack or bundle of. */
function notFound(namespace: string, bare: string): CommandError {
  return new CommandError(
    `The source ${namespace} has no pack named ${bare}.`,
    "Check the pack's name in the source, then run the command again.",
  );
}

/**
 * The version of `name` to install among `versions`, newest first: `wanted`
 * when it is given, pre-release or not, otherwise the newest version that is
 * not a pre-release, of any major (docs/spec/cli.md#add); undefined when
 * none is named and every version is a pre-release. Throws a CommandError
 * when the source has no version `wanted`, listing the versions it has.
 */
function chooseVersion(
  name: string,
  versions: readonly SourceVersion[],
  wanted: string | undefined,
): SourceVersion | undefined {
  if (wanted === undefined) return newestRelease(versions);
  const found = versions.find(({ version }) => version === wanted);
  if (found !== undefined) return found;
  throw new CommandError(
    `The source has no version ${wanted} of ${name}.`,
    `Name one of the versions it has, listed above, as in keelson add ${name}@${versions[0]?.version ?? ""}.`,
    versions.map(({ version }) => `  ${version}`),
  );
}

/**
 * The refusal for `name` when every version of it is a pre-release and none
 * is named: a pack's pre-release is installed only when it is named, and a
 * bundle's never, because a bundle is followed at its newest version that
 * is not a pre-release (docs/spec/cli.md#add).
 */
function onlyPrereleases(
  name: string,
  versions: readonly SourceVersion[],
  bundle: boolean,
): CommandError {
  const listed = versions.map(({ version }) => `  ${version}`);
  if (bundle) {
    return new CommandError(
      `The bundle ${name} has only pre-release versions, and a bundle is followed only at versions that are not.`,
      "Add the bundle once its source releases a version that is not a pre-release, or add its packs one at a time.",
      listed,
    );
  }
  return new CommandError(
    `${name} has only pre-release versions, and add installs a pre-release only when it is named.`,
    `Name the version to install, as in keelson add ${name}@${versions[0]?.version ?? ""}.`,
    listed,
  );
}

/**
 * A reader over the sources `config` names. A source is listed the first
 * time one of its packs is read; for a git source, every tag of a version
 * `lockfile` records must then point at the recorded commit
 * (checkMovedTags). A source the keelson file does not name is refused with
 * the way to add it.
 */
export function packReader(
  config: KeelsonConfig,
  lockfile: Lockfile | undefined,
  io: CommandIo,
): PackReader {
  const opened = new Map<string, Promise<OpenSource>>();
  const resolved = new Map<string, Promise<Resolution>>();

  async function open(
    namespace: string,
    location: string,
  ): Promise<OpenSource> {
    const source = { name: namespace, location };
    const resolver = resolverFor(source, io);
    const listing = await resolver.list(source);
    if (sourceKind(location) !== "local") {
      checkMovedTags(source, listing, lockfile);
    }
    return { source, resolver, listing };
  }

  async function listed(name: string): Promise<{
    open: OpenSource;
    namespace: string;
    bare: string;
    versions: readonly SourceVersion[] | undefined;
  }> {
    const [namespace, bare] = name.split("/") as [string, string];
    const location = Object.hasOwn(config.sources, namespace)
      ? config.sources[namespace]
      : undefined;
    if (location === undefined) {
      throw new CommandError(
        `The keelson file has no source named "${namespace}".`,
        `Run keelson source add ${namespace} <path> first, then add the pack.`,
      );
    }
    let opening = opened.get(namespace);
    if (opening === undefined) {
      opening = open(namespace, location);
      opened.set(namespace, opening);
    }
    const source = await opening;
    const versions = source.listing.versions.get(bare);
    const findings = source.listing.unreadable.get(bare);
    if (versions === undefined && findings !== undefined) {
      throw unreadable(name, findings);
    }
    return { open: source, namespace, bare, versions };
  }

  /** Resolves `bare` at `version` from `source`, once per name and version. */
  function resolveOnce(
    source: OpenSource,
    bare: string,
    version: string,
  ): Promise<Resolution> {
    const key = `${source.source.name}/${bare}@${version}`;
    let resolving = resolved.get(key);
    if (resolving === undefined) {
      resolving = source.resolver.resolve(source.source, bare, version);
      resolved.set(key, resolving);
    }
    return resolving;
  }

  async function resolve(name: string, wanted?: string): Promise<ReadItem> {
    const found = await listed(name);
    const { namespace, bare, versions } = found;
    if (versions === undefined) throw notFound(namespace, bare);
    const kind = sourceKind(found.open.source.location);
    const chosen = chooseVersion(name, versions, wanted);
    const resolution = await resolveOnce(
      found.open,
      bare,
      chosen?.version ?? (versions[0] as SourceVersion).version,
    );
    if (chosen === undefined) {
      throw onlyPrereleases(name, versions, resolution.kind === "bundle");
    }
    switch (resolution.kind) {
      case "pack":
        return { type: "pack", pack: resolution.pack, kind };
      case "bundle":
        return { type: "bundle", bundle: resolution.bundle, kind };
      case "invalid":
        throw unreadable(name, resolution.findings);
      case "not-found":
        throw notFound(namespace, bare);
    }
  }

  return {
    async versions(name) {
      const { open: source, versions } = await listed(name);
      return {
        versions: versions ?? [],
        kind: sourceKind(source.source.location),
      };
    },
    resolve,
    async read(name, wanted) {
      const item = await resolve(name, wanted);
      if (item.type === "pack") return { pack: item.pack, kind: item.kind };
      throw new CommandError(
        `${name} is a bundle, where a pack is expected.`,
        "Check the name in the source: a pack's requires and a bundle's packs name only packs.",
      );
    },
  };
}
