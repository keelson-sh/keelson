// Hook config (docs/spec/adapters.md#hook-config; ADRs 0057, 0059): for
// each agent whose row maps hooks, keelson writes a line that calls the
// runner for each event that an installed hook is on and that the row
// maps, and no hook config at all when no hook is installed. The line sits
// in the row's file and layout:
// - a project's own file (`.claude/settings.json`, `.codex/hooks.json`,
//   `.cursor/hooks.json`) gets keelson's entries in the event lists under
//   `hooks`, beside the project's own; every other key and value is kept,
//   and the file is laid out with two-space indentation (C48);
// - a glob of files (`.github/hooks/*.json`, `.grok/hooks/*.json`) gets a
//   generated file of keelson's own, `keelson.json`;
// - a folder of modules (`.opencode/plugins`) gets a generated plugin
//   module, `keelson.js`.

import { Buffer } from "node:buffer";
import type { AgentRow } from "../formats/agent-table.ts";
import {
  entryIndex,
  hookKey,
  hookPlaceOf,
  HOOKS_KEY,
  readHookEntry,
  type HookPlace,
} from "../formats/hook-entries.ts";
import {
  HOOK_EVENTS,
  hookHandler,
  mappedHookEvents,
  type HookEventName,
  type HookRow,
} from "../formats/hook-lines.ts";
import { JsonSyntaxError } from "../formats/json.ts";
import {
  jsonNode,
  memberOf,
  objectAt,
  parseJsonTree,
  removeMember,
  renderJsonTree,
  setMember,
  type JsonArray,
  type JsonObject,
  type JsonTree,
} from "../formats/json-tree.ts";
import type { LockedPack } from "../formats/lockfile.ts";
import type { HookEntry } from "../formats/manifest.ts";
import { CommandError } from "./command.ts";
import { ForeignEntriesError } from "./foreign-entries.ts";
import { pluginModule } from "./hook-plugin.ts";

/**
 * The time limit keelson writes, in seconds, where an agent's own default
 * for a hook is below it or not known: 10 seconds for the runner's hook
 * modules (ADR 0058) and 5 of headroom (ADR 0059).
 */
export const HOOK_TIMEOUT = 15;

/** The base name of the file keelson generates in a glob or folder of hook config. */
export const HOOK_FILE_NAME = "keelson";

/** Layouts written into a JSON file. */
type JsonLayout = Exclude<HookRow["config"], "plugin-module">;

/** One entry keelson writes into a project's own hook file. */
export interface HookWrite {
  readonly agent: string;
  readonly event: HookEventName;
  /** The agent's name for the event, the key of its list under `hooks`. */
  readonly name: string;
  /** The element keelson writes in that list. */
  readonly value: Record<string, unknown>;
}

/** A project's own hook file keelson writes entries into. */
export interface HookFile {
  readonly path: string;
  readonly config: JsonLayout;
  /** The entries to write, by agent in the order given, then by event. */
  readonly entries: readonly HookWrite[];
}

/** The hook config planned for the project's agents. */
export interface HookPlan {
  /** The project's own files keelson writes entries into, sorted by path. */
  readonly files: readonly HookFile[];
  /** keelson's own generated files, by path. */
  readonly generated: ReadonlyMap<string, Uint8Array>;
  /** Per agent of the rows given, the events it gets a line for. */
  readonly events: ReadonlyMap<string, readonly HookEventName[]>;
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/**
 * The canonical events at least one hook of `packs`, from the lockfile's
 * `hooks` (ADR 0056), or of the project's own `project` hooks (ADR 0065)
 * is on, in canonical order.
 */
export function installedHookEvents(
  packs: Readonly<Record<string, LockedPack>>,
  project: readonly HookEntry[],
): HookEventName[] {
  const on = new Set(
    [
      ...Object.values(packs).flatMap((pack) => pack.hooks ?? []),
      ...project,
    ].map((hook) => hook.event),
  );
  return HOOK_EVENTS.filter((event) => on.has(event));
}

/**
 * The time limit to write for `event` of `hooks` (ADR 0059):
 * {@link HOOK_TIMEOUT} where the row has a `timeoutKey` and the event's
 * `defaultTimeout` is below it or not given; none otherwise.
 */
export function hookTimeout(
  hooks: HookRow,
  event: HookEventName,
): number | undefined {
  if (hooks.timeoutKey === undefined) return undefined;
  const fallback = hooks.events[event]?.defaultTimeout;
  return fallback === undefined || fallback < HOOK_TIMEOUT
    ? HOOK_TIMEOUT
    : undefined;
}

/** The path of keelson's own file in the glob or folder `path`. */
function ownFile(hooks: HookRow): string {
  if (hooks.config === "plugin-module")
    return `${hooks.path}/${HOOK_FILE_NAME}.js`;
  return hooks.path.replace("*", HOOK_FILE_NAME);
}

/** True for the layouts whose files start with `version: 1`. */
const versioned = (config: JsonLayout): boolean =>
  config === "event-list" || config === "event-list-per-shell";

/**
 * The hook config for `rows`, each a row with hooks whose state gets hook
 * config, given the canonical events `installed` hooks are on (ADR 0059):
 * each row gets a line for every installed event it maps, in the row's
 * file and layout. A row whose path names one file shares it with the
 * project ({@link HookFile}); a row whose path is a glob of files or a
 * folder of modules gets a file of keelson's own, `keelson.json` or
 * `keelson.js`. Throws an Error when two rows name one file in different
 * layouts, which the agent table must not do.
 */
export function planHooks(
  rows: readonly AgentRow[],
  installed: readonly HookEventName[],
): HookPlan {
  const shared = new Map<
    string,
    { config: JsonLayout; entries: HookWrite[] }
  >();
  const generated = new Map<string, Uint8Array>();
  const events = new Map<string, HookEventName[]>();
  for (const row of rows) {
    const hooks = row.hooks as HookRow;
    const written = mappedHookEvents(hooks).filter((event) =>
      installed.includes(event),
    );
    events.set(row.id, written);
    if (written.length === 0) continue;
    if (hooks.config === "plugin-module") {
      const text = pluginModule(
        row.id,
        written.map((event) => {
          const mapping = hooks.events[event];
          return {
            name: mapping?.name as string,
            event,
            tools: mapping?.tools ?? [],
          };
        }),
      );
      generated.set(ownFile(hooks), Buffer.from(text, "utf8"));
      continue;
    }
    const entries = written.map((event): HookWrite => ({
      agent: row.id,
      event,
      name: hooks.events[event]?.name as string,
      value: hookHandler(row.id, event, hooks, hookTimeout(hooks, event)),
    }));
    if (hooks.path.includes("*")) {
      const lists: Record<string, unknown[]> = {};
      for (const entry of entries)
        lists[entry.name] = [...(lists[entry.name] ?? []), entry.value];
      const file = {
        ...(versioned(hooks.config) ? { version: 1 } : {}),
        [HOOKS_KEY]: lists,
      };
      generated.set(
        ownFile(hooks),
        Buffer.from(`${JSON.stringify(file, null, 2)}\n`, "utf8"),
      );
      continue;
    }
    const current = shared.get(hooks.path);
    if (current !== undefined && current.config !== hooks.config) {
      throw new Error(
        `The agent table's rows write ${hooks.path} in different hook layouts.`,
      );
    }
    shared.set(hooks.path, {
      config: hooks.config,
      entries: [...(current?.entries ?? []), ...entries],
    });
  }
  return {
    files: [...shared]
      .map(([path, file]) => ({ path, ...file }))
      .sort((a, b) => byBytes(a.path, b.path)),
    generated,
    events,
  };
}

export interface HookConfigInput {
  /** The project's own hook files the agents need. */
  readonly files: readonly HookFile[];
  /** The lockfile's earlier `adapters`. */
  readonly earlier: Readonly<Record<string, string>>;
  /** A file's text as the command's changes leave it; undefined when missing. */
  readonly read: (path: string) => string | undefined;
}

export interface HookConfig {
  /**
   * The new text of each file whose entries change, or undefined for a file
   * keelson deletes because nothing is left in it.
   */
  readonly texts: ReadonlyMap<string, string | undefined>;
  /** The hash of each entry written, by its `adapters` key. */
  readonly hashes: Readonly<Record<string, string>>;
}

/** A refusal for a file keelson cannot write its hook entries into. */
function cannotEdit(path: string, why: string): CommandError {
  return new CommandError(
    `keelson cannot write its hook entries into ${path}: ${why}.`,
    "Correct the file, then run the command again.",
  );
}

/** What one file needs: the entries to write and the earlier ones to remove. */
interface FileWork {
  readonly config: JsonLayout | undefined;
  readonly writes: readonly { place: HookPlace; value: unknown }[];
  readonly removes: readonly HookPlace[];
}

const samePlace = (a: HookPlace, b: HookPlace): boolean =>
  hookKey(a) === hookKey(b);

/** The list under `hooks.<name>`, or undefined when there is none. */
function listAt(root: JsonObject, name: string): JsonArray | undefined {
  const hooks = memberOf(root, HOOKS_KEY);
  const list = hooks?.kind === "object" ? memberOf(hooks, name) : undefined;
  return list?.kind === "array" ? list : undefined;
}

/**
 * Removes keelson's entry at `place`, then the list and the `hooks` object
 * when that leaves them empty.
 */
function removeEntry(root: JsonObject, place: HookPlace): void {
  const list = listAt(root, place.name);
  if (list === undefined) return;
  const index = entryIndex(list, place.agent, place.event);
  if (index === -1) return;
  list.items.splice(index, 1);
  if (list.items.length > 0) return;
  const hooks = memberOf(root, HOOKS_KEY) as JsonObject;
  removeMember(hooks, place.name);
  if (hooks.members.length === 0) removeMember(root, HOOKS_KEY);
}

/**
 * Writes `value` as keelson's entry at `place`: in place of the first
 * element that holds keelson's line, or at the end of the list. Pushes the
 * place onto `taken` when such an element is there and `earlier` does not
 * list it.
 */
function writeEntry(
  path: string,
  root: JsonObject,
  place: HookPlace,
  value: unknown,
  earlier: Readonly<Record<string, string>>,
  taken: HookPlace[],
): void {
  const hooks = objectAt(root, [HOOKS_KEY]);
  if (hooks === undefined)
    throw cannotEdit(path, `${HOOKS_KEY} is not a JSON object`);
  let list = memberOf(hooks, place.name);
  if (list === undefined) {
    list = { kind: "array", items: [] };
    setMember(hooks, place.name, list);
  }
  if (list.kind !== "array")
    throw cannotEdit(path, `${HOOKS_KEY}.${place.name} is not a JSON list`);
  const index = entryIndex(list, place.agent, place.event);
  if (index === -1) {
    list.items.push(jsonNode(value));
    return;
  }
  if (!Object.hasOwn(earlier, hookKey(place))) taken.push(place);
  list.items[index] = jsonNode(value);
}

/** The JSON file's new text, or undefined when nothing but `version` is left in it. */
function editFile(
  path: string,
  work: FileWork,
  text: string | undefined,
  earlier: Readonly<Record<string, string>>,
  taken: HookPlace[],
): string | undefined {
  let tree: JsonTree = { root: { kind: "object", members: [] }, bom: false };
  if (text !== undefined) {
    try {
      tree = parseJsonTree(text);
    } catch (error) {
      if (!(error instanceof JsonSyntaxError)) throw error;
      throw cannotEdit(
        path,
        `it is not plain JSON (${error.message} on line ${error.line})`,
      );
    }
  }
  const root = tree.root;
  if (root.kind !== "object")
    throw cannotEdit(path, "it does not hold a JSON object");
  for (const place of work.removes) removeEntry(root, place);
  for (const { place, value } of work.writes)
    writeEntry(path, root, place, value, earlier, taken);
  if (
    work.writes.length > 0 &&
    work.config !== undefined &&
    versioned(work.config) &&
    memberOf(root, "version") === undefined
  ) {
    root.members.unshift({
      key: "version",
      raw: '"version"',
      value: jsonNode(1),
    });
  }
  const left = root.members.filter((member) => member.key !== "version");
  return left.length === 0 ? undefined : renderJsonTree(tree);
}

/**
 * The hook entries of `input.files` written into each file (ADR 0059),
 * and each entry keelson wrote before that is no longer written removed.
 * A file keeps every other member in its order, and every element of an
 * event's list that is not keelson's. A list that keelson's removal leaves
 * empty is removed, then `hooks` when that leaves it empty; a file left
 * with nothing, or with only `version`, is deleted. An event-list file
 * gets `version: 1` first when it has no `version`.
 *
 * Throws a CommandError when a file keelson must change is not plain JSON,
 * does not hold an object, or holds `hooks` or an event's list of another
 * type; and when a file holds keelson's line for an agent and event that
 * the earlier `adapters` does not list, as a ForeignEntriesError. Nothing is
 * written then.
 */
export function hookConfig(input: HookConfigInput): HookConfig {
  const work = new Map<string, FileWork>();
  for (const file of input.files) {
    work.set(file.path, {
      config: file.config,
      writes: file.entries.map((entry) => ({
        place: {
          path: file.path,
          name: entry.name,
          agent: entry.agent,
          event: entry.event,
        },
        value: entry.value,
      })),
      removes: [],
    });
  }
  for (const key of Object.keys(input.earlier)) {
    const place = hookPlaceOf(key);
    if (place === undefined) continue;
    const current = work.get(place.path);
    if (current?.writes.some((write) => samePlace(write.place, place)))
      continue;
    work.set(place.path, {
      config: current?.config,
      writes: current?.writes ?? [],
      removes: [...(current?.removes ?? []), place],
    });
  }

  const texts = new Map<string, string | undefined>();
  const hashes: Record<string, string> = {};
  const taken: HookPlace[] = [];
  for (const path of [...work.keys()].sort(byBytes)) {
    const file = work.get(path) as FileWork;
    const before = input.read(path);
    if (before === undefined && file.writes.length === 0) continue;
    const after = editFile(path, file, before, input.earlier, taken);
    texts.set(path, after);
    for (const { place } of file.writes) {
      const read = readHookEntry(place, after as string);
      hashes[hookKey(place)] = (read as { hash: string }).hash;
    }
  }
  if (taken.length > 0) {
    throw new ForeignEntriesError(
      "The agents' hook config holds keelson's line in entries keelson did not write, and it never replaces them.",
      "Remove each of these entries from its file, then run the command again.",
      taken.map(
        (place) =>
          `not written by keelson: ${place.path} ${HOOKS_KEY}.${place.name} (${place.agent} ${place.event})`,
      ),
      taken.map((place) => {
        const before = readHookEntry(place, input.read(place.path) ?? "");
        return {
          kind: "hook",
          key: hookKey(place),
          path: place.path,
          name: place.name,
          same:
            before.state === "found" && before.hash === hashes[hookKey(place)],
        };
      }),
    );
  }
  return { texts, hashes };
}
