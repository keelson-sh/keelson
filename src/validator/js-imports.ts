// Finds the module specifiers a JavaScript file imports.
//
// Used by the validator's rule that hooks and checks import only `node:*`
// (ADR 0023), and by the test that the built runner does the same. It is a
// small tokenizer, not a full parser: it skips comments, strings, template
// text and regular expression literals, then looks for `import`, `export ...
// from` and `require(...)`. A dynamic import or require whose argument is not
// a plain string is reported with a null specifier, since it cannot be
// checked.

export type ImportKind = "static" | "export" | "dynamic" | "require";

export interface ImportRef {
  readonly kind: ImportKind;
  /** The imported module, or null when the argument is not a literal. */
  readonly specifier: string | null;
  /** 1-based line of the `import`, `export` or `require` keyword. */
  readonly line: number;
}

type Token =
  | { type: "ident"; value: string; line: number }
  | { type: "punct"; value: string; line: number }
  | { type: "string"; value: string; line: number }
  | { type: "template"; value: string | null; line: number }
  | { type: "other"; line: number };

const KEYWORDS_BEFORE_REGEX = new Set([
  "return",
  "typeof",
  "instanceof",
  "case",
  "do",
  "else",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "yield",
  "await",
]);

const ID_START = /[\p{ID_Start}$_]/u;
const ID_PART = /[\p{ID_Continue}$‌‍]/u;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  // One entry per open `{`: true when it opened a template substitution.
  const braces: boolean[] = [];
  let i = 0;
  let line = 1;

  const regexAllowed = (): boolean => {
    const prev = tokens.at(-1);
    if (prev === undefined) return true;
    if (prev.type === "ident") return KEYWORDS_BEFORE_REGEX.has(prev.value);
    if (prev.type === "punct") return prev.value !== ")" && prev.value !== "]";
    return false;
  };

  // Scans template text from i (just after "`" or a closing "}") and pushes a
  // template token. A "${" opens a substitution that is tokenized as code.
  const scanTemplate = (startLine: number, text: string): void => {
    let value = text;
    while (i < source.length) {
      const ch = source[i] as string;
      if (ch === "\\") {
        value += source.slice(i, i + 2);
        if (source[i + 1] === "\n") line++;
        i += 2;
        continue;
      }
      if (ch === "`") {
        i++;
        tokens.push({ type: "template", value, line: startLine });
        return;
      }
      if (ch === "$" && source[i + 1] === "{") {
        i += 2;
        braces.push(true);
        tokens.push({ type: "template", value: null, line: startLine });
        return;
      }
      if (ch === "\n") line++;
      value += ch;
      i++;
    }
  };

  while (i < source.length) {
    const ch = source[i] as string;
    const next = source[i + 1];

    if (ch === "\n") {
      line++;
      i++;
    } else if (/\s/.test(ch)) {
      i++;
    } else if (i === 0 && ch === "#" && next === "!") {
      while (i < source.length && source[i] !== "\n") i++;
    } else if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
    } else if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      for (let k = i; k < stop; k++) if (source[k] === "\n") line++;
      i = stop;
    } else if (ch === "'" || ch === '"') {
      const startLine = line;
      let value = "";
      i++;
      while (i < source.length && source[i] !== ch && source[i] !== "\n") {
        if (source[i] === "\\") {
          value += source[i + 1] ?? "";
          i += 2;
        } else {
          value += source.charAt(i);
          i++;
        }
      }
      i++;
      tokens.push({ type: "string", value, line: startLine });
    } else if (ch === "`") {
      i++;
      scanTemplate(line, "");
    } else if (ch === "}" && braces.at(-1) === true) {
      braces.pop();
      i++;
      scanTemplate(line, "");
    } else if (ch === "/" && regexAllowed()) {
      i++;
      let inClass = false;
      while (i < source.length && source[i] !== "\n") {
        const c = source[i];
        if (c === "\\") i++;
        else if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) break;
        i++;
      }
      i++;
      while (i < source.length && /[a-z]/i.test(source[i] as string)) i++;
      tokens.push({ type: "other", line });
    } else if (ID_START.test(ch)) {
      const start = i;
      i++;
      while (i < source.length && ID_PART.test(source[i] as string)) i++;
      tokens.push({ type: "ident", value: source.slice(start, i), line });
    } else if (/[0-9]/.test(ch)) {
      while (i < source.length && /[\w.]/.test(source[i] as string)) i++;
      tokens.push({ type: "other", line });
    } else {
      if (ch === "{") braces.push(false);
      else if (ch === "}") braces.pop();
      tokens.push({ type: "punct", value: ch, line });
      i++;
    }
  }
  return tokens;
}

const EXPORT_LIST_STOP = new Set([
  "default",
  "function",
  "class",
  "const",
  "let",
  "var",
  "async",
  "enum",
  "interface",
  "type",
]);

function isPunct(token: Token | undefined, value: string): boolean {
  return token?.type === "punct" && token.value === value;
}

function isIdent(token: Token | undefined, value: string): boolean {
  return token?.type === "ident" && token.value === value;
}

/** The literal value of a string or substitution-free template token. */
function literal(token: Token | undefined): string | null {
  if (token?.type === "string") return token.value;
  if (token?.type === "template") return token.value;
  return null;
}

/** Reads a call argument at tokens[at]: a literal followed by `)` or `,`. */
function callArgument(tokens: Token[], at: number): string | null {
  const value = literal(tokens[at]);
  const after = tokens[at + 1];
  if (value !== null && (isPunct(after, ")") || isPunct(after, ","))) {
    return value;
  }
  return null;
}

export function findImports(source: string): ImportRef[] {
  const tokens = tokenize(source);
  const found: ImportRef[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token?.type !== "ident") continue;
    const prev = tokens[i - 1];
    const next = tokens[i + 1];
    if (isPunct(prev, ".")) continue;

    if (token.value === "import") {
      if (isPunct(next, "(")) {
        found.push({
          kind: "dynamic",
          specifier: callArgument(tokens, i + 2),
          line: token.line,
        });
      } else if (next?.type === "string") {
        found.push({ kind: "static", specifier: next.value, line: token.line });
      } else if (
        next?.type === "ident" ||
        isPunct(next, "{") ||
        isPunct(next, "*")
      ) {
        for (let j = i + 1; j < tokens.length; j++) {
          const t = tokens[j];
          if (isPunct(t, ";")) break;
          if (t?.type === "string") {
            if (isIdent(tokens[j - 1], "from")) {
              found.push({
                kind: "static",
                specifier: t.value,
                line: token.line,
              });
            }
            break;
          }
        }
      }
    } else if (token.value === "export") {
      for (let j = i + 1; j < tokens.length; j++) {
        const t = tokens[j];
        if (t?.type === "ident") {
          if (EXPORT_LIST_STOP.has(t.value)) break;
          if (t.value === "from" && tokens[j + 1]?.type === "string") {
            found.push({
              kind: "export",
              specifier: literal(tokens[j + 1]),
              line: token.line,
            });
            break;
          }
        } else if (!(
          isPunct(t, "*") ||
          isPunct(t, "{") ||
          isPunct(t, "}") ||
          isPunct(t, ",")
        )) {
          break;
        }
      }
    } else if (token.value === "require" && isPunct(next, "(")) {
      if (isIdent(prev, "function")) continue;
      found.push({
        kind: "require",
        specifier: callArgument(tokens, i + 2),
        line: token.line,
      });
    }
  }
  return found;
}
