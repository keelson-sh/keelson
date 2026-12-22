// The add command: `keelson add <source>/<pack>[@<version>]`
// (docs/spec/cli.md#add). It reads the pack from the source the keelson file
// names (ADR 0038), with every pack it requires that is not installed,
// transitively (ADR 0022, ADR 0045); plans their install as one plan; and
// writes the packs' files, the keelson file, the lockfile, the runner and
// the `.gitattributes` block all or nothing (ADR 0041). It installs the
// newest version that is not a pre-release, or the version named, which it
// pins. Required packs are installed at their newest version that is not a
// pre-release. Suggested packs are offered in an interactive run and listed
// otherwise. On an installed pack, add unpins and updates it, or moves it to
// the version named and pins it (ADR 0046). On a bundle, add subscribes the
// repository to it and installs each pack it lists that is not declined or
// installed, through the bundle, in the same way and in one plan, and on a
// subscribed bundle it does what `update <bundle>` does (ADR 0021).

import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import { forkOf, type LockedPack, type Lockfile } from "../formats/lockfile.ts";
import {
  withBundle,
  withDeclined,
  withPacks,
  withoutPin,
} from "./config-edits.ts";
import {
  choiceNote,
  choicesData,
  chooseCollisions,
  collisionOf,
  collisionPolicy,
  collisionsUsage,
  COLLISIONS_OPTION,
  forksAfter,
  settlesAll,
  type Collision,
  type CollisionChoice,
  type CollisionPolicy,
} from "./collision-choice.ts";
import { NAMESPACED, OFFICIAL_SOURCE, SEMVER } from "../formats/primitives.ts";
import {
  CommandError,
  runMode,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { formatReport, reportData } from "./agent-report.ts";
import { withFactsCheck } from "./facts-check.ts";
import { generatedFiles } from "./generated.ts";
import {
  collect,
  dateOf,
  dependencyName,
  memberNotes,
  questionOf,
  refusalError,
  type Member,
  type Wanted,
} from "./install-members.ts";
import { planInstall, type InstallPlan, type Refusal } from "./install-plan.ts";
import { packReader, type PackReader, type ReadBundle } from "./pack-reader.ts";
import { runPlan, type Plan } from "./plan.ts";
import { updateInputOf } from "./update.ts";
import { applyUpdates, type UpdateInput, type UpdatePlan } from "./updates.ts";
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

/** The planned installs of the members, and the refusals of those refused. */
export interface Planned {
  readonly installs: InstallPlan[];
  readonly refused: { member: Member; refusals: readonly Refusal[] }[];
}

/**
 * Plans the install of every member, in order, as one plan: each is checked
 * on its own, as if added alone, and its names and paths also against the
 * members planned before it (ADR 0040), with the project-owned content
 * chosen to be replaced (ADR 0067). A link into another member is not
 * reported as unchecked (ADR 0082).
 */
export function planMembers(
  members: readonly Member[],
  context: { root: string; lockfile: Lockfile | undefined; date: string },
  chosen: ReadonlyMap<string, CollisionChoice>,
): Planned {
  const planned: Record<string, LockedPack> = {};
  const installs: InstallPlan[] = [];
  const refused: Planned["refused"] = [];
  for (const member of members) {
    const replace = new Set(
      [...chosen.values()]
        .filter((c) => c.pack === member.name && c.choice === "replace")
        .map((c) => c.path),
    );
    const result = planInstall({
      ...context,
      name: member.name,
      sourceKind: member.kind,
      pack: member.pack,
      requires: member.requires,
      planned,
      alongside: members,
      replace,
    });
    if (result.kind === "refused") {
      refused.push({ member, refusals: result.refusals });
      continue;
    }
    installs.push(result.plan);
    planned[member.name] = result.plan.entry;
  }
  return { installs, refused };
}

/**
 * The members left out once the person kept their own content
 * (ADR 0067): each member with a keep; each member that requires a member
 * left out, transitively; and each required member that no member staying
 * requires. Each with the note that says why, and whether the person kept
 * it out or it requires a pack kept out (`declined`): a bundle's pack left
 * out so is recorded as declined for the bundle.
 */
export function leftOut(
  members: readonly Member[],
  chosen: ReadonlyMap<string, CollisionChoice>,
): Map<string, { note: string; declined: boolean }> {
  const out = new Map<string, { note: string; declined: boolean }>();
  const kept = new Set<string>();
  for (const choice of chosen.values()) {
    if (
      choice.choice === "keep" &&
      !out.has(choice.pack) &&
      members.some((m) => m.name === choice.pack)
    ) {
      out.set(choice.pack, { note: choiceNote(choice), declined: true });
      kept.add(choice.pack);
    }
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const member of members) {
      const missing = member.requires.find((name) => out.has(name));
      if (out.has(member.name) || missing === undefined) continue;
      out.set(member.name, {
        note: `${member.name} is not installed, because it requires ${missing}, which ${kept.has(missing) ? "you kept out" : "is not installed"}.`,
        declined: true,
      });
      grew = true;
    }
  }
  const staying = new Set<string>();
  const queue = members.filter(
    (m) => !out.has(m.name) && m.reason?.kind !== "required",
  );
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (staying.has(next.name)) continue;
    staying.add(next.name);
    for (const name of next.requires) {
      const required = members.find((m) => m.name === name);
      if (required !== undefined && !out.has(name)) queue.push(required);
    }
  }
  for (const member of members) {
    if (!staying.has(member.name) && !out.has(member.name)) {
      out.set(member.name, {
        note: `${member.name} is not installed, because no pack that is installed requires it.`,
        declined: false,
      });
    }
  }
  return out;
}

/**
 * The members that stay, their installs, the notes about those left out,
 * and the bundle's packs left out that are recorded as declined.
 */
interface Settled {
  readonly members: Member[];
  readonly installs: InstallPlan[];
  readonly notes: string[];
  readonly declined: string[];
}

/**
 * Plans the members until every name collision with project-owned content
 * has a choice (ADR 0067): a refusal of any other kind refuses the add as a
 * whole; in a run that is not interactive, a collision does too, naming
 * it, so nothing is written, unless `--collisions` settles it (ADR 0107);
 * otherwise each collision not chosen yet is
 * asked (chooseCollisions), a member with a keep is left out with the
 * members that need it (leftOut), and the rest is planned again with the
 * content chosen to be replaced.
 */
async function settle(
  added: Added,
  members: readonly Member[],
  context: { root: string; lockfile: Lockfile | undefined; date: string },
  chosen: Map<string, CollisionChoice>,
  asking: {
    interactive: boolean;
    json: boolean;
    io: CommandIo;
    policy: CollisionPolicy;
  },
): Promise<Settled> {
  for (;;) {
    const out = leftOut(members, chosen);
    const staying = members.filter((member) => !out.has(member.name));
    const { installs, refused } = planMembers(staying, context, chosen);
    const collisions = refused.flatMap(({ member, refusals }) =>
      refusals.map((refusal) => collisionOf(member.name, refusal)),
    );
    if (collisions.length === 0) {
      return {
        members: staying,
        installs,
        notes: [...out.values()].map(({ note }) => note),
        declined: members
          .filter(
            (m) =>
              m.reason?.kind === "bundle" && out.get(m.name)?.declined === true,
          )
          .map((m) => m.name),
      };
    }
    const settled = collisions.every(
      (collision) =>
        collision !== undefined && settlesAll(asking.policy, collision),
    );
    if (collisions.includes(undefined) || (!asking.interactive && !settled)) {
      throw refusalError(
        `${added.name} cannot be installed, and nothing was changed.`,
        `Resolve each reason above, then add the ${added.kind} again.`,
        refused,
      );
    }
    await chooseCollisions(collisions as Collision[], asking, chosen);
  }
}

/**
 * What the add names: a pack, pinned at the version named if one is; or a
 * bundle the repository subscribes to, at the version and commit read.
 */
type Added =
  | {
      readonly kind: "pack";
      readonly name: string;
      readonly version: string | undefined;
    }
  | {
      readonly kind: "bundle";
      readonly name: string;
      readonly entry: { readonly version: string; readonly commit: string };
    };

/**
 * The keelson file once the members are added: each that is not installed
 * through a bundle appended to `packs` when it is not there (ADR 0045); and
 * the pack named on the command line pinned at the version named, if one
 * was, or the bundle named subscribed to, with each of its packs in
 * `declined` recorded as declined (docs/spec/cli.md#add, ADR 0067).
 */
function addedConfig(
  config: KeelsonConfig,
  members: readonly Member[],
  added: Added,
  declined: readonly string[],
): KeelsonConfig {
  const direct = withPacks(
    config,
    members
      .filter((member) => member.reason?.kind !== "bundle")
      .map((member) => member.name),
  );
  if (added.kind === "bundle")
    return withDeclined(withBundle(direct, added.name), added.name, declined);
  if (added.version === undefined) return direct;
  return {
    ...direct,
    pinned: { ...direct.pinned, [added.name]: added.version },
  };
}

/**
 * The whole plan for the add: the members' files, the keelson file from
 * {@link addedConfig}, and keelson's generated files, each member installed
 * through a bundle recording it as `via`, and a bundle named recorded with
 * its version and commit; with `notes`, then each member's notes, warnings
 * and questions, then the `suggested` notes about suggested packs left out,
 * and the agent report with its notes. No member is installed yet.
 */
function addPlan(
  io: CommandIo,
  files: { config: KeelsonConfig; lockfile: Lockfile | undefined },
  members: readonly Member[],
  installs: readonly InstallPlan[],
  added: Added,
  notes: {
    first: readonly string[];
    suggested: readonly string[];
    choices: readonly CollisionChoice[];
    declined: readonly string[];
  },
): Plan {
  const { config, lockfile } = files;
  const packs: Record<string, LockedPack> = { ...lockfile?.packs };
  members.forEach((member, i) => {
    const { entry } = installs[i] as InstallPlan;
    packs[member.name] =
      member.reason?.kind === "bundle"
        ? { ...entry, via: member.reason.by }
        : entry;
  });
  const nextConfig = addedConfig(config, members, added, notes.declined);
  const configChange = writeChange(
    io.cwd,
    CONFIG_PATH,
    renderConfig(nextConfig),
  );
  const own: FileChange[] = [
    ...installs.flatMap((install) => install.changes),
    ...(configChange === undefined ? [] : [configChange]),
  ];
  const generated = generatedFiles({
    root: io.cwd,
    lockfile,
    config: nextConfig,
    packs,
    changes: own,
    ...(added.kind === "bundle"
      ? { bundles: { ...lockfile?.bundles, [added.name]: added.entry } }
      : {}),
    ...(notes.choices.some((choice) => choice.choice === "replace")
      ? { forks: forksAfter(lockfile, notes.choices) }
      : {}),
  });
  const changes: FileChange[] = [...own, ...generated.changes];
  const changed = members.map((member, i) => ({
    member,
    install: installs[i] as InstallPlan,
  }));
  return {
    changes,
    report: formatReport(generated.report),
    notes: [
      ...notes.first,
      ...changed.flatMap(({ member, install }) => memberNotes(member, install)),
      ...notes.suggested,
      ...generated.notes,
      ...generated.report.notes,
    ],
    warnings: [
      ...changed.flatMap(({ install }) => install.warnings),
      ...generated.warnings,
    ],
    questions: changed.flatMap(({ member, install }) =>
      install.prompts.map((prompt) => questionOf(member.name, prompt)),
    ),
    data: {
      ...(notes.choices.length === 0
        ? {}
        : { collisions: choicesData(notes.choices) }),
      ...reportData(generated.report),
    },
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
 * order found, leaving out the installed ones and those in `read`, the
 * packs read for the plan, a pack left out for a kept name included
 * (ADR 0022, ADR 0067).
 */
function suggestionsOf(
  members: readonly Member[],
  lockfile: Lockfile | undefined,
  read: Iterable<string>,
): Suggestion[] {
  const seen = new Set(read);
  const suggestions: Suggestion[] = [];
  for (const member of members) {
    const namespace = member.name.split("/")[0] as string;
    for (const entry of member.pack.manifest.suggests ?? []) {
      const name = dependencyName(entry, namespace);
      if (
        seen.has(name) ||
        lockfile?.packs[name] !== undefined ||
        forkOf(lockfile, name) !== undefined
      )
        continue;
      seen.add(name);
      suggestions.push({ name, by: member.name });
    }
  }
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
        [{ name, reason: { kind: "suggested", by } }],
        members,
        reader,
        files,
      );
    }
  }
  return notes;
}

/**
 * Refuses the add of the installed pack `name` as a whole when its update
 * is left undone for any reason but a newer major version in a run without
 * questions: a refusal, a missing yes, or a no. The CommandError names each
 * reason, with its details, diff and way out; nothing is written, the pin
 * included (ADR 0046).
 */
function refuseUndone(name: string, update: UpdatePlan): void {
  const own = update.packs.find((pack) => pack.name === name);
  const reasons = (own?.undone ?? []).filter(
    (item) => item.code !== "major-version",
  );
  if (reasons.length === 0) return;
  throw new CommandError(
    `${name} was not updated, and nothing was changed.`,
    "Resolve each reason above, then add the pack again.",
    reasons.flatMap((item) => [
      item.message,
      ...[...item.details, ...(item.diff?.split("\n") ?? [])].map(
        (line) => `  ${line}`,
      ),
      `  Fix: ${item.fix}`,
    ]),
  );
}

/** The refusal of `add <bundle>@<version>` (docs/spec/cli.md#add). */
function bundleVersion(name: string): CommandError {
  return new CommandError(
    `${name} is a bundle, and a bundle is always followed at its newest allowed version, so add takes no version for it.`,
    `Run keelson add ${name} without a version.`,
  );
}

/** What installing the members needs besides them. */
interface AddContext {
  readonly reader: PackReader;
  readonly files: { config: KeelsonConfig; lockfile: Lockfile | undefined };
  readonly globals: GlobalOptions;
  readonly io: CommandIo;
  /** How names the project already uses are settled (ADR 0107). */
  readonly policy: CollisionPolicy;
}

/**
 * Installs `members` as one plan for `added`: plans each, settling every
 * name collision with project-owned content (settle) and refusing the add
 * as a whole when any member is refused otherwise; offers the suggested
 * packs of every member that stays (offerSuggestions) and settles again
 * with those accepted; then shows the plan, with `notes` first and the
 * install-time facts check for every member (withFactsCheck), and applies
 * it through runPlan. When the person kept their own content in place of
 * the pack named, the plan changes nothing.
 */
async function installMembers(
  added: Added,
  members: Map<string, Member>,
  context: AddContext,
  notes: readonly string[],
): Promise<number> {
  const { files, globals, io } = context;
  const planContext = {
    root: io.cwd,
    lockfile: files.lockfile,
    date: dateOf(io.clock?.() ?? new Date()),
  };
  const chosen = new Map<string, CollisionChoice>();
  const asking = {
    interactive: runMode(globals, io) === "interactive",
    json: globals.json,
    io,
    policy: context.policy,
  };
  const offered = [...members.values()];
  let settled = await settle(added, offered, planContext, chosen, asking);
  const suggested = await offerSuggestions(
    suggestionsOf(settled.members, files.lockfile, members.keys()),
    members,
    context,
  );
  if (members.size !== offered.length) {
    settled = await settle(
      added,
      [...members.values()],
      planContext,
      chosen,
      asking,
    );
  }
  const choices = [...chosen.values()];
  const first = [
    ...notes,
    ...choices.filter((choice) => choice.choice === "replace").map(choiceNote),
    ...settled.notes,
  ];
  if (
    added.kind === "pack" &&
    !settled.members.some((member) => member.name === added.name)
  ) {
    const unchanged: Plan = {
      changes: [],
      notes: first,
      warnings: [],
      data: { collisions: choicesData(choices) },
    };
    return (await runPlan(unchanged, globals, io)).exitCode;
  }
  const plan = await withFactsCheck(
    addPlan(io, files, settled.members, settled.installs, added, {
      first,
      suggested,
      choices,
      declined: settled.declined,
    }),
    settled.members.map((member, i) => [
      member.name,
      (settled.installs[i] as InstallPlan).entry,
    ]),
    { interactive: asking.interactive, io },
  );
  return (await runPlan(plan, globals, io)).exitCode;
}

/**
 * Subscribes to the bundle `name`, read at its newest version that is not a
 * pre-release (docs/spec/cli.md#add): installs each pack it lists, from its
 * own source, that is neither declined for it in the keelson file nor
 * installed, at the pack's newest version that is not a pre-release,
 * through the bundle, with the packs they require and the suggestions
 * accepted (installMembers). A listed pack that is installed keeps its
 * version and how it came, directly or through another bundle.
 */
async function addBundle(
  name: string,
  read: ReadBundle,
  context: AddContext,
): Promise<number> {
  const { config, lockfile } = context.files;
  const { bundle, version, commit } = read.bundle;
  const namespace = name.split("/")[0] as string;
  const declined = config.bundles?.[name]?.declined ?? [];
  const notes = [
    `This subscribes the repository to the bundle ${name} ${version}.`,
  ];
  const wanted: Wanted[] = [];
  for (const pack of bundle.packs.map((bare) => `${namespace}/${bare}`)) {
    const installed = lockfile?.packs[pack];
    const fork = forkOf(lockfile, pack);
    if (declined.includes(pack)) {
      notes.push(`${pack} is declined for ${name}, so it is not installed.`);
    } else if (fork !== undefined) {
      notes.push(
        `${pack} is forked as ${fork}, which stands in for it, so it is not installed.`,
      );
    } else if (installed?.via !== undefined) {
      notes.push(
        `${pack} is installed already, through the bundle ${installed.via}, and stays so at ${installed.version}.`,
      );
    } else if (installed !== undefined) {
      notes.push(
        `${pack} is installed already, as a direct pack, and stays so at ${installed.version}.`,
      );
    } else {
      wanted.push({ name: pack, reason: { kind: "bundle", by: name } });
    }
  }
  const members = new Map<string, Member>();
  await collect(wanted, members, context.reader, context.files);
  return installMembers(
    { kind: "bundle", name, entry: { version, commit } },
    members,
    context,
    notes,
  );
}

/**
 * Adds the pack or bundle `name` (`<source>/<name>`), at `version` when one
 * is named.
 *
 * On an installed pack it updates it (ADR 0046): `add <pack>` removes any
 * pin, then does what `update <pack>` does; `add <pack>@<version>` moves it
 * to that version, without the major question, and pins it (applyUpdates).
 * When the pack's update is left undone for any reason but a newer major in
 * a run without questions, it writes nothing (refuseUndone).
 *
 * On a bundle it subscribes (addBundle), and on a subscribed bundle it
 * does what `update <bundle>` does; a version named for a bundle is
 * refused.
 *
 * Otherwise it installs the pack with every pack it requires that is not
 * installed, and the suggested packs accepted in an interactive run
 * (offerSuggestions): refuses a newer lockfile, a missing keelson file or
 * source, a required official pack without an official source, a moved
 * tag, an unknown pack, an unreadable manifest, a version the source does
 * not have, only pre-release versions when none is named, and every
 * refusal of the install planner for any of the packs, writing nothing;
 * otherwise shows the whole plan and applies it through runPlan.
 */
async function addPack(
  name: string,
  version: string | undefined,
  globals: GlobalOptions,
  io: CommandIo,
  policy: CollisionPolicy = {},
): Promise<number> {
  const loaded = loadForWriting(io.cwd);
  const config = requireConfig(loaded.config, name.split("/")[0] as string);
  const subscribed =
    Object.hasOwn(config.bundles ?? {}, name) ||
    Object.hasOwn(loaded.lockfile?.bundles ?? {}, name);
  if (subscribed && version !== undefined) throw bundleVersion(name);
  if (loaded.lockfile?.bundles?.[name] !== undefined) {
    const input = updateInputOf(
      name,
      loaded,
      runMode(globals, io) === "interactive",
      globals.json,
      io,
    ) as UpdateInput;
    return applyUpdates(input, globals);
  }
  if (loaded.lockfile?.packs[name] !== undefined) {
    return applyUpdates(
      {
        config: version === undefined ? withoutPin(config, name) : config,
        lockfile: loaded.lockfile,
        targets: [{ name, ...(version === undefined ? {} : { version }) }],
        interactive: runMode(globals, io) === "interactive",
        json: globals.json,
        named: true,
        command: "add",
        io,
      },
      globals,
      (update) => {
        refuseUndone(name, update);
      },
    );
  }
  const files = { config, lockfile: loaded.lockfile };
  const reader = packReader(config, loaded.lockfile, io);
  const context = { reader, files, globals, io, policy };
  const item = await reader.resolve(name, version);
  if (item.type === "bundle") {
    if (version !== undefined) throw bundleVersion(name);
    return addBundle(name, item, context);
  }
  const members = new Map<string, Member>();
  await collect(
    [{ name, ...(version === undefined ? {} : { version }) }],
    members,
    reader,
    files,
  );
  return installMembers({ kind: "pack", name, version }, members, context, []);
}

export const addCommand: Command = {
  name: "add",
  args: "<source>/<name>[@<version>]",
  summary:
    "Install a pack, at a named version if given, or subscribe to a bundle.",
  valueOptions: COLLISIONS_OPTION,
  run({ args, values, globals, usage }, io) {
    const [given] = args;
    if (args.length !== 1 || given === undefined) {
      io.err(
        `keelson add: give one pack or bundle name, such as dev/example-pack.\n\n${usage}`,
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
        `keelson add: "${given}" is not a pack or bundle name; give <source>/<name>, or <source>/<pack>@<version>, such as dev/example-pack@1.0.0.\n\n${usage}`,
      );
      return 2;
    }
    const policy = collisionPolicy(values?.collisions);
    if (policy === undefined) {
      io.err(
        `${collisionsUsage("add", values?.collisions as string)}\n\n${usage}`,
      );
      return 2;
    }
    return addPack(name, version, globals, io, policy);
  },
};
