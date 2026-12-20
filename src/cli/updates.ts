// Updating installed packs and subscribed bundles
// (docs/spec/lockfile-and-updates.md, "Version selection", "Update flow",
// "Bundles as subscriptions", "Conflicts"): which version each pack and
// bundle moves to, the plan that installs those versions with the packs
// they newly require, the packs a bundle newly lists or no longer lists,
// and what is left undone and why. `update` and `outdated` show this plan;
// `add` on an installed pack runs it for that pack (ADR 0046).
//
// Each pack is planned as a unit with the packs its new version requires
// (ADR 0045), and so is each pack a bundle newly lists that the person
// accepts. A unit refused for a local edit or a collision, or one that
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
import {
  chooseBundle,
  decideBundle,
  settleRemovals,
  type BundleChoice,
  type BundleDecisions,
  type LeftUndone,
  type UndoneCode,
} from "./bundle-updates.ts";
import type { CommandIo, GlobalOptions } from "./command.ts";
import { withDeclined, withPacks, withoutPacks } from "./config-edits.ts";
import { formatReport, reportData } from "./agent-report.ts";
import { forkUpdates, type ForkUpdate } from "./fork-updates.ts";
import {
  choiceNote,
  choicesData,
  chooseCollisions,
  collisionOf,
  forksAfter,
  type Collision,
  type CollisionChoice,
} from "./collision-choice.ts";
import { generatedFiles } from "./generated.ts";
import {
  collect,
  dateOf,
  memberNotes,
  questionOf,
  reasonText,
  refusalError,
  type Member,
  type Reason,
} from "./install-members.ts";
import {
  planInstall,
  type InstallPlan,
  type InstallPrompt,
  type Refusal,
  type RefusalCode,
} from "./install-plan.ts";
import { packReader, type PackReader } from "./pack-reader.ts";
import { withFactsCheck } from "./facts-check.ts";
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
   * The subscribed bundles to update, keys of the lockfile's `bundles`, in
   * the order to show them; none when absent.
   */
  readonly bundles?: readonly string[];
  /**
   * True when the run may ask: a new major version, a pack a bundle newly
   * lists or no longer lists, script consent and a local folder's hooks,
   * checks and MCP entries are asked about before the plan is shown. False
   * for a run that is not interactive, and for `outdated`, which asks
   * nothing.
   */
  readonly interactive: boolean;
  /** True with `--json`: what a question is about is then shown on stderr. */
  readonly json: boolean;
  /**
   * The forks to report, names in the lockfile's `forks`, in the order to
   * show them; none when absent (ADR 0071).
   */
  readonly forks?: readonly string[];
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

export type { LeftUndone, UndoneCode };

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
  /** For a pack the update newly installs: the bundle it comes through. */
  readonly via?: string;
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

/** What the update does, or leaves, for one subscribed bundle. */
export interface BundleUpdate {
  readonly name: string;
  /** The locked version. */
  readonly installed: string;
  /** The version the update moves it to; absent when it stays. */
  readonly version?: string;
  /** A newer major version that is not applied. */
  readonly major?: string;
  /** True when the locked version is no longer offered by its source. */
  readonly missing?: boolean;
  /** The packs it newly lists that are not installed or declined. */
  readonly offered: readonly string[];
  /** The offered packs said no to, recorded under `declined`. */
  readonly declined: readonly string[];
  /**
   * The packs that came through it that it no longer lists and that the
   * update removes, with the files it deletes, or keeps as direct packs.
   */
  readonly dropped: readonly {
    readonly name: string;
    readonly outcome: "removed" | "kept";
    readonly changes: readonly { action: string; path: string }[];
  }[];
  /** What is left undone for this bundle and its packs, and why. */
  readonly undone: readonly LeftUndone[];
}

export interface UpdatePlan {
  /** The plan to show and apply. */
  readonly plan: Plan;
  /** Every target and every pack newly installed, in plan order. */
  readonly packs: readonly PackUpdate[];
  /** Every bundle updated, in plan order. */
  readonly bundles: readonly BundleUpdate[];
  /** Every fork reported, in plan order; they never change the exit code. */
  readonly forks: readonly ForkUpdate[];
  /**
   * True when something is left undone that makes the exit non-zero: a
   * refused pack, or a major version or a yes that a run without
   * questions left (docs/spec/cli.md#exit-codes). A no in an interactive
   * run is a decision and does not count.
   */
  readonly failed: boolean;
  /**
   * True when the update would apply or ask about something
   * (docs/spec/cli.md#outdated): a newer version of a pack that is not
   * pinned or of a bundle, a pack a bundle offers, or a pack a bundle no
   * longer lists.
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

/** A refusal of `member`, in its unit, as an item left undone. */
function undoneOf(member: Member, refusal: Refusal): LeftUndone {
  return {
    code: refusal.code as UndoneCode,
    message:
      member.reason?.kind === "required"
        ? `${member.name}, ${reasonText(member.reason)}: ${refusal.message}`
        : refusal.message,
    details: refusal.details,
    fix: refusal.fix,
  };
}

/**
 * One unit to plan: a pack the update installs, with the packs it requires.
 * Either an installed pack at its new version, or a pack a bundle newly
 * lists that the person accepted, at its newest version.
 */
interface Unit {
  /** The pack's namespaced name; the unit is named by it. */
  readonly name: string;
  /** The version to read; the reader's choice when absent. */
  readonly version?: string;
  /** For a pack a bundle newly lists: the bundle, as its reason. */
  readonly reason?: Reason;
  /** The command that gives a yes the run did not get. */
  readonly again: string;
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
 * Plans `units`, each with the packs it requires that are not installed,
 * as one plan. Returns the plans; per unit, what is left undone; and per
 * pack, the diff of its scripts that need a new yes. A unit is left
 * undone when any of its members is refused for a local edit or a
 * collision, or needs a yes: while `interactive` is false always,
 * otherwise when the person says no (C26). Each yes is asked once, with
 * what it covers and the diff shown first. A member refused only for names
 * that project-owned content uses is asked about in an interactive run
 * (chooseCollisions, ADR 0067): a keep leaves its unit undone as declined,
 * and the unit and the member are returned in `kept`, so a bundle's pack
 * that requires a pack kept out is declined too; replacing plans it again
 * over that content. Units left undone are dropped
 * and the rest planned again, until none is dropped, so no plan counts a
 * dropped pack as taken. Any other refusal throws, with every such
 * refusal, and nothing is written.
 */
async function planUnits(
  units: readonly Unit[],
  input: UpdateInput,
  reader: PackReader,
): Promise<{
  planned: Planned[];
  undone: Map<string, LeftUndone[]>;
  diffs: Map<string, string>;
  choices: CollisionChoice[];
  kept: Set<string>;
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
  const chosen = new Map<string, CollisionChoice>();
  const kept = new Set<string>();
  const replaceOf = (pack: string): Set<string> =>
    new Set(
      [...chosen.values()]
        .filter((c) => c.pack === pack && c.choice === "replace")
        .map((c) => c.path),
    );
  let active = [...units];
  for (;;) {
    let replanned = false;
    const members = new Map<string, Member>();
    const unitOf = new Map<string, string>();
    for (const { name: start, version, reason } of active) {
      await collect(
        [
          {
            name: start,
            ...(version === undefined ? {} : { version }),
            ...(reason === undefined ? {} : { reason }),
          },
        ],
        members,
        reader,
        files,
      );
      for (const name of members.keys())
        if (!unitOf.has(name)) unitOf.set(name, start);
    }
    const planned: Planned[] = [];
    const taken: Record<string, LockedPack> = {};
    const fatal: { member: Member; refusals: readonly Refusal[] }[] = [];
    const dropped = new Map<string, LeftUndone[]>();
    const drop = (unit: string, items: LeftUndone[]): void => {
      dropped.set(unit, [...(dropped.get(unit) ?? []), ...items]);
    };
    const alongside = [...members.values()];
    for (const member of alongside) {
      const unit = unitOf.get(member.name) as string;
      const result = planInstall({
        ...context,
        name: member.name,
        sourceKind: member.kind,
        pack: member.pack,
        requires: member.requires,
        planned: taken,
        alongside,
        replace: replaceOf(member.name),
      });
      if (result.kind === "refused") {
        const stops = result.refusals.filter((r) => !UNDONE_CODES.has(r.code));
        if (stops.length > 0) fatal.push({ member, refusals: stops });
        const collisions = result.refusals.map((r) =>
          collisionOf(member.name, r),
        );
        if (input.interactive && !collisions.includes(undefined)) {
          const choices = await chooseCollisions(
            collisions as Collision[],
            { interactive: true, json: input.json, io: input.io },
            chosen,
          );
          const keep = choices.find((choice) => choice.choice === "keep");
          if (keep === undefined) {
            replanned = true;
            continue;
          }
          const again = (active.find(({ name }) => name === unit) as Unit)
            .again;
          kept.add(unit);
          kept.add(member.name);
          drop(unit, [
            {
              code: "declined",
              message:
                member.name === unit
                  ? `You kept your ${keep.kind} ${keep.name}, which ${member.name} also uses.`
                  : `${unit} requires ${member.name}, which you kept out: you kept your ${keep.kind} ${keep.name}, which ${member.name} also uses.`,
              details: [keep.path],
              fix: `Run ${again} in a terminal and choose to replace yours to apply it.`,
            },
          ]);
          continue;
        }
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
      const again = (active.find(({ name }) => name === unit) as Unit).again;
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
    if (dropped.size === 0 && !replanned)
      return { planned, undone, diffs, choices: [...chosen.values()], kept };
    for (const [unit, items] of dropped) undone.set(unit, items);
    active = active.filter(({ name }) => !dropped.has(name));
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

/** The report entries of the packs `unit` newly installs because they are required. */
function requiredOf(
  unit: string,
  planned: readonly Planned[],
  diffOf: (name: string) => { diff?: string },
): PackUpdate[] {
  return planned
    .filter(
      ({ member, unit: of }) =>
        of === unit && member.reason?.kind === "required",
    )
    .map(({ member, install }) => ({
      name: member.name,
      version: member.pack.version,
      requiredBy: (member.reason as Reason).by,
      changes: listed(install.changes),
      executable: executableChanges(install.changes),
      ...diffOf(member.name),
      undone: [],
    }));
}

/**
 * The report of every target, then of every pack a bundle newly lists that
 * the person accepted, each followed by the packs it newly requires, in
 * plan order.
 */
function reportOf(
  choices: readonly Choice[],
  offered: readonly Unit[],
  units: {
    planned: readonly Planned[];
    undone: ReadonlyMap<string, readonly LeftUndone[]>;
    diffs: ReadonlyMap<string, string>;
  },
): PackUpdate[] {
  const { planned, undone, diffs } = units;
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
    packs.push(...requiredOf(name, planned, diffOf));
  }
  for (const unit of offered) {
    const own = planned.find(
      (entry) => entry.member.name === unit.name && entry.unit === unit.name,
    );
    packs.push({
      name: unit.name,
      ...(own === undefined ? {} : { version: own.member.pack.version }),
      via: (unit.reason as Reason).by,
      changes: listed(own?.install.changes ?? []),
      executable: executableChanges(own?.install.changes ?? []),
      ...(own === undefined ? {} : diffOf(unit.name)),
      undone: undone.get(unit.name) ?? [],
    });
    packs.push(...requiredOf(unit.name, planned, diffOf));
  }
  return packs;
}

/** The line that names what the update does with a pack it applies. */
function updateLine(pack: PackUpdate): string {
  if (pack.requiredBy !== undefined)
    return `  ${pack.name} ${pack.version}, new, required by ${pack.requiredBy}`;
  if (pack.via !== undefined)
    return `  ${pack.name} ${pack.version}, new, through the bundle ${pack.via}`;
  if (pack.version === pack.installed)
    return `  ${pack.name} ${pack.version} again: its source holds other content at the same version`;
  return `  ${pack.name} ${pack.installed} -> ${pack.version}`;
}

/** The lines of one item left undone for `subject`. */
function undoneLines(subject: string, item: LeftUndone): string[] {
  return [
    `  ${subject}: ${item.message}`,
    ...item.details.map((detail) => `    ${detail}`),
    ...indented(item.diff),
    `    Fix: ${item.fix}`,
  ];
}

/** The lines that say what the update does with one bundle; none when nothing. */
function bundleLines(bundle: BundleUpdate): string[] {
  const lines = [
    ...bundle.dropped.flatMap(({ name, outcome, changes }) =>
      outcome === "removed"
        ? [
            `    ${name} is removed: the bundle no longer lists it`,
            ...changes.map(({ action, path }) => `      ${action}  ${path}`),
          ]
        : [
            `    ${name} stays, as a direct pack: the bundle no longer lists it`,
          ],
    ),
    ...bundle.declined.map(
      (name) => `    ${name} is declined, and not offered again`,
    ),
  ];
  if (bundle.version === undefined && lines.length === 0) return [];
  const moving = bundle.version === undefined ? "" : ` -> ${bundle.version}`;
  return [`  bundle ${bundle.name} ${bundle.installed}${moving}`, ...lines];
}

/**
 * The summary lines: what each bundle and each pack changes, then what is
 * left undone.
 */
function summaryOf(
  bundles: readonly BundleUpdate[],
  packs: readonly PackUpdate[],
): string[] {
  const updates: string[] = bundles.flatMap(bundleLines);
  const left: string[] = bundles.flatMap((bundle) =>
    bundle.undone.flatMap((item) => undoneLines(`bundle ${bundle.name}`, item)),
  );
  for (const pack of packs) {
    if (pack.version !== undefined && pack.undone.every(isMajor)) {
      updates.push(
        updateLine(pack),
        ...pack.changes.map(({ action, path }) => `    ${action}  ${path}`),
        ...pack.executable.map((line) => `    executable change: ${line}`),
        ...indented(pack.diff),
      );
    }
    for (const item of pack.undone) {
      const moving =
        pack.version === undefined ||
        pack.installed === undefined ||
        item.code === "major-version"
          ? ""
          : ` ${pack.installed} -> ${pack.version}`;
      left.push(...undoneLines(`${pack.name}${moving}`, item));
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
function infoNotes(
  choices: readonly Choice[],
  bundles: readonly BundleChoice[],
  named: boolean,
): string[] {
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
  for (const { name, locked, missing } of bundles) {
    if (missing) {
      notes.push(
        `The bundle ${name} ${locked.version} is no longer offered by its source; its packs stay installed.`,
      );
    }
  }
  return notes;
}

/** The bundles' choices and decisions, and what they add up to. */
interface BundlePlan {
  readonly choices: readonly BundleChoice[];
  readonly decisions: readonly BundleDecisions[];
  /** Each pack said yes to removing, with the bundle that dropped it. */
  readonly removing: ReadonlyMap<string, string>;
  /** The packs kept as direct packs. */
  readonly keeping: readonly string[];
  /** The offered packs said yes to, as units. */
  readonly units: readonly Unit[];
}

/**
 * Chooses each bundle's version and asks about its packs, bundle by bundle
 * ({@link chooseBundle}, {@link decideBundle}).
 */
async function planBundles(
  input: UpdateInput,
  reader: PackReader,
): Promise<BundlePlan> {
  const choices: BundleChoice[] = [];
  const decisions: BundleDecisions[] = [];
  const seen = new Set<string>();
  for (const name of input.bundles ?? []) {
    const choice = await chooseBundle(name, input, reader);
    choices.push(choice);
    decisions.push(await decideBundle(choice, input, seen));
  }
  const removing = new Map<string, string>();
  const units: Unit[] = [];
  choices.forEach(({ name }, i) => {
    const decided = decisions[i] as BundleDecisions;
    for (const pack of decided.remove) removing.set(pack, name);
    for (const pack of decided.accepted) {
      units.push({
        name: pack,
        reason: { kind: "bundle", by: name },
        again: `keelson update ${name}`,
      });
    }
  });
  return {
    choices,
    decisions,
    removing,
    keeping: decisions.flatMap((decided) => decided.keep),
    units,
  };
}

/**
 * The update of `input.targets` and `input.bundles` as one plan
 * (docs/spec/lockfile-and-updates.md#update-flow). Lists each source once
 * and checks it for moved tags; chooses each bundle's version and asks
 * about the packs it newly lists or no longer lists ({@link planBundles});
 * chooses each target's version ({@link choose}), leaving out a pack to be
 * removed; reads and validates each chosen version; and plans the units
 * ({@link planUnits}). A pack the bundle no longer lists is removed only
 * when no pack that stays requires it and none of its files was edited
 * (settleRemovals).
 *
 * The plan writes each applied pack's files, deleting those its new
 * version no longer has with the folders that leaves empty; deletes each
 * removed pack's files; the keelson file, with each newly required pack
 * and each kept pack added to `packs` (ADR 0045), each removed pack taken
 * out, each offered pack said no to recorded under `declined`, and each
 * target `add` names pinned at its version; and the lockfile, with each
 * bundle's new version and commit, each newly offered pack with its bundle
 * as `via`, each kept pack without one, and every other pack keeping its
 * `via`; and the runner and the `.gitattributes` block. A plan that changes
 * something gets the install-time facts check for each pack whose version
 * or content it changes, which asks only when `input.interactive`
 * (withFactsCheck, ADR 0070). A plan that changes nothing changes no file.
 * Throws a CommandError when a step fails;
 * nothing is written then.
 */
export async function planUpdates(input: UpdateInput): Promise<UpdatePlan> {
  const { config, lockfile, io } = input;
  const reader = packReader(config, lockfile, io);
  const forked = await forkUpdates(input.forks ?? [], {
    root: io.cwd,
    config,
    lockfile,
    reader,
    named: input.named,
  });
  const bundled = await planBundles(input, reader);
  const choices: Choice[] = [];
  for (const target of input.targets) {
    if (!bundled.removing.has(target.name))
      choices.push(await choose(target, input, reader));
  }
  const units: Unit[] = [
    ...choices
      .filter((choice) => choice.next !== undefined)
      .map((choice) => ({
        name: choice.target.name,
        version: (choice.next as { version: string }).version,
        again: againFor(choice.target, input.command),
      })),
    ...bundled.units,
  ];
  const {
    planned,
    undone,
    diffs,
    choices: collided,
    kept,
  } = await planUnits(units, input, reader);
  const packs = reportOf(choices, bundled.units, { planned, undone, diffs });

  const locked: Record<string, LockedPack> = { ...lockfile.packs };
  for (const { member, install } of planned) {
    const via =
      member.reason?.kind === "bundle"
        ? member.reason.by
        : install.previous?.via;
    locked[install.name] =
      via === undefined ? install.entry : { ...install.entry, via };
  }
  for (const name of bundled.keeping) {
    const {
      version,
      commit,
      hash,
      requires,
      mcp,
      hooks,
      checks,
      facts,
      files,
      consent,
    } = locked[name] as LockedPack;
    locked[name] = {
      version,
      commit,
      hash,
      ...(requires === undefined ? {} : { requires }),
      ...(mcp === undefined ? {} : { mcp }),
      ...(hooks === undefined ? {} : { hooks }),
      ...(checks === undefined ? {} : { checks }),
      ...(facts === undefined ? {} : { facts }),
      files,
      ...(consent === undefined ? {} : { consent }),
    };
  }
  const settled = settleRemovals(
    io.cwd,
    [...bundled.removing.keys()],
    lockfile.packs,
    locked,
    bundled.removing,
  );
  const remaining = Object.fromEntries(
    Object.entries(locked).filter(([name]) => !settled.removed.has(name)),
  );

  const bundles = bundleReport(bundled, settled);
  const lockedBundles = { ...lockfile.bundles };
  for (const { name, next } of bundled.choices) {
    if (next !== undefined) lockedBundles[name] = next;
  }

  const added = planned
    .filter(({ member }) => member.reason?.kind === "required")
    .map(({ member }) => member.name);
  const pins = choices
    .filter(({ target }) => target.version !== undefined)
    .filter(({ target }) => !undone.has(target.name))
    .map(({ target }) => [target.name, target.version as string] as const);
  let written = withoutPacks(
    withPacks(config, [...added, ...bundled.keeping]),
    [...settled.removed.keys()],
  );
  const keptOffered = (bundle: string): string[] =>
    bundled.units
      .filter((unit) => kept.has(unit.name) && unit.reason?.by === bundle)
      .map((unit) => unit.name);
  bundled.choices.forEach(({ name }, i) => {
    written = withDeclined(written, name, [
      ...(bundled.decisions[i] as BundleDecisions).declined,
      ...keptOffered(name),
    ]);
  });
  if (pins.length > 0) {
    written = {
      ...written,
      pinned: { ...written.pinned, ...Object.fromEntries(pins) },
    };
  }
  const configChange = writeChange(io.cwd, CONFIG_PATH, renderConfig(written));
  const installs = planned.map(({ install }) => install);
  const removals = [...settled.removed.values()];
  const changed =
    configChange !== undefined ||
    installs.some((install) => !install.upToDate) ||
    removals.length > 0 ||
    bundled.keeping.length > 0 ||
    bundled.choices.some(({ next }) => next !== undefined);
  const own: FileChange[] = [
    ...installs.flatMap((install) => install.changes),
    ...removals.flatMap((removal) => removal.changes),
    ...(configChange === undefined ? [] : [configChange]),
  ];
  const generated = changed
    ? generatedFiles({
        root: io.cwd,
        lockfile,
        config: written,
        packs: remaining,
        bundles: lockedBundles,
        changes: own,
        ...(collided.some((choice) => choice.choice === "replace")
          ? { forks: forksAfter(lockfile, collided) }
          : {}),
      })
    : undefined;
  const changes: FileChange[] =
    generated === undefined ? [] : [...own, ...generated.changes];

  const unchecked: Plan = {
    summary: summaryOf(bundles, packs),
    changes,
    ...(generated === undefined
      ? {}
      : { report: formatReport(generated.report) }),
    notes: [
      ...infoNotes(choices, bundled.choices, input.named),
      ...collided.filter((c) => c.choice === "replace").map(choiceNote),
      ...forked.notes,
      ...planned.flatMap(({ member, install }) => memberNotes(member, install)),
      ...removals.flatMap((removal) => removal.notes),
      ...(generated?.notes ?? []),
      ...(generated?.report.notes ?? []),
    ],
    warnings: [
      ...installs.flatMap((install) => install.warnings),
      ...(generated?.warnings ?? []),
    ],
    data: {
      packs,
      bundles,
      forks: forked.forks,
      ...(collided.length === 0 ? {} : { collisions: choicesData(collided) }),
      ...(generated === undefined ? {} : reportData(generated.report)),
    },
  };
  const plan =
    generated === undefined
      ? unchecked
      : await withFactsCheck(
          unchecked,
          planned
            .filter(({ install }) => !install.upToDate)
            .map(({ install }) => [install.name, install.entry]),
          { interactive: input.interactive, io },
        );
  return {
    plan,
    packs,
    bundles,
    forks: forked.forks,
    failed:
      [...undone.values()].some((items) =>
        items.some((item) => item.code !== "declined"),
      ) ||
      bundles.some((bundle) => bundle.undone.some((item) => !isMajor(item))) ||
      (!input.interactive &&
        [...choices, ...bundled.choices].some((c) => c.major !== undefined)),
    behind:
      bundles.some(
        (bundle) =>
          bundle.version !== undefined ||
          bundle.major !== undefined ||
          bundle.undone.some(
            (item) => item.code === "offered" || item.code === "dropped",
          ),
      ) ||
      packs.some(
        (pack) =>
          pack.installed !== undefined &&
          pack.pinned === undefined &&
          (pack.version !== undefined || pack.major !== undefined),
      ),
  };
}

/** The report of every bundle, in plan order. */
function bundleReport(
  bundled: BundlePlan,
  settled: ReturnType<typeof settleRemovals>,
): BundleUpdate[] {
  return bundled.choices.map((choice, i) => {
    const decided = bundled.decisions[i] as BundleDecisions;
    const undone: LeftUndone[] = [];
    if (choice.major !== undefined) {
      undone.push({
        code: "major-version",
        message: `${choice.major}, a new major version, is not applied.`,
        details: [],
        fix: "Run keelson update in a terminal and answer yes to apply it.",
      });
    }
    undone.push(...decided.undone);
    for (const name of decided.remove)
      undone.push(...(settled.refused.get(name) ?? []));
    return {
      name: choice.name,
      installed: choice.locked.version,
      ...(choice.next === undefined ? {} : { version: choice.next.version }),
      ...(choice.major === undefined ? {} : { major: choice.major }),
      ...(choice.missing ? { missing: true } : {}),
      offered: decided.offered,
      declined: decided.declined,
      dropped: [
        ...decided.remove
          .filter((name) => settled.removed.has(name))
          .map((name) => ({
            name,
            outcome: "removed" as const,
            changes: listed(settled.removed.get(name)?.changes ?? []),
          })),
        ...decided.keep.map((name) => ({
          name,
          outcome: "kept" as const,
          changes: [],
        })),
      ],
      undone,
    };
  });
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
