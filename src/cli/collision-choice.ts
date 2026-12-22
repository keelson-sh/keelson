// The question a name collision with project-owned content asks (ADR 0067):
// keep yours, the default, and the pack is not installed; or replace yours
// with the pack's. Asked per name, in a terminal only; one keep leaves the
// whole pack out, so its other names are not asked. A run without
// questions keeps every one. add, update and adopt call it. add and adopt
// first ask one question for two or more names, and take `--collisions`
// as the answer to every name (ADR 0107).

import type { LockedFork, Lockfile } from "../formats/lockfile.ts";
import type { CommandIo } from "./command.ts";
import type { OwnedCollision, Refusal } from "./install-plan.ts";

/** A collision of one pack with project-owned content. */
export interface Collision extends OwnedCollision {
  /** The pack's namespaced name. */
  readonly pack: string;
}

/** A collision with the person's choice. */
export interface CollisionChoice extends Collision {
  readonly choice: "keep" | "replace";
}

/** One answer for every name: keep the project's, or replace it with the pack's. */
export type CollisionAnswer = "keep" | "replace";

/**
 * How add and adopt settle names for a whole run (ADR 0107). `all` is the
 * answer for every skill, rule and MCP server name: `--collisions` sets it
 * before the run, and the question for two or more names sets it during
 * the run, to that answer or to `each` for one question per name. A fork
 * collision is never settled this way. The object is shared by every
 * round of one run, so {@link chooseCollisions} writes to it.
 */
export interface CollisionPolicy {
  all?: CollisionAnswer | "each";
}

/** The `--collisions` option of add and adopt, as the command table holds it. */
export const COLLISIONS_OPTION = {
  collisions: {
    value: "<keep|replace>",
    description:
      "Settle every skill, rule and MCP server name the project already uses without asking: keep the project's, or replace it with the pack's.",
  },
} as const;

/**
 * The policy a run starts with, from the value given for `--collisions`:
 * an empty one for none, and undefined for any value but `keep` and
 * `replace`, which the command reports as a usage error.
 */
export function collisionPolicy(
  value: string | undefined,
): CollisionPolicy | undefined {
  if (value === undefined) return {};
  return value === "keep" || value === "replace" ? { all: value } : undefined;
}

/** The usage error for a `--collisions` value {@link collisionPolicy} does not take. */
export function collisionsUsage(command: string, value: string): string {
  return `keelson ${command}: --collisions takes keep or replace, and "${value}" is neither.`;
}

/** True when `policy` settles `collision` without a question. */
export function settlesAll(
  policy: CollisionPolicy | undefined,
  collision: Collision,
): boolean {
  return (
    collision.kind !== "fork" &&
    (policy?.all === "keep" || policy?.all === "replace")
  );
}

/** The collision a refusal of `pack` carries, or undefined for any other refusal. */
export function collisionOf(
  pack: string,
  refusal: Refusal,
): Collision | undefined {
  return refusal.collision === undefined
    ? undefined
    : { pack, ...refusal.collision };
}

/** The key that tells one collision from another, in and across plans. */
export function collisionKey(collision: Collision): string {
  return `${collision.pack}#${collision.path}`;
}

/** What is used, as words, such as "skill review", "fork tdd" or "MCP server docs". */
function what(collision: Collision): string {
  return collision.kind === "mcp"
    ? `MCP server ${collision.name}`
    : `${collision.kind} ${collision.name}`;
}

/** Where it is, as shown: the files of an MCP server, else its path. */
function where(collision: Collision): string {
  return collision.kind === "mcp" ? collision.files.join(", ") : collision.path;
}

/** The yes/no question for `collision`; yes replaces, and no, the default, keeps. */
export function collisionQuestion(collision: Collision): string {
  if (collision.kind === "fork")
    return `${collision.pack} was forked as ${collision.name}. Replace the fork with the pack?`;
  return `The ${what(collision)} of ${collision.pack} is already used by your project at ${where(collision)}. Replace yours with the pack's?`;
}

/** The lines shown before the question: the fork's state, then the files replacing touches. */
function shownLines(collision: Collision): string[] {
  const lines: string[] = [];
  if (collision.fork !== undefined) {
    lines.push(
      collision.fork.unmodified
        ? `The fork ${collision.name} is unmodified.`
        : `The fork ${collision.name} has changes of its own; git keeps them.`,
      ...collision.fork.changed.map((line) => `  ${line}`),
    );
  }
  lines.push(
    `Replacing deletes or writes over:`,
    ...collision.files.map((path) => `  ${path}`),
  );
  return lines;
}

/** The question add and adopt ask first when two or more names are shared. */
export const ALL_QUESTION =
  "Your project already uses these names. Which do you want?";

/** The answers to {@link ALL_QUESTION}; the first, keep, is the one Enter gives. */
export const ALL_CHOICES = [
  {
    value: "keep",
    label: "Keep all of mine",
    hint: "the packs that use these names are not installed",
  },
  {
    value: "replace",
    label: "Use all of the packs'",
    hint: "yours are deleted or written over; git keeps them",
  },
  { value: "each", label: "Choose one by one" },
] as const;

/** One line for `collision` in the list shown before {@link ALL_QUESTION}. */
function listLine(collision: Collision): string {
  return `  ${what(collision)} of ${collision.pack}, at ${where(collision)}`;
}

/**
 * The choice for each of `collisions`, in order. A collision `chosen`
 * already has keeps its choice and is not asked again. In an interactive
 * run each other one is shown, on stdout or on stderr with `json`, and
 * asked with {@link collisionQuestion}: yes replaces, no keeps. Once a pack
 * has a keep, its other collisions are kept without a question, because
 * the pack is left out as a whole. A run that is not interactive keeps
 * every one and asks nothing. Each new choice is recorded in `chosen`.
 *
 * With `context.policy` (ADR 0107), an answer for every name settles each
 * skill, rule and MCP server collision without a question, in any run.
 * Without one yet, an interactive run with two or more such collisions
 * left to ask lists them and asks {@link ALL_QUESTION} once: keep and
 * replace become the policy's answer for the rest of the run, and one by
 * one leaves each to its own question. A fork is always asked on its own.
 */
export async function chooseCollisions(
  collisions: readonly Collision[],
  context: {
    readonly interactive: boolean;
    readonly json: boolean;
    readonly io: CommandIo;
    readonly policy?: CollisionPolicy;
  },
  chosen = new Map<string, CollisionChoice>(),
): Promise<CollisionChoice[]> {
  const kept = new Set(
    [...chosen.values()]
      .filter((choice) => choice.choice === "keep")
      .map((choice) => choice.pack),
  );
  const say = (text: string): void => {
    if (context.json) context.io.err(text);
    else context.io.out(text);
  };
  const { policy } = context;
  if (policy !== undefined && policy.all === undefined && context.interactive) {
    const open = collisions.filter(
      (collision) =>
        collision.kind !== "fork" &&
        !chosen.has(collisionKey(collision)) &&
        !kept.has(collision.pack),
    );
    if (open.length > 1) {
      say(`${open.map(listLine).join("\n")}\n`);
      policy.all = (await context.io.select(ALL_QUESTION, ALL_CHOICES)) as
        CollisionAnswer | "each";
    }
  }
  const choices: CollisionChoice[] = [];
  for (const collision of collisions) {
    const key = collisionKey(collision);
    let choice = chosen.get(key);
    if (choice === undefined) {
      let replace = false;
      if (settlesAll(policy, collision)) {
        replace = policy?.all === "replace" && !kept.has(collision.pack);
      } else if (context.interactive && !kept.has(collision.pack)) {
        say(`${shownLines(collision).join("\n")}\n`);
        replace = await context.io.ask(collisionQuestion(collision));
      }
      choice = { ...collision, choice: replace ? "replace" : "keep" };
      chosen.set(key, choice);
    }
    if (choice.choice === "keep") kept.add(collision.pack);
    choices.push(choice);
  }
  return choices;
}

/** The note for one choice, saying what happens to the project's content and the pack. */
export function choiceNote(choice: CollisionChoice): string {
  if (choice.kind === "fork") {
    return choice.choice === "keep"
      ? `Kept the fork ${choice.name}; ${choice.pack} is not installed.`
      : `The fork ${choice.name} is replaced by ${choice.pack}; git keeps its content.`;
  }
  return choice.choice === "keep"
    ? `Kept your ${what(choice)} at ${where(choice)}; ${choice.pack} is not installed.`
    : `Your ${what(choice)} at ${where(choice)} is replaced by ${choice.pack}'s; git keeps yours.`;
}

/** The choices as the `--json` report holds them. */
export function choicesData(choices: readonly CollisionChoice[]): {
  pack: string;
  kind: string;
  name: string;
  path: string;
  choice: string;
}[] {
  return choices.map(({ pack, kind, name, path, choice }) => ({
    pack,
    kind,
    name,
    path,
    choice,
  }));
}

/**
 * The lockfile's forks once `choices` are applied: a fork replaced as a
 * whole is gone, and a fork whose skill or rule was replaced no longer
 * records those files. Empty when no fork is left, which leaves `forks`
 * out of the lockfile.
 */
export function forksAfter(
  lockfile: Lockfile | undefined,
  choices: readonly CollisionChoice[],
): Record<string, LockedFork> {
  const replaced = choices.filter((choice) => choice.choice === "replace");
  const gone = new Set(
    replaced.filter((choice) => choice.kind === "fork").map((c) => c.name),
  );
  const files = new Set(
    replaced.filter((choice) => choice.kind !== "fork").flatMap((c) => c.files),
  );
  const forks: Record<string, LockedFork> = {};
  for (const [name, fork] of Object.entries(lockfile?.forks ?? {})) {
    if (gone.has(name)) continue;
    forks[name] = {
      ...fork,
      files: Object.fromEntries(
        Object.entries(fork.files).filter(([path]) => !files.has(path)),
      ),
    };
  }
  return forks;
}
