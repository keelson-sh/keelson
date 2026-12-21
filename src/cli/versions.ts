// Choosing among the versions a source offers
// (docs/spec/lockfile-and-updates.md#version-selection).

import { compareVersions, isPrerelease, lineOf } from "../formats/semver.ts";
import type { SourceVersion } from "./resolver.ts";

/** The versions sorted newest first, by semantic version precedence. */
export function newestFirst(
  versions: readonly SourceVersion[],
): SourceVersion[] {
  return [...versions].sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * The newest of `versions` that is not a pre-release, of any major, or
 * undefined when every one is a pre-release (docs/spec/cli.md#add).
 */
export function newestRelease(
  versions: readonly SourceVersion[],
): SourceVersion | undefined {
  return newestFirst(versions).find(({ version }) => !isPrerelease(version));
}

/** What a source offers an installed pack (docs/spec/lockfile-and-updates.md#version-selection). */
export interface UpdateChoice {
  /** The installed version as the source lists it; absent when it is gone. */
  readonly current?: SourceVersion;
  /** The newest newer version of the same major, not a pre-release. */
  readonly sameMajor?: SourceVersion;
  /**
   * The newest version of the newest major above the installed one, not a
   * pre-release: the one update asks about.
   */
  readonly major?: SourceVersion;
}

/**
 * The versions among `versions` that update considers for a pack installed
 * at `installed`. Pre-releases are never offered; a version is newer by
 * semantic version precedence, and a major version is one on a later
 * release line: a higher first number, or below 1.0.0 a higher second one
 * (lineOf, ADR 0097).
 */
export function updateChoice(
  installed: string,
  versions: readonly SourceVersion[],
): UpdateChoice {
  const current = versions.find(({ version }) => version === installed);
  const newer = newestFirst(versions).filter(
    ({ version }) =>
      !isPrerelease(version) && compareVersions(version, installed) > 0,
  );
  const line = lineOf(installed);
  const sameMajor = newer.find(({ version }) => lineOf(version) === line);
  const [newest] = newer;
  return {
    ...(current === undefined ? {} : { current }),
    ...(sameMajor === undefined ? {} : { sameMajor }),
    ...(newest === undefined || lineOf(newest.version) === line
      ? {}
      : { major: newest }),
  };
}
