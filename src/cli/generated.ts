// keelson's generated files (ADR 0041): after a command changes the
// installed packs, it writes the lockfile, the runner
// (`.agents/keelson/runner.mjs`) and the keelson block in `.gitattributes`
// together, and records the hashes of the runner and of the block in the
// lockfile's `adapters`.

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GITATTRIBUTES_KEY,
  GITATTRIBUTES_MARKERS,
  GITATTRIBUTES_PATH,
  gitattributesBlock,
} from "../formats/gitattributes.ts";
import { hashBlock, replaceBlock } from "../formats/keelson-block.ts";
import {
  LOCKFILE_PATH,
  renderLockfile,
  RUNNER_PATH,
} from "../formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import { hashFile } from "../hash/content-hash.ts";
import { CommandError } from "./command.ts";
import { CLI_WRITTEN_BY } from "./version.ts";
import { writeChange, type FileChange } from "./writer.ts";

/**
 * The lockfile's `agentTable`: the date of the agent facts in
 * docs/spec/adapters.md. It becomes the agent table's own date when the
 * agent table exists (ADR 0041).
 */
export const AGENT_TABLE = "2026-12-15";

/**
 * The CLI package's built runner. Two folders up from `src/cli/` and from
 * `dist/cli/` alike is the package root, so tests running the sources and
 * the installed CLI find the same file.
 */
const BUILT_RUNNER = new URL("../../dist/runner/runner.mjs", import.meta.url);

/**
 * The bytes of the CLI package's built runner, `dist/runner/runner.mjs`,
 * found from this module's own location. Throws a CommandError when it is
 * missing, which means keelson itself is not built or not fully installed.
 */
export function builtRunner(location: URL = BUILT_RUNNER): Buffer {
  try {
    return readFileSync(location);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new CommandError(
      "keelson's own runner, dist/runner/runner.mjs, is missing.",
      "Install keelson again, or run npm run build in a checkout of keelson.",
    );
  }
}

/** The file's bytes, or none when it does not exist. */
function readOrUndefined(path: string): Buffer | undefined {
  try {
    return readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export interface GeneratedInput {
  /** The repository root, absolute. Files under it are read, never written. */
  readonly root: string;
  /** The lockfile before the command, or undefined when there is none. */
  readonly lockfile: Lockfile | undefined;
  /** Every installed pack once the command's changes are applied. */
  readonly packs: Readonly<Record<string, LockedPack>>;
  /**
   * The content of pack-owned files the command writes, by installed path.
   * Every other pack-owned file is read from the repository; one that is
   * missing counts as text.
   */
  readonly written: ReadonlyMap<string, Uint8Array>;
  /**
   * Every subscribed bundle once the command's changes are applied; the
   * lockfile's earlier bundles when not given.
   */
  readonly bundles?: Lockfile["bundles"];
  /** The runner's bytes; {@link builtRunner} when not given. */
  readonly runner?: Uint8Array;
}

export interface Generated {
  /** The lockfile the command writes. */
  readonly lockfile: Lockfile;
  /**
   * The changes to the runner, `.gitattributes` and the lockfile, in that
   * order, each present only when the file's bytes change.
   */
  readonly changes: readonly FileChange[];
}

/**
 * Keelson's generated files for `input.packs` (ADR 0041):
 * - the runner, the CLI's built copy;
 * - `.gitattributes`, with its keelson block holding one line per
 *   pack-owned file of every pack and one for the runner, created when
 *   missing, replaced in place, or added at the end when its markers are
 *   missing; the rest of the file is kept byte for byte;
 * - the lockfile: `writtenBy` this CLI, `agentTable` {@link AGENT_TABLE},
 *   the given packs, the given bundles or else the earlier ones, the
 *   earlier forks, adapters and notInstalled,
 *   and in `adapters` the file hash of the runner and the block hash of
 *   `.gitattributes#keelson`.
 */
export function generatedFiles(input: GeneratedInput): Generated {
  const runner = input.runner ?? builtRunner();
  const owned = new Map<string, Uint8Array>([[RUNNER_PATH, runner]]);
  for (const locked of Object.values(input.packs)) {
    for (const path of Object.keys(locked.files)) {
      owned.set(
        path,
        input.written.get(path) ??
          readOrUndefined(join(input.root, path)) ??
          new Uint8Array(),
      );
    }
  }
  const current = readOrUndefined(join(input.root, GITATTRIBUTES_PATH));
  const attributes = replaceBlock(
    current?.toString("utf8"),
    gitattributesBlock(owned),
    GITATTRIBUTES_MARKERS,
  );

  const previous = input.lockfile;
  const bundles = input.bundles ?? previous?.bundles;
  const lockfile: Lockfile = {
    schema: 1,
    writtenBy: CLI_WRITTEN_BY,
    agentTable: AGENT_TABLE,
    packs: input.packs,
    ...(bundles === undefined || Object.keys(bundles).length === 0
      ? {}
      : { bundles }),
    ...(previous?.forks === undefined ? {} : { forks: previous.forks }),
    adapters: {
      ...previous?.adapters,
      [RUNNER_PATH]: hashFile(RUNNER_PATH, runner),
      [GITATTRIBUTES_KEY]: hashBlock(
        GITATTRIBUTES_PATH,
        attributes,
        GITATTRIBUTES_MARKERS,
      ) as string,
    },
    ...(previous?.notInstalled === undefined
      ? {}
      : { notInstalled: previous.notInstalled }),
  };

  const changes = [
    writeChange(input.root, RUNNER_PATH, runner),
    writeChange(input.root, GITATTRIBUTES_PATH, attributes),
    writeChange(input.root, LOCKFILE_PATH, renderLockfile(lockfile)),
  ].filter((change) => change !== undefined);
  return { lockfile, changes };
}
