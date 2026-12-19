// The question a name collision with project-owned content asks (ADR 0067):
// keep yours, the default, and the pack is not installed; or replace yours
// with the pack's. Asked per name, in a terminal only; one keep leaves the
// whole pack out, so its other names are not asked. A run without
// questions keeps every one. add, update and adopt call it.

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

/**
 * The choice for each of `collisions`, in order. A collision `chosen`
 * already has keeps its choice and is not asked again. In an interactive
 * run each other one is shown, on stdout or on stderr with `json`, and
 * asked with {@link collisionQuestion}: yes replaces, no keeps. Once a pack
 * has a keep, its other collisions are kept without a question, because
 * the pack is left out as a whole. A run that is not interactive keeps
 * every one and asks nothing. Each new choice is recorded in `chosen`.
 */
export async function chooseCollisions(
  collisions: readonly Collision[],
  context: {
    readonly interactive: boolean;
    readonly json: boolean;
    readonly io: CommandIo;
  },
  chosen = new Map<string, CollisionChoice>(),
): Promise<CollisionChoice[]> {
  const kept = new Set(
    [...chosen.values()]
      .filter((choice) => choice.choice === "keep")
      .map((choice) => choice.pack),
  );
  const choices: CollisionChoice[] = [];
  for (const collision of collisions) {
    const key = collisionKey(collision);
    let choice = chosen.get(key);
    if (choice === undefined) {
      let replace = false;
      if (context.interactive && !kept.has(collision.pack)) {
        const text = `${shownLines(collision).join("\n")}\n`;
        if (context.json) context.io.err(text);
        else context.io.out(text);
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
