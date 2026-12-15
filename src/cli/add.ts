// The add command: `keelson add <source>/<pack>[@<version>]`
// (docs/spec/cli.md#add). It reads the pack from the source the keelson file
// names (ADR 0038), with every pack it requires that is not installed,
// transitively (ADR 0022, ADR 0045); plans their install as one plan; and
// writes the packs' files, the keelson file, the lockfile, the runner and
// the `.gitattributes` block all or nothing (ADR 0041). It installs the
// newest version that is not a pre-release, or the version named, which it
// pins. Required packs are installed at their newest version that is not a
// pre-release. Suggested packs are offered in an interactive run and listed
// otherwise. Bundles arrive in a later part of roadmap stage 3.

import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import { NAMESPACED, OFFICIAL_SOURCE, SEMVER } from "../formats/primitives.ts";
import {
  CommandError,
  runMode,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { generatedFiles } from "./generated.ts";
import {
  collect,
  dateOf,
  dependencyName,
  memberNotes,
  questionOf,
  writtenFiles,
  type Member,
} from "./install-members.ts";
import { planInstall, type InstallPlan, type Refusal } from "./install-plan.ts";
import { packReader, type PackReader } from "./pack-reader.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** The keelson file, or a CommandError when the repository has none. */
function requireConfig(
  config: KeelsonConfig | undefined,
  namespace: string,
): KeelsonConfig {
  if (config !== undefined) return config;
  throw new CommandError(
    "This repository has no keelson file, so it has no source to add a pack from.",
    `Run keelson source add ${namespace} <path> first, then add the pack.`,
  );
}

/** Every refusal, with its details and its way out, as one error. */
function refused(
  name: string,
  refusals: readonly { member: Member; refusals: readonly Refusal[] }[],
): CommandError {
  return new CommandError(
    `${name} cannot be installed, and nothing was changed.`,
    "Resolve each reason above, then add the pack again.",
    refusals.flatMap(({ member, refusals: reasons }) => [
      ...(member.reason === undefined
        ? []
        : [`${member.name}, ${member.reason.kind} by ${member.reason.by}:`]),
      ...reasons.flatMap((refusal) => [
        refusal.message,
        ...refusal.details.map((detail) => `  ${detail}`),
        `  Fix: ${refusal.fix}`,
      ]),
    ]),
  );
}

/**
 * Plans the install of every member, in order, as one plan: each is checked
 * on its own, as if added alone, and its names and paths also against the
 * members planned before it (ADR 0040). Throws every refusal of every member
 * as one error, so nothing is written unless all can be installed.
 */
function planMembers(
  named: string,
  members: readonly Member[],
  context: { root: string; lockfile: Lockfile | undefined; date: string },
): InstallPlan[] {
  const planned: Record<string, LockedPack> = {};
  const plans: InstallPlan[] = [];
  const refusals: { member: Member; refusals: readonly Refusal[] }[] = [];
  for (const member of members) {
    const result = planInstall({
      ...context,
      name: member.name,
      sourceKind: member.kind,
      pack: member.pack,
      requires: member.requires,
      planned,
    });
    if (result.kind === "refused") {
      refusals.push({ member, refusals: result.refusals });
      continue;
    }
    plans.push(result.plan);
    planned[member.name] = result.plan.entry;
  }
  if (refusals.length > 0) throw refused(named, refusals);
  return plans;
}

/**
 * The keelson file once the packs `names` are added: each appended to
 * `packs` when it is not there (ADR 0045), and the pack named on the command
 * line pinned at the version named, if one was (docs/spec/cli.md#add).
 */
function addedConfig(
  config: KeelsonConfig,
  names: readonly string[],
  pin: { name: string; version: string | undefined },
): KeelsonConfig {
  const packs = [...(config.packs ?? [])];
  for (const name of names) if (!packs.includes(name)) packs.push(name);
  return {
    ...config,
    packs,
    ...(pin.version === undefined
      ? {}
      : { pinned: { ...config.pinned, [pin.name]: pin.version } }),
  };
}

/**
 * The whole plan for the add: the members' files, the keelson file from
 * {@link addedConfig}, and keelson's generated files, with each member's
 * notes, warnings and questions, then the `suggested` notes about suggested
 * packs left out. A plan with nothing to change has no notes,
 * warnings or questions. A member installed exactly as planned adds no notes
 * and asks nothing, because it installs nothing new.
 */
function addPlan(
  io: CommandIo,
  files: { config: KeelsonConfig; lockfile: Lockfile | undefined },
  members: readonly Member[],
  installs: readonly InstallPlan[],
  pin: { name: string; version: string | undefined },
  suggested: readonly string[],
): Plan {
  const { config, lockfile } = files;
  const packs: Record<string, LockedPack> = { ...lockfile?.packs };
  for (const { name, entry, previous } of installs) {
    packs[name] =
      previous?.via === undefined ? entry : { ...entry, via: previous.via };
  }
  const generated = generatedFiles({
    root: io.cwd,
    lockfile,
    packs,
    written: writtenFiles(installs),
  });
  const configChange = writeChange(
    io.cwd,
    CONFIG_PATH,
    renderConfig(
      addedConfig(
        config,
        members.map((member) => member.name),
        pin,
      ),
    ),
  );
  const changes: FileChange[] = [
    ...installs.flatMap((install) => install.changes),
    ...(configChange === undefined ? [] : [configChange]),
    ...generated.changes,
  ];
  if (changes.length === 0) return { changes, notes: [], warnings: [] };
  const changed = members
    .map((member, i) => ({ member, install: installs[i] as InstallPlan }))
    .filter(({ install }) => !install.upToDate);
  return {
    changes,
    notes: [
      ...changed.flatMap(({ member, install }) => memberNotes(member, install)),
      ...suggested,
    ],
    warnings: changed.flatMap(({ install }) => install.warnings),
    questions: changed.flatMap(({ member, install }) =>
      install.prompts.map((prompt) => questionOf(member.name, prompt)),
    ),
  };
}

/** A pack that a pack in the plan suggests. */
interface Suggestion {
  /** The suggested pack's namespaced name. */
  readonly name: string;
  /** The pack that suggests it. */
  readonly by: string;
}

/**
 * The packs that the members the plan installs suggest, each once, in the
 * order found, leaving out the installed ones and those already in the
 * plan (ADR 0022). A member that is up to date installs nothing, so its
 * suggestions are not offered.
 */
function suggestionsOf(
  members: readonly Member[],
  installs: readonly InstallPlan[],
  lockfile: Lockfile | undefined,
): Suggestion[] {
  const seen = new Set(members.map((member) => member.name));
  const suggestions: Suggestion[] = [];
  members.forEach((member, i) => {
    if (installs[i]?.upToDate === true) return;
    const namespace = member.name.split("/")[0] as string;
    for (const entry of member.pack.manifest.suggests ?? []) {
      const name = dependencyName(entry, namespace);
      if (seen.has(name) || lockfile?.packs[name] !== undefined) continue;
      seen.add(name);
      suggestions.push({ name, by: member.name });
    }
  });
  return suggestions;
}

/**
 * Offers the suggested packs (ADR 0022): in an interactive run, asks one
 * yes/no question for each whose source the keelson file names, and reads
 * each accepted pack into `members` with the packs it requires, but not the
 * packs it suggests. A no is not recorded. Returns a note for each
 * suggestion left out without a question: every one in a run that is not
 * interactive, and an `official/<name>` one while the keelson file has no
 * official source. They do not change the exit code.
 */
async function offerSuggestions(
  suggestions: readonly Suggestion[],
  members: Map<string, Member>,
  context: {
    reader: PackReader;
    files: { config: KeelsonConfig; lockfile: Lockfile | undefined };
    globals: GlobalOptions;
    io: CommandIo;
  },
): Promise<string[]> {
  const { reader, files, globals, io } = context;
  const interactive = runMode(globals, io) === "interactive";
  const notes: string[] = [];
  for (const { name, by } of suggestions) {
    // A bare name is the suggesting pack's own source, which the keelson
    // file names, so only `official/<name>` can lack a source.
    if (!Object.hasOwn(files.config.sources, name.split("/")[0] as string)) {
      notes.push(
        `${by} suggests ${name}, which is not installed; to add it, run keelson source add official https://${OFFICIAL_SOURCE}, then keelson add ${name}.`,
      );
    } else if (!interactive) {
      notes.push(
        `${by} suggests ${name}, which is not installed; add it with keelson add ${name}.`,
      );
    } else if (await io.ask(`Install ${name} too, which ${by} suggests?`)) {
      await collect(
        { name, reason: { kind: "suggested", by } },
        members,
        reader,
        files,
      );
    }
  }
  return notes;
}

/**
 * Adds the pack `name` (`<source>/<pack>`), at `version` when one is named,
 * with every pack it requires that is not installed, and the suggested
 * packs accepted in an interactive run (offerSuggestions): refuses a newer
 * lockfile, a missing keelson file or source, a version of an installed
 * pack, a required official pack without an official source, a moved tag, a
 * bundle, an unknown pack, an unreadable manifest, a version the source does
 * not have, only pre-release versions when none is named, and every refusal
 * of the install planner for any of the packs, writing nothing; otherwise
 * shows the whole plan and applies it through runPlan.
 */
async function addPack(
  name: string,
  version: string | undefined,
  globals: { yes: boolean; json: boolean },
  io: CommandIo,
): Promise<number> {
  const loaded = loadForWriting(io.cwd);
  const config = requireConfig(loaded.config, name.split("/")[0] as string);
  if (version !== undefined && loaded.lockfile?.packs[name] !== undefined) {
    throw new CommandError(
      `${name} is installed, and keelson cannot yet change the version of an installed pack.`,
      `Remove the pack with keelson remove ${name}, then run keelson add ${name}@${version}.`,
    );
  }
  const files = { config, lockfile: loaded.lockfile };
  const reader = packReader(config, loaded.lockfile, io);
  const members = new Map<string, Member>();
  await collect(
    { name, ...(version === undefined ? {} : { version }) },
    members,
    reader,
    files,
  );
  const context = {
    root: io.cwd,
    lockfile: loaded.lockfile,
    date: dateOf(io.clock?.() ?? new Date()),
  };
  const offered = [...members.values()];
  const offeredInstalls = planMembers(name, offered, context);
  const notes = await offerSuggestions(
    suggestionsOf(offered, offeredInstalls, loaded.lockfile),
    members,
    { reader, files, globals, io },
  );
  const all = [...members.values()];
  const installs =
    all.length === offered.length
      ? offeredInstalls
      : planMembers(name, all, context);
  const plan = addPlan(io, files, all, installs, { name, version }, notes);
  return (await runPlan(plan, globals, io)).exitCode;
}

export const addCommand: Command = {
  name: "add",
  args: "<source>/<pack>[@<version>]",
  summary: "Install a pack from a source, at a named version if given.",
  run({ args, globals, usage }, io) {
    const [given] = args;
    if (args.length !== 1 || given === undefined) {
      io.err(
        `keelson add: give one pack name, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    const at = given.indexOf("@");
    const name = at === -1 ? given : given.slice(0, at);
    const version = at === -1 ? undefined : given.slice(at + 1);
    if (
      !NAMESPACED.test(name) ||
      (version !== undefined && !SEMVER.test(version))
    ) {
      io.err(
        `keelson add: "${given}" is not a pack name; give <source>/<pack> or <source>/<pack>@<version>, such as dev/example-pack@1.0.0.\n\n${usage}`,
      );
      return 2;
    }
    return addPack(name, version, globals, io);
  },
};
