// Updating installed packs (docs/spec/lockfile-and-updates.md, "Version
// selection", "Update flow", "Conflicts"): which version each pack moves
// to, the plan that installs those versions with the packs they newly
// require, and what is left undone and why. `update` and `outdated` show
// this plan; `add` on an installed pack runs it for that pack (ADR 0046).
//
// Each pack is planned as a unit with the packs its new version requires
// (ADR 0045). A unit refused for a local edit or a collision, or one that
// needs a yes that a run without questions cannot give, is left undone and
// the rest applies. A validation error, or any other refusal, stops the
// whole update.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { KeelsonConfig } from "../formats/config.ts";
import {
  CHECKS_FOLDER,
  HOOKS_FOLDER,
  SKILLS_FOLDER,
} from "../formats/install-paths.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import type { SourceKind } from "../formats/primitives.ts";
import { scriptLanguages } from "../validator/pack-checks.ts";
import type { CommandIo, GlobalOptions } from "./command.ts";
import { generatedFiles } from "./generated.ts";
import {
  collect,
  dateOf,
  memberNotes,
  questionOf,
  refusalError,
  writtenFiles,
  type Member,
} from "./install-members.ts";
import {
  planInstall,
  type InstallPlan,
  type InstallPrompt,
  type Refusal,
  type RefusalCode,
} from "./install-plan.ts";
import { packReader, type PackReader, type ReadPack } from "./pack-reader.ts";
import { runPlan, type Plan } from "./plan.ts";
import type { ResolvedPack } from "./resolver.ts";
import { unifiedDiff } from "./unified-diff.ts";
import { updateChoice } from "./versions.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** One installed pack to update. */
export interface UpdateTarget {
  /** Its namespaced name, a key of the lockfile's `packs`. */
  readonly name: string;
  /**
   * The version `add <pack>@<version>` names: the pack moves to it without
   * the major question, up or down, and is pinned at it (ADR 0046).
   */
  readonly version?: string;
}

export interface UpdateInput {
  /** The keelson file as the command leaves it, such as without a pin `add` removes. */
  readonly config: KeelsonConfig;
  readonly lockfile: Lockfile;
  /** The packs to update, in the order to show them. */
  readonly targets: readonly UpdateTarget[];
  /**
   * True when the run may ask: a new major version, script consent and a
   * local folder's hooks, checks and MCP entries are asked about before the
   * plan is shown. False for a run that is not interactive, and for
   * `outdated`, which asks nothing.
   */
  readonly interactive: boolean;
  /** True with `--json`: what a question is about is then shown on stderr. */
  readonly json: boolean;
  /** True when the packs were named on the command line. */
  readonly named: boolean;
  /**
   * The command that runs the update, named in the way out of a yes it
   * could not get: `add` on an installed pack, or `update` (also for
   * `outdated`).
   */
  readonly command: "add" | "update";
  readonly io: CommandIo;
}

/**
 * Why a pack is left undone (docs/spec/cli.md#update):
 * - `major-version`: a newer major version was not accepted;
 * - `consent`: the new version needs a yes that was not asked for;
 * - `declined`: the person said no to a yes the new version needs, a
 *   decision that does not make the exit non-zero;
 * - `local-edit`, `name-collision`, `path-collision`: the install planner
 *   refused the pack, or a pack its new version requires.
 */
export type UndoneCode =
  | "major-version"
  | "consent"
  | "declined"
  | Extract<RefusalCode, "local-edit" | "name-collision" | "path-collision">;

/** One thing left undone for a pack. */
export interface LeftUndone {
  readonly code: UndoneCode;
  /** One sentence saying what was not done and why. */
  readonly message: string;
  /** One line per file, name or script it is about. */
  readonly details: readonly string[];
  /** One sentence saying the way out. */
  readonly fix: string;
  /**
   * For a yes to scripts: the unified diff of each script that needs it,
   * new or changed, as text (docs/spec/sources-and-trust.md#script-consent).
   */
  readonly diff?: string;
}

/** What the update does, or leaves, for one pack. */
export interface PackUpdate {
  readonly name: string;
  /** The installed version; absent for a pack the update newly installs. */
  readonly installed?: string;
  /**
   * The version the update installs: newer, the same one again for a
   * local folder that holds other content, or the one `add` names.
   * Absent when the pack stays as it is.
   */
  readonly version?: string;
  /** For a pack the update newly installs: the pack whose new version requires it. */
  readonly requiredBy?: string;
  /** The version the pack is pinned at, when it is pinned. */
  readonly pinned?: string;
  /** For a pinned pack: the newest newer version, shown as information. */
  readonly newer?: string;
  /** A newer major version that is not applied. */
  readonly major?: string;
  /** True when the installed version is no longer offered by its source. */
  readonly missing?: boolean;
  /** The files the update changes for this pack. */
  readonly changes: readonly { action: string; path: string }[];
  /** Each new or changed hook, check or script in a skill folder. */
  readonly executable: readonly string[];
  /**
   * The unified diff of each script that needed a new yes, as text, for a
   * pack the update applies.
   */
  readonly diff?: string;
  /** What is left undone for this pack, and why. */
  readonly undone: readonly LeftUndone[];
}

export interface UpdatePlan {
  /** The plan to show and apply. */
  readonly plan: Plan;
  /** Every target and every pack newly installed, in plan order. */
  readonly packs: readonly PackUpdate[];
  /**
   * True when something is left undone that makes the exit non-zero: a
   * refused pack, or a major version or a yes that a run without
   * questions left (docs/spec/cli.md#exit-codes). A no in an interactive
   * run is a decision and does not count.
   */
  readonly failed: boolean;
  /**
   * True when a pack that is not pinned has a newer version the update
   * applies or asks about (docs/spec/cli.md#outdated).
   */
  readonly behind: boolean;
}

/** What update chose for one target, before planning. */
interface Choice {
  readonly target: UpdateTarget;
  readonly locked: LockedPack;
  readonly kind: SourceKind;
  readonly pinned?: string;
  readonly newer?: string;
  readonly major?: string;
  readonly missing: boolean;
  /** The version to install and the pack read at it; absent when none. */
  readonly next?: { readonly version: string; readonly pack: ResolvedPack };
}

/** A reader that reads each pack at each version once. */
function memoized(reader: PackReader): PackReader {
  const read = new Map<string, Promise<ReadPack>>();
  return {
    versions: (name) => reader.versions(name),
    read(name, wanted) {
      const key = `${name}@${wanted ?? ""}`;
      let reading = read.get(key);
      if (reading === undefined) {
        reading = reader.read(name, wanted);
        read.set(key, reading);
      }
      return reading;
    },
  };
}

/**
 * Chooses the version `target` moves to (docs/spec/lockfile-and-updates.md#version-selection):
 * the version `add` names; nothing for a pinned pack, whose newest newer
 * version is kept as information (C8); otherwise the newest same-major
 * release, or the newest release of the newest major when an interactive
 * run says yes to it (C23). A local folder's one version at the installed
 * version installs again only when its content differs (C9). A version the
 * source no longer offers is marked missing (C10).
 */
async function choose(
  target: UpdateTarget,
  input: UpdateInput,
  reader: PackReader,
): Promise<Choice> {
  const { name } = target;
  const locked = input.lockfile.packs[name] as LockedPack;
  const { versions, kind } = await reader.versions(name);
  const offered = updateChoice(locked.version, versions);
  const base = { target, locked, kind, missing: offered.current === undefined };
  const pinned = input.config.pinned?.[name];
  let version = target.version;
  let major: string | undefined;
  if (version === undefined && pinned !== undefined) {
    const newer = (offered.major ?? offered.sameMajor)?.version;
    return { ...base, pinned, ...(newer === undefined ? {} : { newer }) };
  }
  if (version === undefined) {
    if (offered.major !== undefined) {
      const question = `Update ${name} from ${locked.version} to ${offered.major.version}, a new major version?`;
      if (input.interactive && (await input.io.ask(question)))
        version = offered.major.version;
      else major = offered.major.version;
    }
    version ??= offered.sameMajor?.version;
    if (version === undefined && kind === "local" && !base.missing)
      version = locked.version;
  }
  const withMajor = { ...base, ...(major === undefined ? {} : { major }) };
  if (
    version === undefined ||
    (version === locked.version && kind !== "local")
  ) {
    return withMajor;
  }
  const { pack } = await reader.read(name, version);
  if (version === locked.version && pack.hash === locked.hash) return withMajor;
  return { ...withMajor, next: { version, pack } };
}

/** The refusal codes that leave one pack undone; any other stops the update. */
const UNDONE_CODES: ReadonlySet<RefusalCode> = new Set([
  "local-edit",
  "name-collision",
  "path-collision",
]);

/** The command that gives a yes the run did not get for `target`. */
function againFor(target: UpdateTarget, command: "add" | "update"): string {
  if (command === "update") return `keelson update ${target.name}`;
  return `keelson add ${target.name}${target.version === undefined ? "" : `@${target.version}`}`;
}

/** A refusal of `member`, in the unit of `target`, as an item left undone. */
function undoneOf(member: Member, refusal: Refusal): LeftUndone {
  return {
    code: refusal.code as UndoneCode,
    message:
      member.reason === undefined
        ? refusal.message
        : `${member.name}, required by ${member.reason.by}: ${refusal.message}`,
    details: refusal.details,
    fix: refusal.fix,
  };
}

/** The planned units: each member's install, in plan order, with its unit. */
interface Planned {
  readonly member: Member;
  readonly unit: string;
  readonly install: InstallPlan;
}

type ScriptPrompt = Extract<InstallPrompt, { kind: "script-consent" }>;

/**
 * The unified diff of each script of `install` that its script-consent
 * prompt needs a yes for and that the install writes: the installed file
 * against the new one, labelled with the installed path and each version
 * (C27). A script the pack did not have is all added lines.
 */
function scriptDiff(root: string, install: InstallPlan): string[] {
  const prompt = install.prompts.find(
    (entry): entry is ScriptPrompt => entry.kind === "script-consent",
  );
  if (prompt === undefined) return [];
  const written = new Map<string, Uint8Array>();
  for (const change of install.changes) {
    if (change.action !== "create" && change.action !== "change") continue;
    written.set(
      change.path,
      typeof change.content === "string"
        ? new TextEncoder().encode(change.content)
        : change.content,
    );
  }
  const { previous } = install;
  const from = previous?.version ?? "not installed";
  return prompt.scripts
    .filter((script) => !script.agreed)
    .flatMap((script) => {
      const after = written.get(script.path);
      if (after === undefined) return [];
      const absolute = join(root, script.path);
      const before =
        previous !== undefined &&
        Object.hasOwn(previous.files, script.path) &&
        existsSync(absolute)
          ? readFileSync(absolute)
          : undefined;
      return unifiedDiff(
        { label: `${script.path} (${from})`, content: before },
        { label: `${script.path} (${install.entry.version})`, content: after },
      );
    });
}

/**
 * Shows what the yes `prompt` of `name` covers, the diff included, and asks
 * for it: on stdout, or on stderr with `--json` (runPlan's rule for text in
 * a JSON run).
 */
async function askYes(
  input: UpdateInput,
  name: string,
  prompt: InstallPrompt,
  diff: readonly string[],
): Promise<boolean> {
  const question = questionOf(name, prompt);
  const text = `${[
    `Needs your yes: ${question.about}:`,
    ...[...question.items, ...diff].map((line) => `  ${line}`),
  ].join("\n")}\n`;
  if (input.json) input.io.err(text);
  else input.io.out(text);
  return input.io.ask(question.question);
}

/**
 * Plans the units of `choices`, each target with the packs its new version
 * requires that are not installed, as one plan. Returns the plans; per
 * target, what is left undone; and per pack, the diff of its scripts that
 * need a new yes. A unit is left undone when any of its members is refused
 * for a local edit or a collision, or needs a yes: while `interactive` is
 * false always, otherwise when the person says no (C26). Each yes is asked
 * once, with what it covers and the diff shown first. Units left undone
 * are dropped and the rest planned again, until none is dropped, so no
 * plan counts a dropped pack as taken. Any other refusal throws, with
 * every such refusal, and nothing is written.
 */
async function planUnits(
  choices: readonly Choice[],
  input: UpdateInput,
  reader: PackReader,
): Promise<{
  planned: Planned[];
  undone: Map<string, LeftUndone[]>;
  diffs: Map<string, string>;
}> {
  const context = {
    root: input.io.cwd,
    lockfile: input.lockfile,
    date: dateOf(input.io.clock?.() ?? new Date()),
  };
  const files = { config: input.config, lockfile: input.lockfile };
  const undone = new Map<string, LeftUndone[]>();
  const answers = new Map<string, boolean>();
  const diffs = new Map<string, string>();
  let active = choices.filter((choice) => choice.next !== undefined);
  for (;;) {
    const members = new Map<string, Member>();
    const unitOf = new Map<string, string>();
    for (const { target, next } of active) {
      const version = next?.version;
      await collect(
        { name: target.name, ...(version === undefined ? {} : { version }) },
        members,
        reader,
        files,
      );
      for (const name of members.keys())
        if (!unitOf.has(name)) unitOf.set(name, target.name);
    }
    const planned: Planned[] = [];
    const taken: Record<string, LockedPack> = {};
    const fatal: { member: Member; refusals: readonly Refusal[] }[] = [];
    const dropped = new Map<string, LeftUndone[]>();
    const drop = (unit: string, items: LeftUndone[]): void => {
      dropped.set(unit, [...(dropped.get(unit) ?? []), ...items]);
    };
    for (const member of members.values()) {
      const unit = unitOf.get(member.name) as string;
      const result = planInstall({
        ...context,
        name: member.name,
        sourceKind: member.kind,
        pack: member.pack,
        requires: member.requires,
        planned: taken,
      });
      if (result.kind === "refused") {
        const stops = result.refusals.filter((r) => !UNDONE_CODES.has(r.code));
        if (stops.length > 0) fatal.push({ member, refusals: stops });
        drop(
          unit,
          result.refusals
            .filter((r) => UNDONE_CODES.has(r.code))
            .map((r) => undoneOf(member, r)),
        );
        continue;
      }
      const { plan } = result;
      taken[member.name] = plan.entry;
      planned.push({ member, unit, install: plan });
      if (plan.upToDate || plan.prompts.length === 0) continue;
      const choice = active.find(({ target }) => target.name === unit);
      const again = againFor(choice?.target ?? { name: unit }, input.command);
      const diff = scriptDiff(context.root, plan);
      if (diff.length > 0) diffs.set(member.name, diff.join("\n"));
      for (const [i, prompt] of plan.prompts.entries()) {
        const question = questionOf(member.name, prompt);
        const shown = {
          details: question.items,
          ...(prompt.kind === "script-consent" && diff.length > 0
            ? { diff: diff.join("\n") }
            : {}),
        };
        if (!input.interactive) {
          drop(unit, [
            {
              code: "consent",
              message: `Needs your yes: ${question.about}.`,
              fix: `Run ${again} in a terminal and answer yes to apply it.`,
              ...shown,
            },
          ]);
          continue;
        }
        const key = `${member.name}@${member.pack.version}#${i}`;
        let yes = answers.get(key);
        if (yes === undefined) {
          yes = await askYes(
            input,
            member.name,
            prompt,
            prompt.kind === "script-consent" ? diff : [],
          );
          answers.set(key, yes);
        }
        if (!yes) {
          drop(unit, [
            {
              code: "declined",
              message: `You said no to ${question.about}.`,
              fix: `Run ${again} and answer yes to apply it.`,
              ...shown,
            },
          ]);
          break;
        }
      }
    }
    if (fatal.length > 0) {
      throw refusalError(
        "The packs cannot be updated, and nothing was changed.",
        "Resolve each reason above, then run the command again.",
        fatal,
      );
    }
    if (dropped.size === 0) return { planned, undone, diffs };
    for (const [unit, items] of dropped) undone.set(unit, items);
    active = active.filter((choice) => !dropped.has(choice.target.name));
  }
}

/** Each new or changed hook, check or script in a skill folder among `changes`. */
function executableChanges(changes: readonly FileChange[]): string[] {
  const found: string[] = [];
  for (const change of changes) {
    if (change.action !== "create" && change.action !== "change") continue;
    const { path } = change;
    const bytes =
      typeof change.content === "string"
        ? new TextEncoder().encode(change.content)
        : change.content;
    const kind = path.startsWith(`${HOOKS_FOLDER}/`)
      ? "hook"
      : path.startsWith(`${CHECKS_FOLDER}/`)
        ? "check"
        : path.startsWith(`${SKILLS_FOLDER}/`) &&
            scriptLanguages(path, bytes) !== undefined
          ? "script"
          : undefined;
    if (kind === undefined) continue;
    found.push(
      `${change.action === "create" ? "new" : "changed"} ${kind} ${path}`,
    );
  }
  return found;
}

/** A plan's changes as the report lists them. */
function listed(changes: readonly FileChange[]): PackUpdate["changes"] {
  return changes.map(({ action, path }) => ({ action, path }));
}

/** The report of every target and every newly installed pack, in plan order. */
function reportOf(
  choices: readonly Choice[],
  planned: readonly Planned[],
  undone: ReadonlyMap<string, readonly LeftUndone[]>,
  diffs: ReadonlyMap<string, string>,
): PackUpdate[] {
  const diffOf = (name: string): { diff?: string } => {
    const diff = diffs.get(name);
    return diff === undefined ? {} : { diff };
  };
  const packs: PackUpdate[] = [];
  for (const choice of choices) {
    const { name } = choice.target;
    const own = planned.find((entry) => entry.member.name === name);
    const items: LeftUndone[] = [...(undone.get(name) ?? [])];
    if (choice.major !== undefined) {
      items.unshift({
        code: "major-version",
        message: `${choice.major}, a new major version, is not applied.`,
        details: [],
        fix: "Run keelson update in a terminal and answer yes to apply it.",
      });
    }
    packs.push({
      name,
      installed: choice.locked.version,
      ...(choice.next === undefined ? {} : { version: choice.next.version }),
      ...(choice.pinned === undefined ? {} : { pinned: choice.pinned }),
      ...(choice.newer === undefined ? {} : { newer: choice.newer }),
      ...(choice.major === undefined ? {} : { major: choice.major }),
      ...(choice.missing ? { missing: true } : {}),
      changes: listed(own?.install.changes ?? []),
      executable: executableChanges(own?.install.changes ?? []),
      ...(own === undefined ? {} : diffOf(name)),
      undone: items,
    });
    for (const { member, unit, install } of planned) {
      if (member.reason === undefined || unit !== name) continue;
      packs.push({
        name: member.name,
        version: member.pack.version,
        requiredBy: member.reason.by,
        changes: listed(install.changes),
        executable: executableChanges(install.changes),
        ...diffOf(member.name),
        undone: [],
      });
    }
  }
  return packs;
}

/** The summary lines: what each pack changes, then what is left undone. */
function summaryOf(packs: readonly PackUpdate[]): string[] {
  const updates: string[] = [];
  const left: string[] = [];
  for (const pack of packs) {
    if (pack.version !== undefined && pack.undone.every(isMajor)) {
      updates.push(
        pack.requiredBy !== undefined
          ? `  ${pack.name} ${pack.version}, new, required by ${pack.requiredBy}`
          : pack.version === pack.installed
            ? `  ${pack.name} ${pack.version} again: its source holds other content at the same version`
            : `  ${pack.name} ${pack.installed} -> ${pack.version}`,
        ...pack.changes.map(({ action, path }) => `    ${action}  ${path}`),
        ...pack.executable.map((line) => `    executable change: ${line}`),
        ...indented(pack.diff),
      );
    }
    for (const item of pack.undone) {
      const moving =
        pack.version === undefined || item.code === "major-version"
          ? ""
          : ` ${pack.installed} -> ${pack.version}`;
      left.push(
        `  ${pack.name}${moving}: ${item.message}`,
        ...item.details.map((detail) => `    ${detail}`),
        ...indented(item.diff),
        `    Fix: ${item.fix}`,
      );
    }
  }
  return [
    ...(updates.length === 0 ? [] : ["Updates:", ...updates]),
    ...(left.length === 0 ? [] : ["Left undone:", ...left]),
  ];
}

/** The lines of a diff, indented under a pack. */
function indented(diff: string | undefined): string[] {
  return diff === undefined
    ? []
    : diff.split("\n").map((line) => `    ${line}`);
}

function isMajor(item: LeftUndone): boolean {
  return item.code === "major-version";
}

/** The notes about pinned packs and versions gone from their source. */
function infoNotes(choices: readonly Choice[], named: boolean): string[] {
  const notes: string[] = [];
  for (const { target, locked, pinned, newer, missing } of choices) {
    if (pinned !== undefined && (named || newer !== undefined)) {
      notes.push(
        `${target.name} is pinned at ${pinned}${newer === undefined ? "" : `, and ${newer} is available`}, so update leaves it alone; keelson add ${target.name} unpins it and updates it.`,
      );
    }
    if (missing) {
      notes.push(
        `${target.name} ${locked.version} is no longer offered by its source; its installed files stay.`,
      );
    }
  }
  return notes;
}

/**
 * The update of `input.targets` as one plan (docs/spec/lockfile-and-updates.md#update-flow).
 * Lists each source once and checks it for moved tags, chooses each
 * target's version ({@link choose}), reads and validates each chosen
 * version, and plans the units ({@link planUnits}). The plan writes each
 * applied pack's files, deleting those its new version no longer has with
 * the folders that leaves empty; the keelson file, with each newly required
 * pack added to `packs` (ADR 0045) and each target `add` names pinned at
 * its version; and the lockfile, the runner and the `.gitattributes`
 * block, each pack keeping its `via`. A plan that changes no pack and not
 * the keelson file changes nothing. Throws a CommandError when a step
 * fails; nothing is written then.
 */
export async function planUpdates(input: UpdateInput): Promise<UpdatePlan> {
  const { config, lockfile, io } = input;
  const reader = memoized(packReader(config, lockfile, io));
  const choices: Choice[] = [];
  for (const target of input.targets)
    choices.push(await choose(target, input, reader));
  const { planned, undone, diffs } = await planUnits(choices, input, reader);
  const packs = reportOf(choices, planned, undone, diffs);

  const locked: Record<string, LockedPack> = { ...lockfile.packs };
  for (const { install } of planned) {
    const via = install.previous?.via;
    locked[install.name] =
      via === undefined ? install.entry : { ...install.entry, via };
  }
  const added = planned
    .filter(({ member }) => member.reason !== undefined)
    .map(({ member }) => member.name);
  const pins = choices
    .filter(({ target }) => target.version !== undefined)
    .filter(({ target }) => !undone.has(target.name))
    .map(({ target }) => [target.name, target.version as string] as const);
  const configChange = writeChange(
    io.cwd,
    CONFIG_PATH,
    renderConfig({
      ...config,
      ...(added.length === 0
        ? {}
        : { packs: [...(config.packs ?? []), ...added] }),
      ...(pins.length === 0
        ? {}
        : { pinned: { ...config.pinned, ...Object.fromEntries(pins) } }),
    }),
  );
  const installs = planned.map(({ install }) => install);
  const changed =
    configChange !== undefined || installs.some((install) => !install.upToDate);
  const generated = changed
    ? generatedFiles({
        root: io.cwd,
        lockfile,
        packs: locked,
        written: writtenFiles(installs),
      }).changes
    : [];
  const changes: FileChange[] = changed
    ? [
        ...installs.flatMap((install) => install.changes),
        ...(configChange === undefined ? [] : [configChange]),
        ...generated,
      ]
    : [];

  const plan: Plan = {
    summary: summaryOf(packs),
    changes,
    notes: [
      ...infoNotes(choices, input.named),
      ...planned.flatMap(({ member, install }) => memberNotes(member, install)),
    ],
    warnings: installs.flatMap((install) => install.warnings),
    data: { packs },
  };
  return {
    plan,
    packs,
    failed:
      [...undone.values()].some((items) =>
        items.some((item) => item.code !== "declined"),
      ) ||
      (!input.interactive && choices.some((c) => c.major !== undefined)),
    behind: packs.some(
      (pack) =>
        pack.installed !== undefined &&
        pack.pinned === undefined &&
        (pack.version !== undefined || pack.major !== undefined),
    ),
  };
}

/**
 * Plans the update of `input` and applies it through runPlan. Before
 * anything is shown, `check` may throw a CommandError to refuse the plan as
 * a whole; nothing is written then. Returns the exit code: runPlan's, or 1
 * when something was left undone that makes it non-zero
 * (UpdatePlan.failed).
 */
export async function applyUpdates(
  input: UpdateInput,
  globals: GlobalOptions,
  check: (update: UpdatePlan) => void = () => undefined,
): Promise<number> {
  const update = await planUpdates(input);
  check(update);
  const { exitCode } = await runPlan(update.plan, globals, input.io);
  return update.failed ? 1 : exitCode;
}
