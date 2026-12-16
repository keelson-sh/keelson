// keelson's MCP entries in the agents' config files
// (docs/spec/adapters.md#mcp-config). Each entry keelson writes is recorded
// in the lockfile's `adapters` under a key that names the file, the keys the
// servers sit under and the server: `<path>#mcp/<key>/.../<name>`, such as
// `.mcp.json#mcp/mcpServers/example-server`. Its hash covers the entry's
// canonical form, so verify can find and check the entry from the key alone,
// without the agent table.
//
// Only `node:*` modules are used, so the runner's verify can use it.

import { hashFile } from "../hash/content-hash.ts";
import { JsonSyntaxError } from "./json.ts";
import { memberOf, parseJsonTree, type JsonNode } from "./json-tree.ts";
import {
  lookupToml,
  readToml,
  TomlError,
  TomlOther,
  type TomlValue,
} from "./toml.ts";

/** What follows a file's path in the `adapters` key of an MCP entry. */
export const MCP_MARK = "#mcp/";

/** An MCP entry's place: the file, the keys the servers sit under, the server. */
export interface McpPlace {
  /** The config file, relative to the repository root, with `/`. */
  readonly path: string;
  /** The path of keys from the file's root to the servers, such as `["mcpServers"]`. */
  readonly keys: readonly string[];
  /** The server's name. */
  readonly name: string;
}

const escape = (part: string): string =>
  part.replaceAll("~", "~0").replaceAll("/", "~1");
const unescape = (part: string): string =>
  part.replaceAll("~1", "/").replaceAll("~0", "~");

/**
 * The `adapters` key of the entry at `place`: the path, `#mcp/`, then each
 * key and the name joined with `/`, with `~` written `~0` and `/` written
 * `~1`, as in a JSON pointer.
 */
export function mcpKey(place: McpPlace): string {
  return `${place.path}${MCP_MARK}${[...place.keys, place.name].map(escape).join("/")}`;
}

/** The place an `adapters` key names, or undefined when it is not an MCP entry's key. */
export function mcpPlaceOf(key: string): McpPlace | undefined {
  const at = key.indexOf(MCP_MARK);
  if (at <= 0) return undefined;
  const parts = key
    .slice(at + MCP_MARK.length)
    .split("/")
    .map(unescape);
  if (parts.length < 2 || parts.some((part) => part === "")) return undefined;
  return {
    path: key.slice(0, at),
    keys: parts.slice(0, -1),
    name: parts.at(-1) as string,
  };
}

/** The format of an agent's config file: TOML when its name ends in `.toml`, JSON otherwise. */
export function configFormat(path: string): "json" | "toml" {
  return path.endsWith(".toml") ? "toml" : "json";
}

/**
 * An entry's value, as the canonical form sees it: objects and tables are
 * Maps; a TOML value keelson does not decode is kept as its text.
 */
type Canonical =
  | string
  | number
  | boolean
  | null
  | TomlOther
  | readonly Canonical[]
  | ReadonlyMap<string, Canonical>;

function fromJson(node: JsonNode): Canonical {
  if (node.kind === "leaf") return JSON.parse(node.raw) as Canonical;
  if (node.kind === "array") return node.items.map(fromJson);
  const map = new Map<string, Canonical>();
  for (const member of node.members)
    map.set(member.key, fromJson(member.value));
  return map;
}

/**
 * The canonical form of a value: JSON without spaces, with the keys of
 * every object sorted; a TOML value keelson does not decode is written as
 * `{"toml":"<its text>"}`.
 */
function canonicalText(value: Canonical): string {
  if (value instanceof TomlOther)
    return `{"toml":${JSON.stringify(value.raw)}}`;
  if (value instanceof Map) {
    const keys = [...value.keys()].sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalText(value.get(key) as Canonical)}`).join(",")}}`;
  }
  if (Array.isArray(value))
    return `[${(value as readonly Canonical[]).map(canonicalText).join(",")}]`;
  return JSON.stringify(value);
}

/**
 * The hash of a JSON value keelson wrote into a config file at `path`, as
 * the lockfile's `adapters` records it: the content hash of its canonical
 * form (JSON without spaces, the keys of every object sorted) as a
 * one-file set named by the file's base name.
 */
export function jsonEntryHash(path: string, node: JsonNode): string {
  return hashFile(path, canonicalText(fromJson(node)));
}

/** What reading one entry from its file found. */
export type McpEntryRead =
  | {
      readonly state: "found";
      /** The entry's hash, as the lockfile's `adapters` records it. */
      readonly hash: string;
    }
  | { readonly state: "absent" }
  | {
      readonly state: "unreadable";
      /** Why the file cannot be read, with the line where there is one. */
      readonly message: string;
    };

/**
 * Finds the entry at `place` in `text`, the content of its file, and hashes
 * it: the content hash of its canonical form (JSON without spaces, the keys
 * of every object sorted) as a one-file set named by the file's base name.
 * A JSON file is read as plain JSON, the last of two members with the same
 * key counting; a TOML file with the minimal reader, every table and pair
 * at or under the entry's keys counting. `absent` when no entry has the
 * name, or the keys above it do not lead to one; `unreadable` when the file
 * is not JSON or TOML as keelson reads it.
 */
export function readMcpEntry(place: McpPlace, text: string): McpEntryRead {
  let value: Canonical | undefined;
  if (configFormat(place.path) === "toml") {
    let found: TomlValue | undefined;
    try {
      found = lookupToml(readToml(text), [...place.keys, place.name]).value;
    } catch (error) {
      if (!(error instanceof TomlError)) throw error;
      return {
        state: "unreadable",
        message: `${error.message} on line ${error.line}`,
      };
    }
    value = found;
  } else {
    let node: JsonNode | undefined;
    try {
      node = parseJsonTree(text).root;
    } catch (error) {
      if (!(error instanceof JsonSyntaxError)) throw error;
      return {
        state: "unreadable",
        message: `${error.message} on line ${error.line}`,
      };
    }
    for (const key of [...place.keys, place.name]) {
      node = node?.kind === "object" ? memberOf(node, key) : undefined;
    }
    value = node === undefined ? undefined : fromJson(node);
  }
  if (value === undefined) return { state: "absent" };
  return { state: "found", hash: hashFile(place.path, canonicalText(value)) };
}
