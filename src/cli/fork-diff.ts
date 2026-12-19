// The fork patch commands (docs/spec/cli.md#fork-diff,
// docs/spec/cli.md#fork-upstream, ADR 0025, ADR 0071). `keelson fork diff
// <name>` prints the fork's changes as a patch against its base version,
// and flags added lines that look specific to the project on standard
// error. `keelson fork upstream <name>` prints the patch from the fork's
// base version to the newest version of the pack it came from. Both read
// the base from the fork's source, write nothing, and print a patch that
// `git apply` takes in the source repository.

import type { KeelsonConfig } from "../formats/config.ts";
import { forkOf, type LockedFork } from "../formats/lockfile.ts";
import { NAME, NAMESPACED } from "../formats/primitives.ts";
import { compareVersions } from "../formats/semver.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { forkFiles } from "./fork-content.ts";
import { packPatch, patchFlags, type Flag, type Patch } from "./fork-patch.ts";
import { packReader, type PackReader } from "./pack-reader.ts";
import { loadKeelsonFiles } from "./repository.ts";
import type { ResolvedPack } from "./resolver.ts";
import { newestRelease } from "./versions.ts";

/** A fork, by its name, with its lockfile entry and the keelson file. */
interface NamedFork {
  readonly name: string;
  readonly fork: LockedFork;
  readonly config: KeelsonConfig;
}

/**
 * The fork `given` names, by its name or by the pack it came from, or a
 * CommandError when it names no fork or the repository has no keelson
 * file.
 */
function findFork(given: string, root: string): NamedFork {
  const { config, lockfile } = loadKeelsonFiles(root);
  const name = Object.hasOwn(lockfile?.forks ?? {}, given)
    ? given
    : forkOf(lockfile, given);
  const fork = name === undefined ? undefined : lockfile?.forks?.[name];
  if (name === undefined || fork === undefined) {
    throw new CommandError(
      `${given} is not a fork in this repository.`,
      "Give the name of a fork the lockfile lists, or the pack it came from; keelson list shows them.",
    );
  }
  if (config === undefined) {
    throw new CommandError(
      "This repository has no keelson file, so keelson does not know the fork's source.",
      "Restore .agents/keelson/config.json from git, then run the command again.",
    );
  }
  return { name, fork, config };
}

/**
 * The fork's source, opened through a reader that checks no locked pack's
 * tags (a fork is not locked), and the versions it offers of the pack the
 * fork came from. Throws a CommandError when the keelson file does not name
 * the source.
 */
async function openSource(
  named: NamedFork,
  io: CommandIo,
): Promise<{
  reader: PackReader;
  versions: Awaited<ReturnType<PackReader["versions"]>>;
}> {
  const { name, fork, config } = named;
  const namespace = fork.from.split("/")[0] as string;
  if (!Object.hasOwn(config.sources, namespace)) {
    throw new CommandError(
      `The source ${namespace} of the fork ${name} is not in the keelson file, so keelson cannot read ${fork.from}.`,
      `Add the source with keelson source add ${namespace} <url>, then run the command again.`,
    );
  }
  const reader = packReader(config, undefined, io);
  return { reader, versions: await reader.versions(fork.from) };
}

/**
 * The fork's base version read from its source. Throws a CommandError when
 * the source no longer offers it, when its tag points at another commit
 * than the fork recorded, showing both, and, for a local folder, when the
 * folder holds other content than the fork's base.
 */
async function readBase(
  named: NamedFork,
  source: Awaited<ReturnType<typeof openSource>>,
): Promise<ResolvedPack> {
  const { name, fork } = named;
  const listed = source.versions.versions.find(
    ({ version }) => version === fork.version,
  );
  if (listed === undefined) {
    throw new CommandError(
      `${fork.from} ${fork.version}, the base of the fork ${name}, is no longer offered by its source.`,
      "Ask the source's maintainer whether the version was withdrawn; the fork's files stay as they are.",
    );
  }
  const local = source.versions.kind === "local";
  if (!local && listed.commit !== fork.commit) {
    throw new CommandError(
      `The tag of ${fork.from} ${fork.version} moved: it points at another commit than the fork ${name} recorded.`,
      "Ask the source's maintainer why the tag moved; keelson reads a fork's base only at the commit it recorded.",
      [`recorded: ${fork.commit}`, `tag now:  ${listed.commit}`],
    );
  }
  const { pack } = await source.reader.read(fork.from, fork.version);
  if (local && pack.hash !== fork.hash) {
    throw new CommandError(
      `The local folder of ${fork.from} holds other content than ${fork.version}, the base of the fork ${name}.`,
      "Point the source at a folder that holds the fork's base version, then run the command again.",
    );
  }
  return pack;
}

/** Prints `patch` and `flags` as text or, with `json`, as data. */
function printPatch(
  patch: Patch,
  flags: readonly Flag[],
  json: boolean,
  empty: string,
  io: CommandIo,
): void {
  const text = patch.lines.length === 0 ? "" : `${patch.lines.join("\n")}\n`;
  if (json) {
    io.out(`${JSON.stringify({ patch: text, flags }, null, 2)}\n`);
    return;
  }
  if (text === "") io.err(`${empty}\n`);
  else io.out(text);
  for (const flag of flags)
    io.err(`${flag.file}:${flag.line} warning ${flag.rule}: ${flag.message}\n`);
}

/**
 * Prints the fork `given`'s changes as a patch against its base: the base
 * read from the source, the fork's files from disk (forkFiles), and the
 * flags on the lines it adds (patchFlags). Flags never change the exit code.
 */
async function forkDiff(
  given: string,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const named = findFork(given, io.cwd);
  const base = await readBase(named, await openSource(named, io));
  const files = forkFiles(io.cwd, named.name, named.fork);
  const current = new Map(files.map((file) => [file.packPath, file.bytes]));
  const patch = packPatch(
    { folder: base.folder, files: base.files },
    { folder: base.folder, files: current },
  );
  const flags = patchFlags(
    base.manifest,
    current,
    patch,
    new Map(files.map((file) => [file.packPath, file.path])),
  );
  printPatch(
    patch,
    flags,
    globals.json,
    `keelson fork diff: the fork ${named.name} has no changes against ${named.fork.from} ${named.fork.version}.`,
    io,
  );
  return 0;
}

/**
 * Prints the patch from the fork `given`'s base version to the newest
 * version of the pack it came from that is not a pre-release, of any major;
 * one line on standard error when the base is the newest.
 */
async function forkUpstream(
  given: string,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const named = findFork(given, io.cwd);
  const { fork } = named;
  const source = await openSource(named, io);
  const base = await readBase(named, source);
  const newest = newestRelease(source.versions.versions)?.version;
  const atNewest = `keelson fork upstream: the fork ${named.name} is based on ${fork.from} ${fork.version}, the newest version.`;
  if (newest === undefined || compareVersions(newest, fork.version) <= 0) {
    printPatch({ lines: [], added: new Map() }, [], globals.json, atNewest, io);
    return 0;
  }
  const { pack } = await source.reader.read(fork.from, newest);
  const patch = packPatch(
    { folder: base.folder, files: base.files },
    { folder: pack.folder, files: pack.files },
  );
  printPatch(
    patch,
    [],
    globals.json,
    `keelson fork upstream: ${fork.from} ${newest} has the same files as ${fork.version}.`,
    io,
  );
  return 0;
}

/** The one fork name a fork command takes, or undefined after a usage error. */
function forkName(
  command: string,
  args: readonly string[],
  usage: string,
  io: CommandIo,
): string | undefined {
  const [name] = args;
  if (
    args.length !== 1 ||
    name === undefined ||
    !(NAME.test(name) || NAMESPACED.test(name))
  ) {
    io.err(
      `keelson ${command}: give one fork's name, such as example-pack, or the pack it came from.\n\n${usage}`,
    );
    return undefined;
  }
  return name;
}

export const forkDiffCommand: Command = {
  name: "fork diff",
  args: "<fork>",
  summary:
    "Print a fork's changes as a patch against its base version, flagging project-specific lines.",
  run({ args, globals, usage }, io) {
    const name = forkName("fork diff", args, usage, io);
    return name === undefined ? 2 : forkDiff(name, globals, io);
  },
};

export const forkUpstreamCommand: Command = {
  name: "fork upstream",
  args: "<fork>",
  summary:
    "Print the patch from a fork's base version to the newest version of its pack.",
  run({ args, globals, usage }, io) {
    const name = forkName("fork upstream", args, usage, io);
    return name === undefined ? 2 : forkUpstream(name, globals, io);
  },
};
