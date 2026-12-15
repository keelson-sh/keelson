// A JSON parser that remembers where things are.
//
// keelson's files are JSON (ADR 0023). Findings name a file and a line, so
// this parser records the line of every value and every object key, keyed by
// JSON pointer (RFC 6901). It also reports duplicate keys, which JSON.parse
// silently resolves to the last one. A leading byte order mark is skipped.

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface ParsedJson {
  readonly value: JsonValue;
  /** Line (1-based) where the value at each pointer starts. */
  readonly valueLines: ReadonlyMap<string, number>;
  /** Line (1-based) of the key for each object member's pointer. */
  readonly keyLines: ReadonlyMap<string, number>;
  /** Pointers of object members whose key appeared more than once. */
  readonly duplicateKeys: readonly string[];
}

export class JsonSyntaxError extends Error {
  readonly line: number;
  readonly column: number;
  constructor(message: string, line: number, column: number) {
    super(message);
    this.name = "JsonSyntaxError";
    this.line = line;
    this.column = column;
  }
}

export function pointerChild(pointer: string, key: string | number): string {
  return `${pointer}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;
}

export function parseJson(text: string): ParsedJson {
  const valueLines = new Map<string, number>();
  const keyLines = new Map<string, number>();
  const duplicateKeys: string[] = [];
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let line = 1;
  let lineStart = i;

  const fail = (message: string): never => {
    throw new JsonSyntaxError(message, line, i - lineStart + 1);
  };

  const skipWhitespace = (): void => {
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\n") {
        line++;
        i++;
        lineStart = i;
      } else if (ch === " " || ch === "\t" || ch === "\r") {
        i++;
      } else {
        break;
      }
    }
  };

  const describe = (): string =>
    i >= text.length ? "end of file" : `'${text.charAt(i)}'`;

  const parseString = (): string => {
    // At the opening quote.
    i++;
    let out = "";
    for (;;) {
      if (i >= text.length) fail("Unterminated string");
      const ch = text.charAt(i);
      if (ch === '"') {
        i++;
        return out;
      }
      if (ch === "\\") {
        const esc = text.charAt(i + 1);
        const simple: Record<string, string> = {
          '"': '"',
          "\\": "\\",
          "/": "/",
          b: "\b",
          f: "\f",
          n: "\n",
          r: "\r",
          t: "\t",
        };
        const mapped = simple[esc];
        if (mapped !== undefined) {
          out += mapped;
          i += 2;
        } else if (esc === "u") {
          const hex = text.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Invalid \\u escape");
          out += String.fromCharCode(parseInt(hex, 16));
          i += 6;
        } else {
          i++;
          fail("Invalid escape in string");
        }
      } else if (ch.charCodeAt(0) < 0x20) {
        fail("Control character in string");
      } else {
        out += ch;
        i++;
      }
    }
  };

  const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

  const parseValue = (pointer: string): JsonValue => {
    skipWhitespace();
    valueLines.set(pointer, line);
    const ch = text[i];
    if (ch === "{") {
      i++;
      const obj: Record<string, JsonValue> = {};
      skipWhitespace();
      if (text[i] === "}") {
        i++;
        return obj;
      }
      for (;;) {
        skipWhitespace();
        if (text[i] !== '"')
          fail(`Expected a key in quotes, found ${describe()}`);
        const keyLine = line;
        const key = parseString();
        const child = pointerChild(pointer, key);
        if (Object.hasOwn(obj, key)) duplicateKeys.push(child);
        keyLines.set(child, keyLine);
        skipWhitespace();
        if (text[i] !== ":")
          fail(`Expected ':' after a key, found ${describe()}`);
        i++;
        Object.defineProperty(obj, key, {
          value: parseValue(child),
          enumerable: true,
          writable: true,
          configurable: true,
        });
        skipWhitespace();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "}") {
          i++;
          return obj;
        }
        fail(`Expected ',' or '}', found ${describe()}`);
      }
    }
    if (ch === "[") {
      i++;
      const arr: JsonValue[] = [];
      skipWhitespace();
      if (text[i] === "]") {
        i++;
        return arr;
      }
      for (;;) {
        arr.push(parseValue(pointerChild(pointer, arr.length)));
        skipWhitespace();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "]") {
          i++;
          return arr;
        }
        fail(`Expected ',' or ']', found ${describe()}`);
      }
    }
    if (ch === '"') return parseString();
    for (const [word, value] of [
      ["true", true],
      ["false", false],
      ["null", null],
    ] as const) {
      if (text.startsWith(word, i)) {
        i += word.length;
        return value;
      }
    }
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(text);
    if (match !== null) {
      i += match[0].length;
      return Number(match[0]);
    }
    return fail(`Unexpected ${describe()}`);
  };

  const value = parseValue("");
  skipWhitespace();
  if (i < text.length)
    fail(`Unexpected ${describe()} after the end of the JSON value`);
  return { value, valueLines, keyLines, duplicateKeys };
}
