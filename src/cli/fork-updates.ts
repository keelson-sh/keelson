// What update and outdated report about forks (ADR 0071): update leaves a
// fork alone, and says when the pack it came from has a newer version and
// when the fork is still unmodified. Neither changes the exit code.

import type { KeelsonConfig } from "../formats/config.ts";
import type { LockedFork, Lockfile } from "../formats/lockfile.ts";
import { compareVersions } from "../formats/semver.ts";
import { isUnmodified } from "./fork-content.ts";
import type { PackReader } from "./pack-reader.ts";
import { newestRelease } from "./versions.ts";

/** What update and outdated report for one fork. */
export interface ForkUpdate {
  /** The fork's name, without namespace. */
  readonly name: string;
  /** The pack it came from, `<source>/<name>`. */
  readonly from: string;
  /** Its base version. */
  readonly version: string;
  /**
   * The newest version of the pack it came from that is not a pre-release,
   * of any major, when it is newer than the base.
   */
  readonly newer?: string;
  /** True when the fork's files still have the content hash it recorded. */
  readonly unmodified: boolean;
}

/**
 * The report and the notes for each fork of `names` in `lockfile`, in that
 * order. Each fork's source, the namespace of its `from`, is listed through
 * `reader`, which never checks a fork's base tag for having moved, because
 * a fork is not locked. A source the keelson file does not name gives a note
 * instead of a newer version. With `named`, each fork also gets a note that
 * update leaves it alone.
 */
export async function forkUpdates(
  names: readonly string[],
  context: {
    readonly root: string;
    readonly config: KeelsonConfig;
    readonly lockfile: Lockfile;
    readonly reader: PackReader;
    readonly named: boolean;
  },
): Promise<{ forks: ForkUpdate[]; notes: string[] }> {
  const forks: ForkUpdate[] = [];
  const notes: string[] = [];
  for (const name of names) {
    const fork = context.lockfile.forks?.[name] as LockedFork;
    const { from, version } = fork;
    if (context.named) {
      notes.push(
        `${name} is a fork of ${from}, and its files are project-owned, so update leaves it alone.`,
      );
    }
    const namespace = from.split("/")[0] as string;
    let newer: string | undefined;
    if (Object.hasOwn(context.config.sources, namespace)) {
      const { versions } = await context.reader.versions(from);
      const newest = newestRelease(versions)?.version;
      if (newest !== undefined && compareVersions(newest, version) > 0) {
        newer = newest;
        notes.push(
          `The fork ${name} is based on ${from} ${version}, and ${newest} is available; keelson fork upstream ${name} prints what changed.`,
        );
      }
    } else {
      notes.push(
        `The source ${namespace} of the fork ${name} is not in the keelson file, so keelson cannot say whether ${from} has a newer version.`,
      );
    }
    const unmodified = isUnmodified(context.root, name, fork);
    if (unmodified) {
      notes.push(
        `The fork ${name} is unmodified: its files equal ${from} ${version}, so keelson add ${from} can install the pack again to get its updates.`,
      );
    }
    forks.push({
      name,
      from,
      version,
      ...(newer === undefined ? {} : { newer }),
      unmodified,
    });
  }
  return { forks, notes };
}
