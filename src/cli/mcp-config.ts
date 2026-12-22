// MCP config (docs/spec/adapters.md#mcp-config): the MCP entries of the
// installed packs (ADR 0051) and the project's own (ADR 0065), written into each MCP file the agents read,
// in the file's format and the entry shape of its rows. keelson changes only
// the entries it wrote, which the lockfile's `adapters` lists, and keeps
// everything else: a JSON file keeps every other key and value in its order
// and is laid out with two-space indentation (C48); a TOML file keeps every
// byte outside keelson's tables (C40).

import { Buffer } from "node:buffer";
import {
  jsonNode,
  memberOf,
  objectAt,
  parseJsonTree,
  removeMember,
  renderJsonTree,
  setMember,
  type JsonObject,
  type JsonTree,
} from "../formats/json-tree.ts";
import { JsonSyntaxError } from "../formats/json.ts";
import type { LockedPack } from "../formats/lockfile.ts";
import type { McpEntry } from "../formats/manifest.ts";
import { PROJECT_MCP_PATH } from "../formats/project-files.ts";
import {
  configFormat,
  mcpKey,
  mcpPlaceOf,
  readMcpEntry,
  type McpPlace,
} from "../formats/mcp-entries.ts";
import {
  lookupToml,
  readToml,
  TomlError,
  tomlKey,
  tomlString,
  type TomlSpan,
} from "../formats/toml.ts";
import type { McpFile } from "./adapters.ts";
import { CommandError } from "./command.ts";
import { ForeignEntriesError, type ForeignEntry } from "./foreign-entries.ts";

export interface McpConfigInput {
  /** The MCP files the agents need. */
  readonly files: readonly McpFile[];
  /** Every installed pack once the command's changes are applied. */
  readonly packs: Readonly<Record<string, LockedPack>>;
  /** The project's own MCP entries, from `.agents/project/mcp.json`. */
  readonly project: readonly McpEntry[];
  /** The lockfile's earlier `adapters`. */
  readonly earlier: Readonly<Record<string, string>>;
  /** A file's text as the command's changes leave it; undefined when missing. */
  readonly read: (path: string) => string | undefined;
}

export interface McpConfig {
  /**
   * The new text of each file whose entries change, or undefined for a file
   * keelson deletes because nothing is left in it.
   */
  readonly texts: ReadonlyMap<string, string | undefined>;
  /** The hash of each entry written, by its `adapters` key. */
  readonly hashes: Readonly<Record<string, string>>;
  /** Facts the plan states, one sentence each. */
  readonly notes: readonly string[];
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** The servers to write, and what the plan says about them. */
interface Servers {
  readonly servers: Map<string, McpEntry>;
  /** One sentence for each pack's server the project's own entry stands in for. */
  readonly notes: readonly string[];
}

/**
 * Every MCP entry to write, by server name, sorted: the installed packs'
 * and the project's own `project` entries. Where the project's MCP file
 * names a server a pack also has, the project's entry is the one written
 * and a note says so (ADR 0106). Throws a CommandError naming each name
 * two packs use, because an agent's config holds one server per name.
 */
function serversOf(
  packs: Readonly<Record<string, LockedPack>>,
  project: readonly McpEntry[],
): Servers {
  const owners = new Map<string, string[]>();
  const servers = new Map<string, McpEntry>();
  for (const pack of Object.keys(packs).sort(byBytes)) {
    for (const entry of packs[pack]?.mcp ?? []) {
      owners.set(entry.name, [...(owners.get(entry.name) ?? []), pack]);
      servers.set(entry.name, entry);
    }
  }
  const shared = [...owners].filter(([, by]) => by.length > 1);
  if (shared.length > 0) {
    throw new CommandError(
      "Packs have MCP servers of the same name, and an agent's config holds one server per name.",
      "Keep only one of the packs that use each name installed, then run the command again.",
      shared.map(([name, by]) => `${name}: ${by.join(", ")}`),
    );
  }
  const notes: string[] = [];
  for (const entry of project) {
    const pack = owners.get(entry.name)?.[0];
    if (pack !== undefined) {
      notes.push(
        `The MCP server ${entry.name} is in ${PROJECT_MCP_PATH} and in ${pack}, so keelson writes the project's entry and not the pack's.`,
      );
    }
    servers.set(entry.name, entry);
  }
  return {
    servers: new Map([...servers].sort(([a], [b]) => byBytes(a, b))),
    notes: notes.sort(byBytes),
  };
}

/** The entry for `server` in the shape `shape`, keys in the order written. */
function entryValue(
  server: McpEntry,
  shape: McpFile["entry"],
): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  if (shape.type !== undefined) value.type = shape.type;
  if (shape.command === "list") {
    value.command = [server.command, ...(server.args ?? [])];
  } else {
    value.command = server.command;
    if (server.args !== undefined) value.args = server.args;
  }
  // An agent that gives the server its own environment needs nothing here.
  if (server.env !== undefined && shape.env.form !== "inherited") {
    const { key, form, reference } = shape.env;
    value[key as string] =
      form === "names"
        ? server.env
        : Object.fromEntries(
            server.env.map((name) => [
              name,
              (reference as string).replaceAll("NAME", name),
            ]),
          );
  }
  return value;
}

/** A refusal for a file keelson cannot write its entries into. */
function cannotEdit(path: string, why: string, fix: string): CommandError {
  return new CommandError(
    `keelson cannot write its MCP entries into ${path}: ${why}.`,
    fix,
  );
}

/** What one file needs: the entries to write and the earlier ones to remove. */
interface FileWork {
  readonly path: string;
  readonly format: "json" | "toml";
  /** The entries to write, by place, with their values. */
  readonly writes: readonly {
    place: McpPlace;
    value: Record<string, unknown>;
  }[];
  /** keelson's earlier entries in the file that are no longer written. */
  readonly removes: readonly McpPlace[];
  /** True when `path` is a row's alternative name (C47). */
  readonly alternative: boolean;
}

const samePlace = (a: McpPlace, b: McpPlace): boolean =>
  a.path === b.path &&
  a.name === b.name &&
  JSON.stringify(a.keys) === JSON.stringify(b.keys);

/** Removes the member `name` at `keys`, then each object on the way that it leaves empty. */
function removeEntry(
  root: JsonObject,
  keys: readonly string[],
  name: string,
): void {
  const chain: JsonObject[] = [root];
  for (const key of keys) {
    const next = memberOf(chain.at(-1) as JsonObject, key);
    if (next?.kind !== "object") return;
    chain.push(next);
  }
  removeMember(chain.at(-1) as JsonObject, name);
  for (let depth = keys.length; depth > 0; depth--) {
    if ((chain[depth] as JsonObject).members.length > 0) return;
    removeMember(chain[depth - 1] as JsonObject, keys[depth - 1] as string);
  }
}

/**
 * Throws a ForeignEntriesError naming each entry in `taken`: a server a
 * file already holds under a name keelson writes, which keelson did not
 * write and never replaces. `same` tells whether one already holds what
 * keelson would write.
 */
function refuseForeign(
  taken: readonly McpPlace[],
  same: (place: McpPlace) => boolean,
): void {
  if (taken.length === 0) return;
  const entries: ForeignEntry[] = taken.map((place) => ({
    kind: "mcp",
    key: mcpKey(place),
    path: place.path,
    name: place.name,
    same: same(place),
  }));
  throw new ForeignEntriesError(
    "The agents' MCP config holds servers keelson did not write under the names of servers it writes, and it never replaces them.",
    "Rename or remove each of these servers in its file, then run the command again.",
    taken.map(
      (place) =>
        `not written by keelson: ${place.path} ${[...place.keys, place.name].join(".")}`,
    ),
    entries,
  );
}

/** The JSON file's new text, or undefined when nothing is left in it. */
function editJson(
  work: FileWork,
  text: string | undefined,
  earlier: Readonly<Record<string, string>>,
  taken: McpPlace[],
): string | undefined {
  let tree: JsonTree = { root: { kind: "object", members: [] }, bom: false };
  if (text !== undefined) {
    try {
      tree = parseJsonTree(text);
    } catch (error) {
      if (!(error instanceof JsonSyntaxError)) throw error;
      throw work.alternative
        ? cannotEdit(
            work.path,
            "it has comments or trailing commas, so it is not plain JSON",
            `Rename it to ${work.path.replace(/c$/, "")}, or remove its comments and trailing commas, then run the command again.`,
          )
        : cannotEdit(
            work.path,
            `it is not plain JSON (${error.message} on line ${error.line})`,
            "Correct the file, then run the command again.",
          );
    }
  }
  const root = tree.root;
  if (root.kind !== "object") {
    throw cannotEdit(
      work.path,
      "it does not hold a JSON object",
      "Correct the file, then run the command again.",
    );
  }
  for (const place of work.removes) removeEntry(root, place.keys, place.name);
  for (const { place, value } of work.writes) {
    const servers = objectAt(root, place.keys);
    if (servers === undefined) {
      throw cannotEdit(
        work.path,
        `${place.keys.join(".")} is not a JSON object`,
        "Correct the file, then run the command again.",
      );
    }
    if (
      memberOf(servers, place.name) !== undefined &&
      !Object.hasOwn(earlier, mcpKey(place))
    ) {
      taken.push(place);
    }
    setMember(servers, place.name, jsonNode(value));
  }
  return root.members.length === 0 ? undefined : renderJsonTree(tree);
}

/** A TOML value of strings, lists and tables, on one line. */
function inlineToml(value: unknown): string {
  if (typeof value === "string") return tomlString(value);
  if (Array.isArray(value)) return `[${value.map(inlineToml).join(", ")}]`;
  const pairs = Object.entries(value as Record<string, unknown>).map(
    ([key, member]) => `${tomlKey(key)} = ${inlineToml(member)}`,
  );
  return pairs.length === 0 ? "{}" : `{ ${pairs.join(", ")} }`;
}

/** `text` without each of `spans`, and the blank line before each, if any. */
function withoutSpans(text: string, spans: readonly TomlSpan[]): string {
  let out = text;
  for (const span of [...spans].sort((a, b) => b.start - a.start)) {
    let { start, end } = span;
    const before = out.lastIndexOf("\n", start - 2) + 1;
    const blankBefore = start > 0 && /^\r?\n$/.test(out.slice(before, start));
    const blankAfter = /^\r?\n/.exec(out.slice(end));
    if (blankBefore) start = before;
    else if (start === 0 && blankAfter !== null) end += blankAfter[0].length;
    out = out.slice(0, start) + out.slice(end);
  }
  return out;
}

/** The TOML file's new text, or undefined when nothing but white space is left. */
function editToml(
  work: FileWork,
  text: string | undefined,
  earlier: Readonly<Record<string, string>>,
  taken: McpPlace[],
): string | undefined {
  let out = text ?? "";
  const eol = out.includes("\r\n") ? "\r\n" : "\n";
  const look = (place: McpPlace) => {
    try {
      return lookupToml(readToml(out), [...place.keys, place.name]);
    } catch (error) {
      if (!(error instanceof TomlError)) throw error;
      throw cannotEdit(
        work.path,
        `it is not TOML as keelson reads it (${error.message} on line ${error.line})`,
        "Correct the file, then run the command again.",
      );
    }
  };
  for (const place of work.removes) out = withoutSpans(out, look(place).spans);
  for (const { place, value } of work.writes) {
    const found = look(place);
    if (found.closed) {
      throw cannotEdit(
        work.path,
        `it writes ${place.keys.join(".")} as a value, so no table can be added under it`,
        `Write each server as a [${place.keys.join(".")}.<name>] table, then run the command again.`,
      );
    }
    if (found.value !== undefined && !Object.hasOwn(earlier, mcpKey(place)))
      taken.push(place);
    const table = [
      `[${[...place.keys, place.name].map(tomlKey).join(".")}]`,
      ...Object.entries(value).map(
        ([key, member]) => `${tomlKey(key)} = ${inlineToml(member)}`,
      ),
      "",
    ].join(eol);
    if (found.table !== undefined) {
      const { start, end } = found.table;
      const rest = found.spans.filter((span) => span !== found.table);
      const replaced = out.slice(0, start) + table + out.slice(end);
      out = withoutSpans(
        replaced,
        rest.map((span) =>
          span.start > start
            ? {
                start: span.start - (end - start) + table.length,
                end: span.end - (end - start) + table.length,
              }
            : span,
        ),
      );
    } else {
      out = withoutSpans(out, found.spans);
      if (out === "") out = table;
      else out = `${out}${out.endsWith("\n") ? "" : eol}${eol}${table}`;
    }
  }
  return out.trim() === "" ? undefined : out;
}

/**
 * The MCP config for `input.files` from the MCP entries of `input.packs`
 * (ADR 0051) and the project's own, which stand in for a pack's of the
 * same name (ADR 0106): every server written into every file, in the file's shape,
 * and each entry keelson wrote before that is no longer written removed.
 * A file with an `alternative` name is written under that name only when
 * the project has it and not the file itself (C47). A JSON file keeps
 * every other member in its order and objects that hold other members; an
 * object keelson's removal leaves empty is removed, and a file left with
 * nothing in it is deleted. A TOML file keeps every byte outside keelson's
 * tables, each with the blank line before it; a file left with only white
 * space is deleted.
 *
 * Throws a CommandError when two packs use one server name; when a file
 * keelson must change is not plain JSON or not TOML as it reads it, its
 * servers' keys are not an object, or a TOML file writes them as a value;
 * and when a file holds a server, under a name keelson writes, that the
 * earlier `adapters` does not list, as a ForeignEntriesError. Nothing is
 * written then.
 */
export function mcpConfig(input: McpConfigInput): McpConfig {
  const { servers, notes } = serversOf(input.packs, input.project);
  const earlierPlaces = Object.keys(input.earlier)
    .map((key) => mcpPlaceOf(key))
    .filter((place) => place !== undefined);

  const work = new Map<string, FileWork>();
  for (const file of input.files) {
    const path =
      file.alternative !== undefined &&
      input.read(file.path) === undefined &&
      input.read(file.alternative) !== undefined
        ? file.alternative
        : file.path;
    work.set(path, {
      path,
      format: file.format,
      writes: [...servers.values()].map((server) => ({
        place: { path, keys: file.keys, name: server.name },
        value: entryValue(server, file.entry),
      })),
      removes: [],
      alternative: path !== file.path,
    });
  }
  for (const place of earlierPlaces) {
    const current = work.get(place.path);
    if (current?.writes.some((write) => samePlace(write.place, place)))
      continue;
    work.set(place.path, {
      path: place.path,
      format: current?.format ?? configFormat(place.path),
      writes: current?.writes ?? [],
      removes: [...(current?.removes ?? []), place],
      alternative: current?.alternative ?? false,
    });
  }

  const texts = new Map<string, string | undefined>();
  const hashes: Record<string, string> = {};
  const taken: McpPlace[] = [];
  for (const path of [...work.keys()].sort(byBytes)) {
    const file = work.get(path) as FileWork;
    if (file.writes.length === 0 && file.removes.length === 0) continue;
    const before = input.read(path);
    if (before === undefined && file.writes.length === 0) continue;
    const after =
      file.format === "toml"
        ? editToml(file, before, input.earlier, taken)
        : editJson(file, before, input.earlier, taken);
    texts.set(path, after);
    for (const { place } of file.writes) {
      const read = readMcpEntry(place, after as string);
      hashes[mcpKey(place)] = (read as { hash: string }).hash;
    }
  }
  refuseForeign(taken, (place) => {
    const before = readMcpEntry(place, input.read(place.path) ?? "");
    return before.state === "found" && before.hash === hashes[mcpKey(place)];
  });
  return { texts, hashes, notes };
}
