// keelson's hook entries in a project's own hook config file
// (docs/spec/adapters.md#hook-config; ADR 0059). In `.claude/settings.json`,
// `.codex/hooks.json` and `.cursor/hooks.json` keelson's entry for one agent
// and event is the first element of the list `hooks.<EventName>` that holds
// keelson's line for that agent and event. It is recorded in the lockfile's
// `adapters` under `<path>#hooks/<EventName>/<agent>/<event>`, such as
// `.claude/settings.json#hooks/PreToolUse/claude-code/before-shell-command`,
// with the hash of the element's canonical form, so verify can find and
// check it from the key alone, without the agent table.
//
// Only `node:*` modules are used, so the runner's verify can use it.

import { JsonSyntaxError } from "./json.ts";
import {
  memberOf,
  parseJsonTree,
  type JsonArray,
  type JsonNode,
} from "./json-tree.ts";
import { RUNNER_PATH } from "./keelson-files.ts";
import { jsonEntryHash, type McpEntryRead } from "./mcp-entries.ts";

/** What follows a file's path in the `adapters` key of a hook entry. */
export const HOOK_MARK = "#hooks/";

/** The key of the object that holds the event lists, in every JSON layout. */
export const HOOKS_KEY = "hooks";

/** A hook entry's place: the file, the agent's event name, the agent and the event. */
export interface HookPlace {
  /** The config file, relative to the repository root, with `/`. */
  readonly path: string;
  /** The agent's name for the event, the key of its list under `hooks`. */
  readonly name: string;
  /** The agent's id, as the line names it. */
  readonly agent: string;
  /** The canonical event, as the line names it. */
  readonly event: string;
}

const escape = (part: string): string =>
  part.replaceAll("~", "~0").replaceAll("/", "~1");
const unescape = (part: string): string =>
  part.replaceAll("~1", "/").replaceAll("~0", "~");

/**
 * The `adapters` key of the entry at `place`: the path, `#hooks/`, then
 * the agent's event name, the agent and the canonical event joined with
 * `/`, each with `~` written `~0` and `/` written `~1`, as in a JSON
 * pointer.
 */
export function hookKey(place: HookPlace): string {
  return `${place.path}${HOOK_MARK}${[place.name, place.agent, place.event].map(escape).join("/")}`;
}

/** The place an `adapters` key names, or undefined when it is not a hook entry's key. */
export function hookPlaceOf(key: string): HookPlace | undefined {
  const at = key.indexOf(HOOK_MARK);
  if (at <= 0) return undefined;
  const parts = key
    .slice(at + HOOK_MARK.length)
    .split("/")
    .map(unescape);
  if (parts.length !== 3 || parts.some((part) => part === "")) return undefined;
  const [name, agent, event] = parts as [string, string, string];
  return { path: key.slice(0, at), name, agent, event };
}

/**
 * True when `text` is keelson's line for `agent` and `event`: it names the
 * runner and then `hook <agent> <event>`, followed by the end of the text
 * or by a character that cannot be part of an id, such as a quote or the
 * space before a fail-open suffix.
 */
function isLine(text: string, agent: string, event: string): boolean {
  const call = ` hook ${agent} ${event}`;
  const at = text.indexOf(call);
  if (at === -1 || !text.slice(0, at).includes(RUNNER_PATH)) return false;
  return !/^[\w-]/.test(text.slice(at + call.length));
}

/** The text of a string leaf, or undefined for any other node. */
function stringOf(node: JsonNode | undefined): string | undefined {
  if (node?.kind !== "leaf" || !node.raw.startsWith('"')) return undefined;
  return JSON.parse(node.raw) as string;
}

/**
 * True when the element `node` of an event's list holds keelson's line for
 * `agent` and `event`: in its `command`, `bash` or `powershell`, or in the
 * `command` of a handler in its `hooks` list.
 */
export function holdsLine(
  node: JsonNode,
  agent: string,
  event: string,
): boolean {
  if (node.kind !== "object") return false;
  const texts = ["command", "bash", "powershell"].map((key) =>
    stringOf(memberOf(node, key)),
  );
  const handlers = memberOf(node, HOOKS_KEY);
  if (handlers?.kind === "array") {
    for (const handler of handlers.items) {
      if (handler.kind === "object")
        texts.push(stringOf(memberOf(handler, "command")));
    }
  }
  return texts.some((text) => text !== undefined && isLine(text, agent, event));
}

/** The index of the first element of `list` that holds keelson's line, or -1. */
export function entryIndex(
  list: JsonArray,
  agent: string,
  event: string,
): number {
  return list.items.findIndex((item) => holdsLine(item, agent, event));
}

/**
 * Finds the entry at `place` in `text`, the content of its file, read as
 * plain JSON, and hashes the element's canonical form ({@link
 * jsonEntryHash}). `absent` when the file's `hooks` object has no list
 * under the event name or no element of it holds keelson's line;
 * `unreadable` when the file is not plain JSON.
 */
export function readHookEntry(place: HookPlace, text: string): McpEntryRead {
  let root: JsonNode;
  try {
    root = parseJsonTree(text).root;
  } catch (error) {
    if (!(error instanceof JsonSyntaxError)) throw error;
    return {
      state: "unreadable",
      message: `${error.message} on line ${error.line}`,
    };
  }
  const hooks = root.kind === "object" ? memberOf(root, HOOKS_KEY) : undefined;
  const list =
    hooks?.kind === "object" ? memberOf(hooks, place.name) : undefined;
  if (list?.kind !== "array") return { state: "absent" };
  const index = entryIndex(list, place.agent, place.event);
  if (index === -1) return { state: "absent" };
  return {
    state: "found",
    hash: jsonEntryHash(place.path, list.items[index] as JsonNode),
  };
}
