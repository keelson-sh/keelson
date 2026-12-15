// Reading the packs one add installs (docs/spec/cli.md#add): each from the
// source its namespace names in the keelson file, at the version add picks.
// Each source is listed once per add, and a git source is checked for moved
// tags when it is listed (docs/spec/lockfile-and-updates.md#conflicts).

import type { KeelsonConfig } from "../formats/config.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { sourceKind, type SourceKind } from "../formats/primitives.ts";
import type { Finding } from "../validator/index.ts";
import { CommandError, type CommandIo } from "./command.ts";
import { checkMovedTags } from "./git-source.ts";
import { findingLine } from "./install-plan.ts";
import {
  resolverFor,
  type ResolvedPack,
  type Resolver,
  type SourceListing,
  type SourceRef,
  type SourceVersion,
} from "./resolver.ts";
import { newestRelease } from "./versions.ts";

/** A pack read for an add, with the kind of the source it came from. */
export interface ReadPack {
  readonly pack: ResolvedPack;
  readonly kind: SourceKind;
}

/** Reads packs for one add. */
export interface PackReader {
  /**
   * Reads the pack `name` (`<source>/<pack>`) at the version
   * {@link chooseVersion} picks for `wanted`. Throws a CommandError saying
   * why it cannot: no such source, a moved tag, a bundle, a manifest that
   * cannot be read, no such pack, or no version to install.
   */
  read(name: string, wanted?: string): Promise<ReadPack>;
}

interface OpenSource {
  readonly source: SourceRef;
  readonly resolver: Resolver;
  readonly listing: SourceListing;
}

/** The error for a pack or bundle whose manifest or bundle.json cannot be read. */
function unreadable(name: string, findings: readonly Finding[]): CommandError {
  return new CommandError(
    `The manifest of ${name} cannot be read.`,
    "Fix each error in the pack's source, then add the pack again.",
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
 * not a pre-release, of any major (docs/spec/cli.md#add). Throws a
 * CommandError when the source has no version `wanted`, or only pre-release
 * versions and none is named, listing the versions it has.
 */
function chooseVersion(
  name: string,
  versions: readonly SourceVersion[],
  wanted: string | undefined,
): SourceVersion {
  const listed = versions.map(({ version }) => `  ${version}`);
  if (wanted !== undefined) {
    const found = versions.find(({ version }) => version === wanted);
    if (found !== undefined) return found;
    throw new CommandError(
      `The source has no version ${wanted} of ${name}.`,
      `Name one of the versions it has, listed above, as in keelson add ${name}@${versions[0]?.version ?? ""}.`,
      listed,
    );
  }
  const newest = newestRelease(versions);
  if (newest !== undefined) return newest;
  throw new CommandError(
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

  return {
    async read(name, wanted) {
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
      const { source, resolver, listing } = await opening;
      const versions = listing.versions.get(bare);
      const findings = listing.unreadable.get(bare);
      if (versions === undefined && findings !== undefined) {
        throw unreadable(name, findings);
      }
      if (versions === undefined) throw notFound(namespace, bare);
      const chosen = chooseVersion(name, versions, wanted);
      const resolution = await resolver.resolve(source, bare, chosen.version);
      switch (resolution.kind) {
        case "pack":
          return { pack: resolution.pack, kind: sourceKind(location) };
        case "bundle":
          throw new CommandError(
            `${name} is a bundle, and this version of keelson cannot install bundles yet.`,
            "Add the bundle's packs one at a time; bundles arrive in a later version of keelson.",
          );
        case "invalid":
          throw unreadable(name, resolution.findings);
        case "not-found":
          throw notFound(namespace, bare);
      }
    },
  };
}
