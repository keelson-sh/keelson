// A minimal TOML reader for the agents' TOML config, such as Codex's
// `.codex/config.toml` (docs/spec/adapters.md#mcp-config). keelson edits such
// a file without a TOML dependency (ADR 0032): it reads where each table
// and key/value pair sits, finds the tables it owns, and replaces or removes
// only their lines, so every other byte of the file is kept (C40).
//
// Values are decoded as far as keelson needs them: strings of the four
// kinds, booleans, arrays and inline tables. Numbers, dates and times are
// kept as their text (TomlOther). Only `node:*` modules are used, so the
// runner's verify reads such a file with the same code.

/** A TOML document keelson cannot read, with the line it stopped at. */
export class TomlError extends Error {
  readonly line: number;
  constructor(message: string, line: number) {
    super(message);
    this.name = "TomlError";
    this.line = line;
  }
}

/** A value keelson does not decode, such as a number or a date, as written. */
export class TomlOther {
  readonly raw: string;
  constructor(raw: string) {
    this.raw = raw;
  }
}

export type TomlValue =
  string | boolean | TomlOther | readonly TomlValue[] | TomlTable;

/** A table or inline table, by key, keys in the order they come. */
export type TomlTable = Map<string, TomlValue>;

/** Where an item sits: `text.slice(start, end)`, whole lines. */
export interface TomlSpan {
  readonly start: number;
  /** Just after the line break that ends the item's last line, or the end of the text. */
  readonly end: number;
}

/** A table header, an array-of-tables header, or a key/value pair. */
export interface TomlItem extends TomlSpan {
  readonly kind: "table" | "array-table" | "pair";
  /** A header's key path; for a pair, its table's path, then its own key path. */
  readonly path: readonly string[];
  /** For a pair: the path of the table it sits in, empty for the root. */
  readonly table: readonly string[];
  /** For a pair: its value. */
  readonly value?: TomlValue;
}

const BARE_KEY = /^[A-Za-z0-9_-]+$/;

/** Sets `value` at `path` under `table`, making the tables on the way. */
function setPath(
  table: TomlTable,
  path: readonly string[],
  value: TomlValue,
): void {
  let at = table;
  for (const part of path.slice(0, -1)) {
    const next = at.get(part);
    if (next instanceof Map) {
      at = next;
    } else {
      const made: TomlTable = new Map();
      at.set(part, made);
      at = made;
    }
  }
  at.set(path.at(-1) as string, value);
}
const ESCAPES: Readonly<Record<string, string>> = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  e: "\u001b",
  '"': '"',
  "\\": "\\",
};

/**
 * The items of the TOML document `text`, in file order. Throws a TomlError
 * where the text is not TOML as this reader knows it.
 */
export function readToml(text: string): TomlItem[] {
  const bom = text.startsWith("\uFEFF") ? 1 : 0;
  let i = bom;
  const fail = (message: string): never => {
    throw new TomlError(message, text.slice(0, i).split("\n").length);
  };
  const spaces = (): void => {
    while (text[i] === " " || text[i] === "\t") i++;
  };
  /** Spaces, line breaks and comments, as between the values of an array. */
  const gaps = (): void => {
    for (;;) {
      spaces();
      if (text[i] === "#") {
        while (i < text.length && text[i] !== "\n") i++;
      } else if (text[i] === "\n") {
        i++;
      } else if (text[i] === "\r" && text[i + 1] === "\n") {
        i += 2;
      } else {
        return;
      }
    }
  };
  /** The rest of the line after an item: spaces, a comment, the line break. */
  const lineEnd = (): number => {
    spaces();
    if (text[i] === "#") {
      while (i < text.length && text[i] !== "\n") i++;
    }
    if (i >= text.length) return i;
    if (text[i] === "\r" && text[i + 1] === "\n") return (i += 2);
    if (text[i] === "\n") return (i += 1);
    return fail(`Expected the end of the line, found '${text.charAt(i)}'`);
  };

  const basic = (multiline: boolean): string => {
    let out = "";
    const close = multiline ? '"""' : '"';
    for (;;) {
      if (i >= text.length) fail("Unterminated string");
      if (text.startsWith(close, i)) {
        // Up to two quotes before the closing ones belong to the string.
        if (multiline) {
          while (text.startsWith('""""', i)) {
            out += '"';
            i++;
          }
        }
        i += close.length;
        return out;
      }
      const ch = text.charAt(i);
      if (ch === "\n" && !multiline) fail("Unterminated string");
      if (ch !== "\\") {
        out += ch;
        i++;
        continue;
      }
      const esc = text.charAt(i + 1);
      const simple = ESCAPES[esc];
      if (simple !== undefined) {
        out += simple;
        i += 2;
      } else if (esc === "u" || esc === "U" || esc === "x") {
        const size = { u: 4, U: 8, x: 2 }[esc];
        const hex = text.slice(i + 2, i + 2 + size);
        if (!new RegExp(`^[0-9A-Fa-f]{${size}}$`).test(hex))
          fail("Invalid escape in string");
        out += String.fromCodePoint(parseInt(hex, 16));
        i += 2 + size;
      } else if (multiline && /^[ \t]*\r?\n/.test(text.slice(i + 1))) {
        // A line-ending backslash: the line break and the white space after it go.
        i++;
        while (/[ \t\r\n]/.test(text.charAt(i))) i++;
      } else {
        fail("Invalid escape in string");
      }
    }
  };
  const literal = (multiline: boolean): string => {
    const close = multiline ? "'''" : "'";
    let end = text.indexOf(close, i);
    if (end === -1) fail("Unterminated string");
    if (multiline) while (text.startsWith("''''", end)) end++;
    const out = text.slice(i, end);
    if (!multiline && out.includes("\n")) fail("Unterminated string");
    i = end + close.length;
    return out;
  };
  const string = (): string => {
    const quote = text.charAt(i);
    const multiline = text.startsWith(quote.repeat(3), i);
    i += multiline ? 3 : 1;
    if (multiline) {
      if (text.startsWith("\r\n", i)) i += 2;
      else if (text[i] === "\n") i++;
    }
    return quote === '"' ? basic(multiline) : literal(multiline);
  };

  const keyPath = (): string[] => {
    const parts: string[] = [];
    for (;;) {
      spaces();
      const ch = text.charAt(i);
      if (ch === '"' || ch === "'") {
        if (text.startsWith(ch.repeat(3), i))
          fail("A key cannot be multi-line");
        parts.push(string());
      } else {
        const match = /[A-Za-z0-9_-]+/y;
        match.lastIndex = i;
        const bare = match.exec(text)?.[0];
        if (bare === undefined) fail(`Expected a key, found '${ch}'`);
        parts.push(bare as string);
        i += (bare as string).length;
      }
      spaces();
      if (text[i] !== ".") return parts;
      i++;
    }
  };

  const value = (): TomlValue => {
    const ch = text.charAt(i);
    if (ch === '"' || ch === "'") return string();
    if (ch === "[") {
      i++;
      const items: TomlValue[] = [];
      for (;;) {
        gaps();
        if (text[i] === "]") break;
        items.push(value());
        gaps();
        if (text[i] === ",") i++;
        else if (text[i] !== "]") fail("Expected ',' or ']' in an array");
      }
      i++;
      return items;
    }
    if (ch === "{") {
      i++;
      const table: TomlTable = new Map();
      for (;;) {
        gaps();
        if (text[i] === "}") break;
        const path = keyPath();
        if (text[i] !== "=") fail("Expected '=' after a key");
        i++;
        spaces();
        setPath(table, path, value());
        gaps();
        if (text[i] === ",") i++;
        else if (text[i] !== "}")
          fail("Expected ',' or '}' in an inline table");
      }
      i++;
      return table;
    }
    // A number, a date or a time: up to white space or a delimiter; a date
    // and a time may be joined by one space.
    const token = /[^\s,\]}#]+/y;
    token.lastIndex = i;
    let raw = token.exec(text)?.[0] ?? "";
    if (/^\d{4}-\d\d-\d\d$/.test(raw) && /^ \d\d:/.test(text.slice(i + 10))) {
      token.lastIndex = i + 11;
      raw += ` ${token.exec(text)?.[0] ?? ""}`;
    }
    if (raw === "") fail("Expected a value");
    i += raw.length;
    if (raw === "true" || raw === "false") return raw === "true";
    return new TomlOther(raw);
  };

  const items: TomlItem[] = [];
  let table: readonly string[] = [];
  while (i < text.length) {
    gaps();
    if (i >= text.length) break;
    // Blank and comment lines before an item are not part of it.
    const itemStart = Math.max(text.lastIndexOf("\n", i - 1) + 1, bom);
    if (text[i] === "[") {
      const array = text[i + 1] === "[";
      i += array ? 2 : 1;
      const path = keyPath();
      if (!text.startsWith(array ? "]]" : "]", i))
        fail("Expected ']' after a table name");
      i += array ? 2 : 1;
      const end = lineEnd();
      items.push({
        kind: array ? "array-table" : "table",
        path,
        table: path,
        start: itemStart,
        end,
      });
      table = path;
      continue;
    }
    const key = keyPath();
    if (text[i] !== "=") fail("Expected '=' after a key");
    i++;
    spaces();
    const parsed = value();
    const end = lineEnd();
    items.push({
      kind: "pair",
      path: [...table, ...key],
      table,
      start: itemStart,
      end,
      value: parsed,
    });
  }
  return items;
}

const startsWith = (path: readonly string[], prefix: readonly string[]) =>
  prefix.length <= path.length && prefix.every((part, at) => path[at] === part);

/** What a document holds at one key path. */
export interface TomlLookup {
  /**
   * The value at the path, built from every item that defines part of it;
   * undefined when nothing does. An array of tables at or under the path
   * shows as a TomlOther.
   */
  readonly value: TomlValue | undefined;
  /**
   * The lines that define it, in file order: each table at or under the
   * path with its pairs, and each pair under the path in another table.
   */
  readonly spans: readonly TomlSpan[];
  /** The first table header at exactly the path, with its pairs. */
  readonly table: TomlSpan | undefined;
  /**
   * True when a pair, or an array of tables, defines one of the path's
   * parents, so that no table can be added at the path.
   */
  readonly closed: boolean;
}

/** What the items of a document hold at `path`. */
export function lookupToml(
  items: readonly TomlItem[],
  path: readonly string[],
): TomlLookup {
  let value: TomlValue | undefined;
  const spans: TomlSpan[] = [];
  let table: TomlSpan | undefined;
  let closed = false;
  const set = (rest: readonly string[], found: TomlValue): void => {
    if (rest.length === 0) {
      value = found;
      return;
    }
    if (!(value instanceof Map)) value = new Map();
    setPath(value, rest, found);
  };
  let inArray = false;
  items.forEach((item, index) => {
    if (item.kind === "pair") {
      // A pair in an array of tables under the path is part of that array.
      if (inArray && startsWith(item.table, path)) return;
      if (startsWith(item.path, path)) {
        set(item.path.slice(path.length), item.value as TomlValue);
        if (!startsWith(item.table, path)) spans.push(item);
      } else if (startsWith(path, item.path)) {
        closed = true;
        let found: TomlValue | undefined = item.value;
        for (const part of path.slice(item.path.length)) {
          found = found instanceof Map ? found.get(part) : undefined;
        }
        if (found !== undefined) set([], found);
      }
      return;
    }
    inArray = item.kind === "array-table";
    if (startsWith(item.path, path)) {
      // A table runs to the end of its last pair.
      let end = item.end;
      for (const next of items.slice(index + 1)) {
        if (next.kind !== "pair") break;
        end = next.end;
      }
      const span = { start: item.start, end };
      spans.push(span);
      const rest = item.path.slice(path.length);
      if (item.kind === "array-table") {
        set(rest, new TomlOther("[[]]"));
      } else if (rest.length === 0) {
        if (!(value instanceof Map)) value = new Map();
        table ??= span;
      } else {
        let at = value instanceof Map ? value : undefined;
        for (const part of rest) {
          const next: TomlValue | undefined = at?.get(part);
          at = next instanceof Map ? next : undefined;
        }
        if (at === undefined) set(rest, new Map());
      }
    } else if (item.kind === "array-table" && startsWith(path, item.path)) {
      closed = true;
    }
  });
  return { value, spans, table, closed };
}

/** A key as TOML writes it: bare when it can be, else a basic string. */
export function tomlKey(key: string): string {
  return BARE_KEY.test(key) ? key : tomlString(key);
}

/** A basic TOML string holding `text`. */
export function tomlString(text: string): string {
  // JSON's escapes are TOML's too; TOML also forbids a raw DEL.
  return JSON.stringify(text).replaceAll("\u007f", "\\u007F");
}
