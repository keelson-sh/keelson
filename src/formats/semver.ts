// Version precedence, as Semantic Versioning 2.0.0 section 11 defines it.
// keelson compares versions to refuse a lockfile written by a newer CLI, and
// later to select pack versions (docs/spec/lockfile-and-updates.md).

import { SEMVER } from "./primitives.ts";

interface Parsed {
  readonly core: readonly bigint[];
  readonly prerelease: readonly string[];
}

function parse(version: string): Parsed {
  if (!SEMVER.test(version)) {
    throw new Error(`"${version}" is not a semantic version.`);
  }
  const withoutBuild = version.split("+")[0] as string;
  const dash = withoutBuild.indexOf("-");
  const core = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
  const prerelease = dash === -1 ? [] : withoutBuild.slice(dash + 1).split(".");
  return { core: core.split(".").map(BigInt), prerelease };
}

function compareIdentifiers(a: string, b: string): number {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);
  if (aNumeric && bNumeric) {
    const diff = BigInt(a) - BigInt(b);
    return diff === 0n ? 0 : diff < 0n ? -1 : 1;
  }
  if (aNumeric) return -1;
  if (bNumeric) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Compares two semantic versions. Returns a negative number when `a` has
 * lower precedence than `b`, a positive number when higher, and 0 when they
 * are equal; build metadata is ignored. Throws when either is not a semantic
 * version.
 */
export function compareVersions(a: string, b: string): number {
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = (left.core[i] as bigint) - (right.core[i] as bigint);
    if (diff !== 0n) return diff < 0n ? -1 : 1;
  }
  // A version without a pre-release is higher than one with a pre-release.
  const leftRelease = left.prerelease.length === 0;
  const rightRelease = right.prerelease.length === 0;
  if (leftRelease || rightRelease) {
    return Number(leftRelease) - Number(rightRelease);
  }
  const length = Math.min(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < length; i++) {
    const order = compareIdentifiers(
      left.prerelease[i] as string,
      right.prerelease[i] as string,
    );
    if (order !== 0) return order;
  }
  return left.prerelease.length - right.prerelease.length;
}

/**
 * True when `version`, a semantic version, has a pre-release part, as
 * `2.0.0-beta.1` has. Build metadata, after `+`, is not a pre-release.
 */
export function isPrerelease(version: string): boolean {
  return parse(version).prerelease.length > 0;
}

/** The major number of `version`, a semantic version, as `2n` for `2.1.0-rc.1`. */
export function majorOf(version: string): bigint {
  return parse(version).core[0] as bigint;
}
