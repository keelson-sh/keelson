// Choosing among the versions a source offers
// (docs/spec/lockfile-and-updates.md#version-selection).

import { compareVersions, isPrerelease } from "../formats/semver.ts";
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
