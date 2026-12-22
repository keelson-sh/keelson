// The packs adopt installs (ADR 0068): those the keelson file lists
// already, and the suggestions the person picks, read through add's reader
// with the packs they require (ADR 0022); and settling, before the plan,
// every name the repository already uses: a skill or rule (ADR 0067), a
// skill adopt moves into `.agents/skills/`, an MCP server, and keelson's
// hook line, that keelson did not write.

import type { KeelsonConfig } from "../formats/config.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import { leftOut, planMembers } from "./add.ts";
import {
  choiceNote,
  chooseCollisions,
  collisionKey,
  collisionOf,
  type Collision,
  type CollisionChoice,
  type CollisionPolicy,
} from "./collision-choice.ts";
import { CommandError, type CommandIo } from "./command.ts";
import { ForeignEntriesError, type ForeignEntry } from "./foreign-entries.ts";
import {
  collect,
  refusalError,
  type Member,
  type Wanted,
} from "./install-members.ts";
import type { InstallPlan } from "./install-plan.ts";
import type { PackReader } from "./pack-reader.ts";

/** What adopt reads to install: the members, and each bundle subscribed to. */
export interface AdoptMembers {
  /** The packs to install, in the order read. */
  readonly members: Map<string, Member>;
  /** Each bundle subscribed to, at the version and commit read. */
  readonly bundles: Record<string, { version: string; commit: string }>;
}

/**
 * Reads the packs adopt installs: each pack the keelson file lists, at its
 * pinned version when it has one; each bundle the keelson file lists or
 * the person picked, with its packs that are not declined for it, through
 * the bundle; then each pack the person picked that no bundle brings; all
 * with the packs they require.
 */
export async function readMembers(
  config: KeelsonConfig,
  picked: {
    readonly packs: readonly string[];
    readonly bundles: readonly string[];
  },
  reader: PackReader,
): Promise<AdoptMembers> {
  const files = { config, lockfile: undefined };
  const members = new Map<string, Member>();
  const bundles: AdoptMembers["bundles"] = {};
  const listed: Wanted[] = (config.packs ?? []).map((name) => {
    const version = config.pinned?.[name];
    return version === undefined ? { name } : { name, version };
  });
  await collect(listed, members, reader, files);
  const subscribed = [
    ...Object.keys(config.bundles ?? {}),
    ...picked.bundles.filter(
      (name) => !Object.hasOwn(config.bundles ?? {}, name),
    ),
  ];
  for (const name of subscribed) {
    const item = await reader.resolve(name);
    if (item.type !== "bundle")
      throw new CommandError(
        `${name} is a pack, where the keelson file's bundles name a bundle.`,
        `Move ${name} to the keelson file's packs, then run keelson adopt again.`,
      );
    const { bundle, version, commit } = item.bundle;
    bundles[name] = { version, commit };
    const namespace = name.split("/")[0] as string;
    const declined = config.bundles?.[name]?.declined ?? [];
    const wanted: Wanted[] = bundle.packs
      .map((bare) => `${namespace}/${bare}`)
      .filter((pack) => !declined.includes(pack))
      .map((pack): Wanted => ({
        name: pack,
        reason: { kind: "bundle", by: name },
      }));
    await collect(wanted, members, reader, files);
  }
  await collect(
    picked.packs.map((name) => ({ name })),
    members,
    reader,
    files,
  );
  return { members, bundles };
}

/** What the plan writes besides the members, as settling leaves it. */
export interface Taken {
  /** The `adapters` keys of entries keelson takes as its own or replaces. */
  readonly keys: ReadonlySet<string>;
  /** The skills moved into `.agents/skills/` that a pack's skill replaces, by folder. */
  readonly unmoved: ReadonlySet<string>;
}

/** The members once every name is settled, and the plan built for them. */
export interface SettledMembers<T> {
  readonly members: Member[];
  readonly installs: InstallPlan[];
  /** The notes: each choice, each pack left out, each entry taken. */
  readonly notes: string[];
  /** The bundles' packs left out by a keep, recorded as declined. */
  readonly declined: string[];
  readonly choices: CollisionChoice[];
  readonly taken: Taken;
  /** What `build` made of them. */
  readonly built: T;
}

/** A skill adopt moves into `.agents/skills/`, with the files it moves. */
export interface MovedSkill {
  readonly from: string;
  readonly to: string;
  readonly files: readonly string[];
}

/**
 * The collisions of the staying members with the skills adopt moves: a
 * pack's skill of the same name as one moved from a second skills folder
 * would take its place in `.agents/skills/`.
 */
function movedCollisions(
  members: readonly Member[],
  moved: readonly MovedSkill[],
): Collision[] {
  const collisions: Collision[] = [];
  for (const member of members) {
    for (const skill of member.pack.manifest.skills ?? []) {
      const move = moved.find(
        (entry) => entry.to === `${SKILLS_FOLDER}/${skill.name}`,
      );
      if (move === undefined) continue;
      collisions.push({
        pack: member.name,
        kind: "skill",
        name: skill.name,
        path: `${move.from}/`,
        files: [...move.files].sort(),
      });
    }
  }
  return collisions;
}

/** The MCP server collisions of `entries` that differ, by the member that writes each server. */
function mcpCollisions(
  entries: readonly ForeignEntry[],
  members: readonly Member[],
): { collisions: Collision[]; keys: Map<string, string[]> } | undefined {
  const keys = new Map<string, string[]>();
  const found = new Map<string, Collision>();
  for (const entry of entries) {
    const owner = members.find((member) =>
      (member.pack.manifest.mcp ?? []).some((mcp) => mcp.name === entry.name),
    );
    // A server only the project's own MCP file writes is not a pack's to settle.
    if (owner === undefined) return undefined;
    const id = `${owner.name}#${entry.name}`;
    const known = found.get(id);
    const collision: Collision = {
      pack: owner.name,
      kind: "mcp",
      name: entry.name,
      path: known?.path ?? entry.key,
      files: [...new Set([...(known?.files ?? []), entry.path])].sort(),
    };
    found.set(id, collision);
    keys.set(collisionKey(collision), [
      ...(keys.get(collisionKey(collision)) ?? []),
      entry.key,
    ]);
  }
  return { collisions: [...found.values()], keys };
}

/** The refusal for hook entries keelson did not write that differ from its own. */
function hookStop(entries: readonly ForeignEntry[]): CommandError {
  return new CommandError(
    "The agents' hook config holds keelson's line in entries keelson did not write, and they differ from what keelson writes, so adopt stops; nothing was written.",
    "Remove each of these entries from its file, then run keelson adopt again.",
    entries.map(
      (entry) =>
        `not written by keelson: ${entry.path} ${entry.key.slice(entry.path.length)}`,
    ),
  );
}

/**
 * Settles every name the members share with what the repository already
 * has, planning them again until nothing is left to settle:
 * - a skill or rule of the project's, or a skill adopt moves from a second
 *   skills folder, is asked about per name (chooseCollisions): keep, the
 *   default and the only choice without a terminal unless `--collisions`
 *   says otherwise (ADR 0107), leaves the pack out with the members that
 *   need it; replace installs the pack in its place;
 * - an MCP server or keelson's hook line that `build` refuses because
 *   keelson did not write it is taken as keelson's when it holds what
 *   keelson writes; an MCP server that differs is asked about the same
 *   way; a hook line that differs stops adopt.
 * Any other refusal of a member stops adopt, naming it. `build` makes the
 * plan for the members that stay, with the entries taken and the moves
 * replaced, and throws a ForeignEntriesError for entries left to settle.
 */
export async function settleMembers<T>(
  all: readonly Member[],
  context: {
    readonly root: string;
    readonly date: string;
    readonly moved: readonly MovedSkill[];
    readonly skillsLock: readonly string[];
    readonly interactive: boolean;
    readonly json: boolean;
    readonly io: CommandIo;
    /** How names the project already uses are settled (ADR 0107); adopt gives one. */
    readonly policy?: CollisionPolicy;
    readonly say: (lines: readonly string[]) => void;
  },
  build: (members: Member[], installs: InstallPlan[], taken: Taken) => T,
): Promise<SettledMembers<T>> {
  const chosen = new Map<string, CollisionChoice>();
  const keys = new Set<string>();
  const unmoved = new Set<string>();
  const entryKeys = new Map<string, string[]>();
  const notes: string[] = [];
  const asking = {
    interactive: context.interactive,
    json: context.json,
    io: context.io,
    ...(context.policy === undefined ? {} : { policy: context.policy }),
  };
  const ask = async (collisions: readonly Collision[]): Promise<void> => {
    const fresh = collisions.filter((c) => !chosen.has(collisionKey(c)));
    if (context.interactive || context.policy?.all === "replace") {
      const locked = fresh.filter(
        (c) => c.kind === "skill" && context.skillsLock.includes(c.name),
      );
      if (locked.length > 0) context.say(locked.map(skillsLockNote));
    }
    for (const choice of await chooseCollisions(fresh, asking, chosen)) {
      if (choice.choice !== "replace") continue;
      if (choice.kind === "mcp")
        for (const key of entryKeys.get(collisionKey(choice)) ?? [])
          keys.add(key);
      else if (context.moved.some((move) => `${move.from}/` === choice.path))
        unmoved.add(`${SKILLS_FOLDER}/${choice.name}`);
    }
  };
  const planContext = {
    root: context.root,
    lockfile: undefined,
    date: context.date,
  };
  for (;;) {
    const out = leftOut(all, chosen);
    const staying = all.filter((member) => !out.has(member.name));
    const { installs, refused } = planMembers(staying, planContext, chosen);
    const collisions = refused.flatMap(({ member, refusals }) =>
      refusals.map((refusal) => collisionOf(member.name, refusal)),
    );
    if (collisions.includes(undefined))
      throw refusalError(
        "adopt cannot install the packs it would, and nothing was written.",
        "Resolve each reason above, or pick other packs, then run keelson adopt again.",
        refused,
      );
    const moved = movedCollisions(
      staying.filter((m) => !refused.some((r) => r.member === m)),
      context.moved,
    ).filter((c) => chosen.get(collisionKey(c))?.choice !== "replace");
    const pending = [...(collisions as Collision[]), ...moved];
    if (pending.length > 0) {
      await ask(pending);
      continue;
    }
    let built: T;
    try {
      built = build(staying, installs, { keys, unmoved });
    } catch (error) {
      if (!(error instanceof ForeignEntriesError)) throw error;
      const same = error.entries.filter((entry) => entry.same);
      const differ = error.entries.filter((entry) => !entry.same);
      for (const entry of same) {
        keys.add(entry.key);
        notes.push(
          `${entry.path} already holds keelson's ${entry.kind === "mcp" ? `MCP server ${entry.name}` : `hook line for ${entry.name}`} as keelson writes it, so keelson takes it as its own.`,
        );
      }
      const hooks = differ.filter((entry) => entry.kind === "hook");
      if (hooks.length > 0) throw hookStop(hooks);
      if (differ.length === 0) continue;
      const servers = mcpCollisions(differ, staying);
      if (servers === undefined) throw error;
      for (const [key, list] of servers.keys) entryKeys.set(key, list);
      await ask(servers.collisions);
      continue;
    }
    const choices = [...chosen.values()];
    const left = leftOut(all, chosen);
    return {
      members: staying,
      installs,
      notes: [
        ...choices
          .filter((choice) => choice.choice === "replace")
          .map(choiceNote),
        ...[...left.values()].map(({ note }) => note),
        ...notes,
      ],
      declined: all
        .filter(
          (m) =>
            m.reason?.kind === "bundle" && left.get(m.name)?.declined === true,
        )
        .map((m) => m.name),
      choices,
      taken: { keys, unmoved },
      built,
    };
  }
}

/** The note for a skill skills-lock.json lists that a pack would replace. */
export function skillsLockNote(collision: Collision): string {
  return `skills-lock.json lists the skill ${collision.name}; if you replace it, remove it from skills-lock.json with the skills CLI, or the skills CLI may write over the pack's copy. keelson never edits skills-lock.json.`;
}
