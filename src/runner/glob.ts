// A hook's `match` patterns (docs/spec/pack-format.md#hooks, ADR 0058):
// each is compared with a file's path relative to the repository root,
// with `/`, and must match the whole path. `*` matches within one folder,
// `**` across any folders, none included, `?` one character other than
// `/`, and `{a,b}` either alternative; every other character stands for
// itself. Bundled into the runner, so only `node:*` modules and APIs on
// the runner's Node floor are used (ADR 0031); Node 22's first releases
// have no glob matcher.

import { isAbsolute, relative, sep, type PlatformPath } from "node:path";

/** The index of the `}` that closes the `{` at `open`, or -1. */
function closingBrace(pattern: string, open: number): number {
  let depth = 0;
  for (let i = open; i < pattern.length; i += 1) {
    if (pattern[i] === "{") depth += 1;
    else if (pattern[i] === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** `text` split at the commas outside any braces. */
function alternatives(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "{") depth += 1;
    else if (text[i] === "}") depth -= 1;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/**
 * The regular expression source for `pattern`. `atStart` says whether the
 * pattern's first character starts a folder or file name, which a `**`
 * needs to cross folders.
 */
function source(pattern: string, atStart: boolean): string {
  let out = "";
  let i = 0;
  while (i < pattern.length) {
    const char = pattern[i] as string;
    const atName = i === 0 ? atStart : pattern[i - 1] === "/";
    if (char === "*") {
      let end = i;
      while (pattern[end] === "*") end += 1;
      const double = end - i > 1 && atName;
      if (double && pattern[end] === "/") {
        out += "(?:.*/)?";
        i = end + 1;
      } else if (double && end === pattern.length) {
        out += ".*";
        i = end;
      } else {
        out += "[^/]*";
        i = end;
      }
      continue;
    }
    if (char === "?") {
      out += "[^/]";
      i += 1;
      continue;
    }
    if (char === "{") {
      const close = closingBrace(pattern, i);
      if (close !== -1) {
        const options = alternatives(pattern.slice(i + 1, close));
        out += `(?:${options.map((option) => source(option, atName)).join("|")})`;
        i = close + 1;
        continue;
      }
    }
    out += char.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    i += 1;
  }
  return out;
}

/**
 * True when `path`, relative to the repository root with `/`, matches the
 * whole of `pattern`.
 */
export function matchesGlob(path: string, pattern: string): boolean {
  return new RegExp(`^${source(pattern, true)}$`).test(path);
}

/** The parts of `node:path` that `repositoryPath` uses. */
export type PathApi = Pick<PlatformPath, "isAbsolute" | "relative" | "sep">;

/**
 * The absolute `file` as a path relative to the repository `root`, with
 * `/`, or undefined when the file is the root or outside it, as on another
 * drive. `paths` is the platform's `node:path` unless given, so tests can
 * pass `win32`.
 */
export function repositoryPath(
  root: string,
  file: string,
  paths: PathApi = { isAbsolute, relative, sep },
): string | undefined {
  const inside = paths.relative(root, file);
  if (
    inside === "" ||
    inside === ".." ||
    inside.startsWith(`..${paths.sep}`) ||
    paths.isAbsolute(inside)
  )
    return undefined;
  return inside.split(paths.sep).join("/");
}
