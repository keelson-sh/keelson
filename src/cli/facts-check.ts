// The facts installed packs need, and the install-time facts check
// (docs/spec/project-layer.md#install-time-facts-check, ADR 0070). A pack's
// needs come from its lockfile entry's `facts`: each short fact in
// `requires`, and each long fact named in `reads`. A short fact in `reads`
// is optional and not a need. A fact counts as set only at the root of the
// facts file. A long fact that a pack in the plan or the lockfile writes
// (`facts.writes`, ADR 0082) is not reported missing: its skill fills it.

import { FACTS_PATH, type Facts } from "../formats/facts.ts";
import { readFacts, readLockfile } from "../formats/keelson-files.ts";
import {
  contentOwners,
  type LockedFork,
  type LockedPack,
} from "../formats/lockfile.ts";
import { SHORT_FACT_KEYS } from "../formats/primitives.ts";
import type { CommandIo } from "./command.ts";
import {
  factKeyOf,
  factValue,
  factsErrors,
  factsText,
  withFact,
  type FactKey,
} from "./fact-values.ts";
import type { Plan } from "./plan.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** A fact that installed packs need. */
export interface NeededFact {
  /** The fact's key: a short fact key, or `docs.<name>` for a long fact. */
  readonly key: string;
  /** The packs that need it, in the order given. */
  readonly packs: readonly string[];
  /** True for a long fact, which is only reported, never asked for. */
  readonly long: boolean;
}

/**
 * The facts `packs` need, each once, in the order found: each pack's
 * `facts.requires`, then the long facts its `facts.reads` names. Short fact
 * keys in `reads` are optional and left out (ADR 0035).
 */
export function neededFacts(
  packs: readonly (readonly [string, LockedPack | LockedFork])[],
): NeededFact[] {
  const needs = new Map<string, { packs: string[]; long: boolean }>();
  const add = (key: string, pack: string, long: boolean): void => {
    const need = needs.get(key) ?? { packs: [], long };
    if (!need.packs.includes(pack)) need.packs.push(pack);
    needs.set(key, need);
  };
  for (const [name, entry] of packs) {
    for (const key of entry.facts?.requires ?? []) add(key, name, false);
    for (const read of entry.facts?.reads ?? []) {
      if (!(SHORT_FACT_KEYS as readonly string[]).includes(read))
        add(`docs.${read}`, name, true);
    }
  }
  return [...needs].map(([key, need]) => ({ key, ...need }));
}

/**
 * The facts `packs` need that the root of `facts` does not set (ADR 0070),
 * leaving out each long fact a pack in `writers` writes (ADR 0082).
 */
export function missingFacts(
  facts: Facts | undefined,
  packs: readonly (readonly [string, LockedPack])[],
  writers: readonly (readonly [string, LockedPack | LockedFork])[],
): NeededFact[] {
  const written = new Set(
    writers.flatMap(([, entry]) =>
      (entry.facts?.writes ?? []).map((name) => `docs.${name}`),
    ),
  );
  return neededFacts(packs).filter(
    (need) =>
      !(need.long && written.has(need.key)) &&
      factValue(facts, factKeyOf(need.key) as FactKey) === undefined,
  );
}

/**
 * The packs whose `facts.writes` count for the facts check (ADR 0082):
 * `packs`, the plan's, then each pack and fork of the lockfile at `root`
 * that `packs` does not name. A lockfile that cannot be read adds none.
 */
function writersOf(
  root: string,
  packs: readonly (readonly [string, LockedPack])[],
): (readonly [string, LockedPack | LockedFork])[] {
  const read = readLockfile(root);
  const locked = read.state === "valid" ? contentOwners(read.value) : [];
  const planned = new Set(packs.map(([name]) => name));
  return [...packs, ...locked.filter(([name]) => !planned.has(name))];
}

/** One note per missing fact, naming the packs that need it and the way to set it. */
function missingNotes(missing: readonly NeededFact[]): string[] {
  return missing.map((need) =>
    need.long
      ? `${need.key} has no entry in the facts file (read by ${need.packs.join(", ")}); set its path with keelson facts set ${need.key} <path>.`
      : `${need.key} is not set in the facts file (needed by ${need.packs.join(", ")}); set it with keelson facts set ${need.key} <value>.`,
  );
}

/**
 * Asks for the missing short facts (ADR 0070): one yes/no question, then a
 * plain prompt per fact. An empty answer, and an answer the facts file does
 * not allow, which gets a warning, leave the fact unset. A list key's answer
 * is split on spaces into items. Returns the facts file with the answers
 * and the facts that stay missing.
 */
async function askFacts(
  facts: Facts | undefined,
  missing: readonly NeededFact[],
  io: CommandIo,
): Promise<{
  next: Record<string, unknown> | undefined;
  remaining: NeededFact[];
  warnings: string[];
}> {
  const short = missing.filter((need) => !need.long);
  if (short.length === 0 || !(await io.ask("Enter the missing facts now?")))
    return { next: undefined, remaining: [...missing], warnings: [] };
  let next: Record<string, unknown> | undefined;
  const remaining: NeededFact[] = [];
  const warnings: string[] = [];
  for (const need of missing) {
    if (need.long) {
      remaining.push(need);
      continue;
    }
    const key = factKeyOf(need.key) as FactKey;
    const answer = (
      await io.prompt(`${need.key} (needed by ${need.packs.join(", ")}):`)
    ).trim();
    if (answer === "") {
      remaining.push(need);
      continue;
    }
    const value = key.list ? answer.split(/\s+/) : answer;
    const candidate = withFact(next ?? facts, key, value);
    if (factsErrors(candidate).length > 0) {
      warnings.push(
        `${need.key} stays unset, because the facts file does not allow the value given.`,
      );
      remaining.push(need);
      continue;
    }
    next = candidate;
  }
  return { next, remaining, warnings };
}

/**
 * `plan` with the install-time facts check for `packs`, the packs whose
 * version or content it changes (ADR 0070): a note for each fact they need
 * that the root of the facts file does not set, and `missingFacts` in its
 * data. In an interactive run, it first offers to ask for the missing short
 * facts, and writes the answers into the facts file in the same plan. A
 * missing fact never stops the plan. A facts file that is not valid is not
 * checked, with a warning. `context.facts`, when given, stands in for the
 * facts file, as adopt writes it in the same plan.
 */
export async function withFactsCheck(
  plan: Plan,
  packs: readonly (readonly [string, LockedPack])[],
  context: {
    readonly interactive: boolean;
    readonly io: CommandIo;
    /** The facts the plan writes, read in place of the facts file. */
    readonly facts?: Facts;
  },
): Promise<Plan> {
  const { io } = context;
  const read =
    context.facts === undefined
      ? readFacts(io.cwd)
      : { state: "valid" as const, value: context.facts };
  if (read.state === "invalid") {
    return {
      ...plan,
      warnings: [
        ...plan.warnings,
        `The facts file ${FACTS_PATH} is not valid, so the facts the packs need were not checked.`,
      ],
    };
  }
  const facts = read.state === "valid" ? read.value : undefined;
  const missing = missingFacts(facts, packs, writersOf(io.cwd, packs));
  const asked = context.interactive
    ? await askFacts(facts, missing, io)
    : { next: undefined, remaining: missing, warnings: [] };
  const text =
    asked.next === undefined ? undefined : factsText(facts, asked.next);
  const change =
    text === undefined ? undefined : writeChange(io.cwd, FACTS_PATH, text);
  return {
    ...plan,
    changes: change === undefined ? plan.changes : [...plan.changes, change],
    notes: [...plan.notes, ...missingNotes(asked.remaining)],
    warnings: [...plan.warnings, ...asked.warnings],
    data: { ...plan.data, missingFacts: asked.remaining },
  };
}

/**
 * `plan` with one change of the facts file: when the facts check added its
 * answers as a second change of the facts file a command writes, the
 * answers take the first one's place.
 */
export function withOneFactsChange(plan: Plan): Plan {
  const first = plan.changes.findIndex((c) => c.path === FACTS_PATH);
  const last = plan.changes.findLastIndex((c) => c.path === FACTS_PATH);
  if (first === last) return plan;
  return {
    ...plan,
    changes: plan.changes
      .map((change, i) =>
        i === first ? (plan.changes[last] as FileChange) : change,
      )
      .filter((_, i) => i !== last),
  };
}
