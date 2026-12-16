// JSON files keelson edits but does not own, such as an agent's MCP config
// (docs/spec/adapters.md#mcp-config): read as a tree that keeps every key in
// its order and every value as written, changed in a few places, and written
// again with two-space indentation (C48). Strings, numbers and keys keep the
// text they had, so nothing outside keelson's entries changes but layout.
//
// Only plain JSON is read: a comment or a trailing comma makes the file
// unreadable. Only `node:*` modules are used, so the runner's verify can
// read such a file.

import { parseJson } from "./json.ts";

/** A JSON value as written: an object or array, or any other value's text. */
export type JsonNode = JsonObject | JsonArray | JsonLeaf;

export interface JsonObject {
  readonly kind: "object";
  /** The members in their order; a key that appears twice is kept twice. */
  readonly members: JsonMember[];
}

export interface JsonMember {
  /** The key, decoded. */
  readonly key: string;
  /** The key as written, quotes included. */
  readonly raw: string;
  value: JsonNode;
}

export interface JsonArray {
  readonly kind: "array";
  readonly items: JsonNode[];
}

/** A string, number, `true`, `false` or `null`, as written. */
export interface JsonLeaf {
  readonly kind: "leaf";
  readonly raw: string;
}

const BOM = "\uFEFF";

/** A parsed JSON file: its tree, and whether the file began with a byte order mark. */
export interface JsonTree {
  readonly root: JsonNode;
  readonly bom: boolean;
}

/**
 * Reads `text` as plain JSON into a tree. Throws a JsonSyntaxError, with
 * the line, when it is not plain JSON: a comment or a trailing comma
 * included. A leading byte order mark is skipped and remembered.
 */
export function parseJsonTree(text: string): JsonTree {
  const bom = text.startsWith(BOM);
  const body = bom ? text.slice(1) : text;
  parseJson(body);
  let i = 0;
  const skip = (): void => {
    while (/\s/.test(body.charAt(i))) i++;
  };
  const string = (): string => {
    const start = i;
    i++;
    while (body[i] !== '"') i += body[i] === "\\" ? 2 : 1;
    i++;
    return body.slice(start, i);
  };
  const node = (): JsonNode => {
    skip();
    const ch = body[i];
    if (ch === "{" || ch === "[") {
      i++;
      const members: JsonMember[] = [];
      const items: JsonNode[] = [];
      const close = ch === "{" ? "}" : "]";
      skip();
      while (body[i] !== close) {
        if (ch === "{") {
          skip();
          const raw = string();
          skip();
          i++; // the colon
          members.push({ key: JSON.parse(raw) as string, raw, value: node() });
        } else {
          items.push(node());
        }
        skip();
        if (body[i] === ",") i++;
        skip();
      }
      i++;
      return ch === "{"
        ? { kind: "object", members }
        : { kind: "array", items };
    }
    if (ch === '"') return { kind: "leaf", raw: string() };
    const match = /[^\s,\]}]+/y;
    match.lastIndex = i;
    const raw = (match.exec(body) as RegExpExecArray)[0];
    i += raw.length;
    return { kind: "leaf", raw };
  };
  return { root: node(), bom };
}

function render(node: JsonNode, indent: string): string {
  const inner = `${indent}  `;
  if (node.kind === "leaf") return node.raw;
  if (node.kind === "object") {
    if (node.members.length === 0) return "{}";
    const lines = node.members.map(
      (member) => `${inner}${member.raw}: ${render(member.value, inner)}`,
    );
    return `{\n${lines.join(",\n")}\n${indent}}`;
  }
  if (node.items.length === 0) return "[]";
  const lines = node.items.map((item) => `${inner}${render(item, inner)}`);
  return `[\n${lines.join(",\n")}\n${indent}]`;
}

/**
 * The tree as text: two-space indentation, as `JSON.stringify(value, null,
 * 2)` lays it out, every key and value as written, and a final newline;
 * with the byte order mark first when the file had one.
 */
export function renderJsonTree(tree: JsonTree): string {
  return `${tree.bom ? BOM : ""}${render(tree.root, "")}\n`;
}

/** A tree of `value`, a string, an array or an object of such values. */
export function jsonNode(value: unknown): JsonNode {
  if (Array.isArray(value))
    return { kind: "array", items: value.map((item) => jsonNode(item)) };
  if (typeof value === "object" && value !== null) {
    return {
      kind: "object",
      members: Object.entries(value).map(([key, member]) => ({
        key,
        raw: JSON.stringify(key),
        value: jsonNode(member),
      })),
    };
  }
  return { kind: "leaf", raw: JSON.stringify(value) };
}

/** The value of the last member named `key`, as JSON.parse would take it. */
export function memberOf(
  object: JsonObject,
  key: string,
): JsonNode | undefined {
  return object.members.findLast((member) => member.key === key)?.value;
}

/**
 * Sets the member `key` of `object` to `value`: in place of the first
 * member of that name, with any later one removed, or at the end.
 */
export function setMember(
  object: JsonObject,
  key: string,
  value: JsonNode,
): void {
  const index = object.members.findIndex((member) => member.key === key);
  if (index === -1) {
    object.members.push({ key, raw: JSON.stringify(key), value });
    return;
  }
  (object.members[index] as JsonMember).value = value;
  for (let at = object.members.length - 1; at > index; at--) {
    if ((object.members[at] as JsonMember).key === key)
      object.members.splice(at, 1);
  }
}

/** Removes every member named `key` from `object`. */
export function removeMember(object: JsonObject, key: string): void {
  for (let at = object.members.length - 1; at >= 0; at--) {
    if ((object.members[at] as JsonMember).key === key)
      object.members.splice(at, 1);
  }
}

/**
 * The JSON object at `keys` under `root`, made with each missing object on
 * the way; undefined when a value on the way is not an object.
 */
export function objectAt(
  root: JsonObject,
  keys: readonly string[],
): JsonObject | undefined {
  let at = root;
  for (const key of keys) {
    let next = memberOf(at, key);
    if (next === undefined) {
      next = { kind: "object", members: [] };
      setMember(at, key, next);
    }
    if (next.kind !== "object") return undefined;
    at = next;
  }
  return at;
}
