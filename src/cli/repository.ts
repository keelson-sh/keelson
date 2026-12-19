// Loading keelson's two files for a command: invalid files stop the command
// with an error that names the file, and a writing command refuses a
// lockfile from a newer keelson (docs/spec/lockfile-and-updates.md#conflicts).

import type { KeelsonConfig } from "../formats/config.ts";
import type { Facts } from "../formats/facts.ts";
import {
  readConfig,
  readFacts,
  readLockfile,
  type ReadResult,
} from "../formats/keelson-files.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { compareVersions } from "../formats/semver.ts";
import { CommandError } from "./command.ts";
import { CLI_VERSION } from "./version.ts";

export interface KeelsonFiles {
  /** The keelson file, or undefined when the repository has none. */
  readonly config: KeelsonConfig | undefined;
  /** The lockfile, or undefined when the repository has none. */
  readonly lockfile: Lockfile | undefined;
}

/**
 * The value of a file read as `result`: undefined when it is missing; a
 * file that is not valid throws a CommandError naming it as `label` and
 * its path, with one detail block per issue.
 */
export function valueOf<T>(
  result: ReadResult<T>,
  label: string,
): T | undefined {
  if (result.state === "missing") return undefined;
  if (result.state === "valid") return result.value;
  const details = result.issues.flatMap((issue) => [
    `${result.path}:${issue.line}  ${issue.severity}  ${issue.rule}`,
    `  ${issue.message}`,
    `  Fix: ${issue.fix}`,
  ]);
  throw new CommandError(
    `The ${label} ${result.path} is not valid.`,
    `Correct ${result.path} as each finding says, then run the command again.`,
    details,
  );
}

/**
 * Reads the keelson file and the lockfile under `root`. A missing file is
 * undefined; a file that is not valid JSON or fails its schema throws a
 * CommandError naming the file, with one detail block per issue. For
 * commands that only read, such as list, why and verify.
 */
export function loadKeelsonFiles(root: string): KeelsonFiles {
  return {
    config: valueOf(readConfig(root), "keelson file"),
    lockfile: valueOf(readLockfile(root), "lockfile"),
  };
}

/**
 * {@link loadKeelsonFiles} for a command that writes: it also throws a
 * CommandError that says to upgrade when the lockfile was written by a newer
 * keelson than `cliVersion`, before anything is written.
 */
export function loadForWriting(
  root: string,
  cliVersion: string = CLI_VERSION,
): KeelsonFiles {
  const files = loadKeelsonFiles(root);
  const writtenBy = files.lockfile?.writtenBy;
  if (writtenBy !== undefined) {
    const version = writtenBy.slice("keelson ".length);
    if (compareVersions(version, cliVersion) > 0) {
      throw new CommandError(
        `The lockfile was written by keelson ${version}, which is newer than this keelson ${cliVersion}.`,
        `Upgrade keelson to ${version} or later, then run the command again.`,
      );
    }
  }
  return files;
}

/**
 * Reads the facts file under `root`: undefined when it is missing; a file
 * that is not valid JSON or fails its schema throws a CommandError naming
 * the file, as {@link loadKeelsonFiles} does.
 */
export function loadFacts(root: string): Facts | undefined {
  return valueOf(readFacts(root), "facts file");
}
