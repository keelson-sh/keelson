// Updating subscribed bundles (docs/spec/lockfile-and-updates.md,
// "Version selection", "Bundles as subscriptions"): which version each
// bundle moves to, which of its packs are offered or no longer listed, and
// what the person answers about them. The update planner (updates.ts)
// installs, removes and records what is decided here.

import type { KeelsonConfig } from "../formats/config.ts";
import { forkOf, type LockedPack, type Lockfile } from "../formats/lockfile.ts";
import type { CommandIo } from "./command.ts";
import { packRemoval, type PackRemoval } from "./pack-folders.ts";
import type { PackReader } from "./pack-reader.ts";
import { updateChoice } from "./versions.ts";
import { CommandError } from "./command.ts";

/** One thing left undone for a pack or a bundle (docs/spec/cli.md#update). */
export interface LeftUndone {
  readonly code: UndoneCode;
  /** One sentence saying what was not done and why. */
  readonly message: string;
  /** One line per file, name or script it is about. */
  readonly details: readonly string[];
  /** One sentence saying the way out. */
  readonly fix: string;
  /**
   * For a yes to scripts: the unified diff of each script that needs it,
   * new or changed, as text (docs/spec/sources-and-trust.md#script-consent).
   */
  readonly diff?: string;
}

/**
 * Why something is left undone (docs/spec/cli.md#update):
 * - `major-version`: a newer major version was not accepted;
 * - `consent`: the new version needs a yes that was not asked for;
 * - `declined`: the person said no to a yes the new version needs, a
 *   decision that does not make the exit non-zero;
 * - `local-edit`, `name-collision`, `path-collision`: the install planner
 *   refused the pack, or a pack its new version requires; `local-edit`
 *   also refuses the removal of a pack with an edited file;
 * - `offered`: a pack a bundle newly lists, not installed without a yes;
 * - `dropped`: a pack that came through a bundle that no longer lists it,
 *   not removed or kept without a question;
 * - `required`: such a pack is not removed, because a pack that stays
 *   requires it.
 */
export type UndoneCode =
  | "major-version"
  | "consent"
  | "declined"
  | "local-edit"
  | "name-collision"
  | "path-collision"
  | "offered"
  | "dropped"
  | "required";

/** What update chose for one subscribed bundle. */
export interface BundleChoice {
  /** Its namespaced name, a key of the lockfile's `bundles`. */
  readonly name: string;
  readonly locked: { readonly version: string; readonly commit: string };
  /** True when the locked version is no longer offered by its source. */
  readonly missing: boolean;
  /** A newer major version that is not applied. */
  readonly major?: string;
  /** The version and commit the bundle moves to; absent when it stays. */
  readonly next?: { readonly version: string; readonly commit: string };
  /**
   * The packs the bundle lists, namespaced, at the version it ends at;
   * absent when that version is gone from its source.
   */
  readonly listed?: readonly string[];
}

/**
 * Chooses the version the bundle `name` moves to, as for a pack
 * (docs/spec/lockfile-and-updates.md#version-selection): the newest
 * same-major version that is not a pre-release, or the newest version of
 * the newest major when an interactive run says yes to it. Reads the
 * bundle at the version it ends at, for the packs it lists. Throws a
 * CommandError when the name is a pack at that version.
 */
export async function chooseBundle(
  name: string,
  input: { lockfile: Lockfile; interactive: boolean; io: CommandIo },
  reader: PackReader,
): Promise<BundleChoice> {
  const locked = input.lockfile.bundles?.[name] as BundleChoice["locked"];
  const { versions } = await reader.versions(name);
  const offered = updateChoice(locked.version, versions);
  const missing = offered.current === undefined;
  let version: string | undefined;
  let major: string | undefined;
  if (offered.major !== undefined) {
    const question = `Update the bundle ${name} from ${locked.version} to ${offered.major.version}, a new major version?`;
    if (input.interactive && (await input.io.ask(question)))
      version = offered.major.version;
    else major = offered.major.version;
  }
  version ??=
    offered.sameMajor?.version ?? (missing ? undefined : locked.version);
  const base = {
    name,
    locked,
    missing,
    ...(major === undefined ? {} : { major }),
  };
  if (version === undefined) return base;
  const item = await reader.resolve(name, version);
  if (item.type !== "bundle") {
    throw new CommandError(
      `${name} is locked as a bundle, but its source holds a pack of that name at ${version}.`,
      `Remove the bundle with keelson remove ${name}, then add what the source now holds.`,
    );
  }
  const namespace = name.split("/")[0] as string;
  const { bundle, commit } = item.bundle;
  return {
    ...base,
    ...(version === locked.version ? {} : { next: { version, commit } }),
    listed: bundle.packs.map((bare) => `${namespace}/${bare}`),
  };
}

/** What the person decided, or the run left, for one bundle's packs. */
export interface BundleDecisions {
  /** Packs the bundle newly lists that are not installed or declined. */
  readonly offered: readonly string[];
  /** Offered packs said yes to: to install through the bundle. */
  readonly accepted: readonly string[];
  /** Offered packs said no to: recorded under `declined`. */
  readonly declined: readonly string[];
  /** Packs that came through the bundle that it no longer lists. */
  readonly dropped: readonly string[];
  /** Dropped packs said yes to removing. */
  readonly remove: readonly string[];
  /** Dropped packs said no to removing: kept, as direct packs. */
  readonly keep: readonly string[];
  /** What a run without questions leaves undone. */
  readonly undone: readonly LeftUndone[];
}

/**
 * The decisions about `choice`'s packs (docs/spec/lockfile-and-updates.md#bundles-as-subscriptions).
 * Offered: each pack the bundle lists that is not installed, not declined
 * for it in the keelson file, and not offered by an earlier bundle
 * (`seen`). Dropped: each pack that came through the bundle that it no
 * longer lists. An interactive run asks about each, offered first; a run
 * without questions leaves each undone.
 */
export async function decideBundle(
  choice: BundleChoice,
  input: {
    config: KeelsonConfig;
    lockfile: Lockfile;
    interactive: boolean;
    io: CommandIo;
  },
  seen: Set<string>,
): Promise<BundleDecisions> {
  const { name, listed = [] } = choice;
  const declinedBefore = input.config.bundles?.[name]?.declined ?? [];
  const offered = listed.filter(
    (pack) =>
      input.lockfile.packs[pack] === undefined &&
      forkOf(input.lockfile, pack) === undefined &&
      !declinedBefore.includes(pack) &&
      !seen.has(pack),
  );
  for (const pack of offered) seen.add(pack);
  const dropped =
    choice.listed === undefined
      ? []
      : Object.entries(input.lockfile.packs)
          .filter(
            ([pack, entry]) => entry.via === name && !listed.includes(pack),
          )
          .map(([pack]) => pack)
          .sort();
  const again = `keelson update ${name}`;
  const decisions = {
    offered,
    accepted: [] as string[],
    declined: [] as string[],
    dropped,
    remove: [] as string[],
    keep: [] as string[],
    undone: [] as LeftUndone[],
  };
  for (const pack of offered) {
    if (!input.interactive) {
      decisions.undone.push({
        code: "offered",
        message: `${pack}, which the bundle now lists, is not installed without a yes.`,
        details: [],
        fix: `Run ${again} in a terminal, and answer yes to install it or no to decline it.`,
      });
    } else if (
      await input.io.ask(`Install ${pack}, which the bundle ${name} now lists?`)
    ) {
      decisions.accepted.push(pack);
    } else {
      decisions.declined.push(pack);
    }
  }
  for (const pack of dropped) {
    if (!input.interactive) {
      decisions.undone.push({
        code: "dropped",
        message: `${pack}, which came through the bundle, is no longer listed by it, and stays until you answer whether to remove it.`,
        details: [],
        fix: `Run ${again} in a terminal, and answer yes to remove it or no to keep it as a direct pack.`,
      });
    } else if (
      await input.io.ask(
        `Remove ${pack}, which the bundle ${name} no longer lists?`,
      )
    ) {
      decisions.remove.push(pack);
    } else {
      decisions.keep.push(pack);
    }
  }
  return decisions;
}

/** The removals that go ahead, and those refused, each with its bundle's item. */
export interface SettledRemovals {
  /** Each pack removed, with its removal. */
  readonly removed: ReadonlyMap<string, PackRemoval>;
  /** Each pack whose removal is refused, by name, with why. */
  readonly refused: ReadonlyMap<string, readonly LeftUndone[]>;
}

/**
 * Settles the removals of `candidates`, each dropped by the bundle in
 * `bundleOf` (docs/spec/cli.md#update): a pack is not removed when it has
 * an edited file, or when a pack of `after`, the installed packs once the
 * update applies, that is not removed requires it. Refusing one may refuse
 * another it requires, until none changes. A refused pack stays as it is.
 */
export function settleRemovals(
  root: string,
  candidates: readonly string[],
  before: Readonly<Record<string, LockedPack>>,
  after: Readonly<Record<string, LockedPack>>,
  bundleOf: ReadonlyMap<string, string>,
): SettledRemovals {
  const removals = new Map(
    candidates.map((name) => [
      name,
      packRemoval(root, name, before[name] as LockedPack),
    ]),
  );
  const removing = new Set(candidates);
  const refused = new Map<string, LeftUndone[]>();
  for (let changed = true; changed;) {
    changed = false;
    for (const name of [...removing]) {
      const removal = removals.get(name) as PackRemoval;
      const dependants = Object.entries(after)
        .filter(
          ([other, entry]) =>
            !removing.has(other) && entry.requires?.includes(name),
        )
        .map(([other]) => other)
        .sort();
      if (dependants.length === 0 && removal.edited.length === 0) continue;
      const again = `keelson update ${bundleOf.get(name) ?? ""}`;
      const items: LeftUndone[] = [];
      if (dependants.length > 0) {
        items.push({
          code: "required",
          message: `${name}, which the bundle no longer lists, is not removed, because packs that stay require it.`,
          details: dependants.map((other) => `required by ${other}`),
          fix: `Remove each pack that requires it first, then run ${again} again.`,
        });
      }
      if (removal.edited.length > 0) {
        items.push({
          code: "local-edit",
          message: `${name}, which the bundle no longer lists, is not removed, because files it installed were edited, and keelson never deletes an edit.`,
          details: removal.edited.map((path) => `edited: ${path}`),
          fix: `Restore each file, or delete the pack's files by hand, then run ${again} again.`,
        });
      }
      refused.set(name, items);
      removing.delete(name);
      changed = true;
    }
  }
  return {
    removed: new Map(
      [...removing].map((name) => [name, removals.get(name) as PackRemoval]),
    ),
    refused,
  };
}
