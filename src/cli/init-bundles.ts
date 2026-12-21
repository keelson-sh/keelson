// Which bundles init installs (ADR 0096): core always, and the official
// catalog's other bundles the person ticks in a list, or names with
// `--bundles`. Nothing is ticked by default, so a run without questions
// installs core only.

import { CommandError, type CommandIo } from "./command.ts";
import { resolverFor, type Resolution, type SourceRef } from "./resolver.ts";
import { newestRelease } from "./versions.ts";

/** The namespace of the official catalog's packs and bundles. */
const OFFICIAL = "official";

/** The bundle init always installs, without its namespace. */
export const CORE_BUNDLE = "core";

/** A bundle of the official catalog, at its newest release. */
export interface CatalogBundle {
  /** Its name, without the namespace, such as `web-frontend`. */
  readonly name: string;
  readonly description: string;
  /** The packs it lists, without their namespace. */
  readonly packs: readonly string[];
  /** The technologies it is for; absent for a bundle any project can use. */
  readonly stack?: readonly string[];
}

/** How many names catalogBundles resolves at once. */
const AT_ONCE = 8;

/**
 * Every bundle `source` offers, at its newest version that is not a
 * pre-release, sorted by name. The names are resolved `AT_ONCE` at a time,
 * since a git source fetches each one. A name whose newest release cannot
 * be read, or that is a pack, is left out. Throws a CommandError when the
 * source cannot be listed.
 */
export async function catalogBundles(
  source: SourceRef,
  io: CommandIo,
): Promise<CatalogBundle[]> {
  const resolver = resolverFor(source, io);
  const listing = await resolver.list(source);
  const names = [...listing.versions.keys()].sort();
  const read = async (name: string): Promise<CatalogBundle | undefined> => {
    const newest = newestRelease(listing.versions.get(name) ?? []);
    if (newest === undefined) return undefined;
    let resolution: Resolution;
    try {
      resolution = await resolver.resolve(source, name, newest.version);
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      return undefined;
    }
    if (resolution.kind !== "bundle") return undefined;
    const { description, packs, stack } = resolution.bundle.bundle;
    return {
      name,
      description,
      packs,
      ...(stack === undefined ? {} : { stack }),
    };
  };
  const bundles: CatalogBundle[] = [];
  for (let i = 0; i < names.length; i += AT_ONCE) {
    for (const bundle of await Promise.all(
      names.slice(i, i + AT_ONCE).map(read),
    ))
      if (bundle !== undefined) bundles.push(bundle);
  }
  return bundles;
}

/**
 * The bundles named in a `--bundles` value, such as
 * `software-engineering,official/web-frontend`, without namespace or
 * repeats, in the order given. Throws a CommandError naming each name the
 * catalog's `bundles` do not have.
 */
export function namedBundles(
  value: string,
  bundles: readonly CatalogBundle[],
): string[] {
  const names = [
    ...new Set(
      value
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "")
        .map((name) =>
          name.startsWith(`${OFFICIAL}/`)
            ? name.slice(OFFICIAL.length + 1)
            : name,
        ),
    ),
  ];
  const known = bundles.map((bundle) => bundle.name);
  const unknown = names.filter((name) => !known.includes(name));
  if (unknown.length > 0)
    throw new CommandError(
      `The official catalog has no bundle named ${unknown.join(", ")}.`,
      `Give bundles the catalog has: ${known.join(", ")}.`,
    );
  return names;
}

/** How init chooses its bundles. */
export interface BundleChoice {
  /** `--core-only` was given. */
  readonly coreOnly: boolean;
  /** The `--bundles` value, when given. */
  readonly named: string | undefined;
  readonly interactive: boolean;
}

/**
 * The bundles init installs, namespaced, core first: core only with
 * `--core-only` or without a terminal; core and the bundles `--bundles`
 * names; otherwise core and the bundles the person ticks in a list of the
 * catalog's other bundles without a stack, none ticked at first. The
 * question names core's packs, which are always installed.
 */
export async function pickBundles(
  choice: BundleChoice,
  bundles: readonly CatalogBundle[],
  io: CommandIo,
): Promise<string[]> {
  const full = (names: readonly string[]): string[] => [
    `${OFFICIAL}/${CORE_BUNDLE}`,
    ...names
      .filter((name) => name !== CORE_BUNDLE)
      .map((name) => `${OFFICIAL}/${name}`),
  ];
  if (choice.coreOnly) return full([]);
  if (choice.named !== undefined)
    return full(namedBundles(choice.named, bundles));
  // A stack bundle waits for the stack: kickoff proposes it once the
  // stack is decided, and adopt finds it from the repository (ADR 0098).
  const others = bundles.filter(
    (bundle) => bundle.name !== CORE_BUNDLE && bundle.stack === undefined,
  );
  if (!choice.interactive || others.length === 0) return full([]);
  const core = bundles.find((bundle) => bundle.name === CORE_BUNDLE);
  const always =
    core === undefined
      ? "core is always installed."
      : `core is always installed: ${core.packs.join(", ")}.`;
  const picked = await io.multiselect(
    `Which other packs should keelson install? ${always}`,
    others.map((bundle) => ({
      value: bundle.name,
      label: bundle.name,
      hint: bundle.description,
    })),
  );
  return full(picked);
}
