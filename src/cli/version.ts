// The running CLI's version, from its package.json. The lockfile records it
// as `writtenBy` (docs/spec/lockfile-and-updates.md#the-lockfile).

import { readFileSync } from "node:fs";

function readVersion(): string {
  // Two folders up from src/cli/ and from dist/cli/ alike.
  const pkg: unknown = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  const version =
    typeof pkg === "object" && pkg !== null && "version" in pkg
      ? pkg.version
      : undefined;
  if (typeof version !== "string") {
    throw new Error("keelson's package.json has no version.");
  }
  return version;
}

/** This CLI's version, such as `0.1.0`. */
export const CLI_VERSION: string = readVersion();

/** The lockfile's `writtenBy` value for this CLI, such as `keelson 0.1.0`. */
export const CLI_WRITTEN_BY = `keelson ${CLI_VERSION}`;
