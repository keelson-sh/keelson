// What add and update share when they install packs read from sources: the
// packs a plan installs, with the packs they require (ADR 0022, ADR 0045),
// the questions their install asks, and the notes it shows.

import { Buffer } from "node:buffer";
import type { KeelsonConfig } from "../formats/config.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { OFFICIAL_SOURCE, type SourceKind } from "../formats/primitives.ts";
import { CommandError } from "./command.ts";
import type { InstallPlan, InstallPrompt, Refusal } from "./install-plan.ts";
import type { PackReader } from "./pack-reader.ts";
import type { PlanQuestion } from "./plan.ts";
import type { ResolvedPack } from "./resolver.ts";

/** The local date as `YYYY-MM-DD`. */
export function dateOf(time: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
}

/**
 * Why a pack other than the one named on the command line is in the plan:
 * another pack in the plan requires it, or suggests it and the person said
 * yes, or a bundle lists it and it is installed through that bundle.
 */
export interface Reason {
  readonly kind: "required" | "suggested" | "bundle";
  /** The pack that requires or suggests it, or the bundle that lists it. */
  readonly by: string;
}

/** The reason as words, such as "required by acme/notes" or "through the bundle acme/basics". */
export function reasonText(reason: Reason): string {
  return reason.kind === "bundle"
    ? `through the bundle ${reason.by}`
    : `${reason.kind} by ${reason.by}`;
}

/** One pack a plan installs, read from its source. */
export interface Member {
  /** Its namespaced name. */
  readonly name: string;
  readonly pack: ResolvedPack;
  readonly kind: SourceKind;
  /** The packs it requires, as namespaced names (ADR 0045). */
  readonly requires: readonly string[];
  /** Absent for a pack named on the command line, or one an update updates. */
  readonly reason?: Reason;
}

/** A pack to read into the plan. */
export interface Wanted {
  readonly name: string;
  /** The version to read; the reader's choice when absent. */
  readonly version?: string;
  readonly reason?: Reason;
}

/**
 * The namespaced name of a pack that a pack from `namespace` names in
 * `requires` or `suggests`: `official/<name>` is the official source's pack,
 * and a bare name is a pack of the same source (docs/spec/pack-format.md,
 * "Requires and suggests").
 */
export function dependencyName(entry: string, namespace: string): string {
  return entry.startsWith("official/") ? entry : `${namespace}/${entry}`;
}

/** The refusal for an `official/<name>` dependency when the keelson file has no official source. */
function noOfficialSource(dependant: string, name: string): CommandError {
  return new CommandError(
    `${dependant} requires ${name}, and the keelson file has no source named "official".`,
    `Run keelson source add official https://${OFFICIAL_SOURCE}, then add the pack again.`,
  );
}

/**
 * Reads the packs `starts` into `members`, each unless it is there already,
 * with every pack they require that is neither installed nor in `members`,
 * transitively, each required pack at the version the reader picks without
 * a name (ADR 0022, ADR 0045). Packs are added in the order they are found,
 * `starts` first, so a pack that is both started and required keeps the
 * reason it is started with. A required `official/<name>` is refused when
 * the keelson file has no official source.
 */
export async function collect(
  starts: readonly Wanted[],
  members: Map<string, Member>,
  reader: PackReader,
  files: { config: KeelsonConfig; lockfile: Lockfile | undefined },
): Promise<void> {
  const queue: Wanted[] = [...starts];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (members.has(next.name)) continue;
    const { reason } = next;
    if (reason?.kind === "required") {
      if (files.lockfile?.packs[next.name] !== undefined) continue;
      if (
        next.name.startsWith("official/") &&
        !Object.hasOwn(files.config.sources, "official")
      ) {
        throw noOfficialSource(reason.by, next.name);
      }
    }
    const { pack, kind } = await reader.read(next.name, next.version);
    const namespace = next.name.split("/")[0] as string;
    const requires = [
      ...new Set(
        (pack.manifest.requires ?? []).map((entry) =>
          dependencyName(entry, namespace),
        ),
      ),
    ];
    members.set(next.name, {
      name: next.name,
      pack,
      kind,
      requires,
      ...(reason === undefined ? {} : { reason }),
    });
    for (const required of requires) {
      queue.push({
        name: required,
        reason: { kind: "required", by: next.name },
      });
    }
  }
}

/** The planner's prompt as a question the plan asks. */
export function questionOf(name: string, prompt: InstallPrompt): PlanQuestion {
  if (prompt.kind === "executable-content") {
    const kinds = { hook: "hook", check: "check", mcp: "MCP entry" };
    return {
      about: `the content of ${name} that runs on its own`,
      items: prompt.entries.map((entry) =>
        [`${kinds[entry.kind]} ${entry.name}`, entry.path]
          .filter((part) => part !== undefined)
          .join("  "),
      ),
      question: `Install the content of ${name} that runs on its own?`,
    };
  }
  return {
    about: `the scripts of ${name}, which an agent may run when a skill says so`,
    items: prompt.scripts.map(
      (script) =>
        `${script.path}  ${script.size} bytes  ${script.language}${script.agreed ? "  (agreed before)" : ""}`,
    ),
    question: `Do you consent to the scripts of ${name}?`,
  };
}

/** The bytes of the pack files the plans write, by installed path. */
export function writtenFiles(
  plans: readonly InstallPlan[],
): Map<string, Uint8Array> {
  const written = new Map<string, Uint8Array>();
  for (const change of plans.flatMap((plan) => plan.changes)) {
    if (change.action === "create" || change.action === "change")
      written.set(
        change.path,
        typeof change.content === "string"
          ? Buffer.from(change.content, "utf8")
          : change.content,
      );
  }
  return written;
}

/** The notes for one member's install. */
export function memberNotes(member: Member, install: InstallPlan): string[] {
  const notes: string[] = [];
  if (member.reason?.kind === "bundle") {
    notes.push(`${member.name} is added ${reasonText(member.reason)}.`);
  } else if (member.reason !== undefined) {
    notes.push(`${member.name} is added too, ${reasonText(member.reason)}.`);
  }
  notes.push(...install.notes);
  const { hooks = [], checks = [] } = member.pack.manifest;
  if (hooks.length + checks.length > 0) {
    notes.push(
      `${member.name}'s hooks and checks are installed, but this version of keelson does not run them yet; a later version does.`,
    );
  }
  return notes;
}

/**
 * The refusals of the members of a plan, with their details and their way
 * out, as one error saying `message` and `fix`. A member read for another
 * pack is named with its reason.
 */
export function refusalError(
  message: string,
  fix: string,
  refusals: readonly { member: Member; refusals: readonly Refusal[] }[],
): CommandError {
  return new CommandError(
    message,
    fix,
    refusals.flatMap(({ member, refusals: reasons }) => [
      ...(member.reason === undefined
        ? []
        : [`${member.name}, ${reasonText(member.reason)}:`]),
      ...reasons.flatMap((refusal) => [
        refusal.message,
        ...refusal.details.map((detail) => `  ${detail}`),
        `  Fix: ${refusal.fix}`,
      ]),
    ]),
  );
}
