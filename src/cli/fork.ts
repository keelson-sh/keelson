// The fork command: `keelson fork <source>/<name>` (docs/spec/cli.md#fork,
// ADR 0019, ADR 0071). It moves an installed pack from the lockfile's
// `packs` to `forks`, under its name without the namespace, and takes it
// out of the keelson file's `packs` and `pinned`. The pack's files are not
// changed: they become project-owned. The fork entry keeps the pack entry's
// lists and files, so its hooks, checks, MCP entries and facts keep
// working. The adapter files, the runner, the `.gitattributes` block and
// the lockfile are written again as sync writes them, all or nothing.

import type { KeelsonConfig } from "../formats/config.ts";
import { bareName } from "../formats/install-paths.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import {
  forkOf,
  type LockedFork,
  type LockedPack,
  type Lockfile,
} from "../formats/lockfile.ts";
import { NAMESPACED } from "../formats/primitives.ts";
import { PROJECT_LABEL } from "../formats/project-files.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { withoutPacks } from "./config-edits.ts";
import { formatReport, reportData } from "./agent-report.ts";
import { generatedFiles } from "./generated.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";
import { writeChange } from "./writer.ts";

/**
 * The fork entry of the installed pack `name`, as `locked` records it: the
 * pack it came from, its version, commit and content hash, its lists and
 * its files (ADR 0071). Script consent is not kept, because a fork is
 * project-owned (ADR 0019).
 */
export function forkEntry(name: string, locked: LockedPack): LockedFork {
  const { version, commit, hash, requires, mcp, hooks, checks, facts, files } =
    locked;
  return {
    from: name,
    version,
    commit,
    hash,
    ...(requires === undefined ? {} : { requires }),
    ...(mcp === undefined ? {} : { mcp }),
    ...(hooks === undefined ? {} : { hooks }),
    ...(checks === undefined ? {} : { checks }),
    ...(facts === undefined ? {} : { facts }),
    files,
  };
}

/**
 * The installed pack `name`'s lockfile entry, or a CommandError for a pack
 * that is not installed, one already forked, one whose bare name a fork
 * already has, and one whose bare name is the label of the project's own
 * hooks and checks (ADR 0071).
 */
function forkable(name: string, lockfile: Lockfile | undefined): LockedPack {
  const locked = lockfile?.packs[name];
  const fork = bareName(name);
  if (locked === undefined) {
    const existing = forkOf(lockfile, name);
    if (existing !== undefined) {
      throw new CommandError(
        `${name} is already a fork, named ${existing}, and its files are project-owned.`,
        `Edit the files of ${existing} in place; keelson fork diff ${existing} prints your changes.`,
      );
    }
    throw new CommandError(
      `${name} is not installed in this repository.`,
      "Give the name of a pack the lockfile lists, as <source>/<name>.",
    );
  }
  const taken = lockfile?.forks?.[fork];
  if (taken !== undefined) {
    throw new CommandError(
      `${name} cannot be forked, because the fork ${fork}, from ${taken.from}, already has its name.`,
      `Keep ${name} as an installed pack, or remove it with keelson remove ${name}.`,
    );
  }
  if (fork === PROJECT_LABEL) {
    throw new CommandError(
      `${name} cannot be forked, because its fork would be named ${fork}, which names the project's own hooks and checks.`,
      `Keep ${name} as an installed pack.`,
    );
  }
  return locked;
}

/** The notes of the plan that forks `name` as `fork`. */
function forkNotes(
  name: string,
  fork: string,
  locked: LockedPack,
  lockfile: Lockfile,
): string[] {
  const notes = [
    `${name} becomes the fork ${fork}: its files stay as they are and are project-owned from now on, so verify no longer checks them against a hash and update leaves them alone.`,
  ];
  if (locked.via !== undefined) {
    notes.push(
      `${name} came through the bundle ${locked.via}, and the fork ${fork} counts as installed for it.`,
    );
  }
  const dependants = Object.entries(lockfile.packs)
    .filter(([pack, entry]) => pack !== name && entry.requires?.includes(name))
    .map(([pack]) => pack)
    .sort();
  for (const pack of dependants) {
    notes.push(
      `${pack} requires ${name} and was written against it; the fork ${fork} stands in for it.`,
    );
  }
  return notes;
}

/**
 * Forks the installed pack `name`: refuses what {@link forkable} refuses,
 * writing nothing; otherwise shows the plan and applies it through runPlan.
 */
async function forkPack(
  name: string,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = loadForWriting(io.cwd);
  const locked = forkable(name, lockfile);
  const current = lockfile as Lockfile;
  const fork = bareName(name);
  const next: KeelsonConfig | undefined =
    config === undefined ? undefined : withoutPacks(config, [name]);
  const configChange =
    next === undefined
      ? undefined
      : writeChange(io.cwd, CONFIG_PATH, renderConfig(next));
  const own = configChange === undefined ? [] : [configChange];
  const generated = generatedFiles({
    root: io.cwd,
    lockfile: current,
    config: next,
    packs: Object.fromEntries(
      Object.entries(current.packs).filter(([pack]) => pack !== name),
    ),
    forks: { ...current.forks, [fork]: forkEntry(name, locked) },
    changes: own,
  });
  const plan: Plan = {
    changes: [...own, ...generated.changes],
    report: formatReport(generated.report),
    notes: [
      ...forkNotes(name, fork, locked, current),
      ...generated.notes,
      ...generated.report.notes,
    ],
    warnings: generated.warnings,
    data: { fork, from: name, ...reportData(generated.report) },
  };
  return (await runPlan(plan, globals, io)).exitCode;
}

export const forkCommand: Command = {
  name: "fork",
  args: "<source>/<name>",
  summary:
    "Turn an installed pack into project-owned content, in place, and record what it came from.",
  run({ args, globals, usage }, io) {
    const [name] = args;
    if (args.length !== 1 || name === undefined || !NAMESPACED.test(name)) {
      io.err(
        `keelson fork: give one installed pack's name, as <source>/<name>, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    return forkPack(name, globals, io);
  },
};
