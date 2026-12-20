// Reading skills, rules and scripts as text: Markdown lines, inline code,
// links, sentences, and keelson-ignore exemption comments (ADR 0034).

export interface TextLine {
  /** 1-based line number in the file. */
  readonly number: number;
  readonly text: string;
  /** True inside a fenced code block (the fences included). */
  readonly inFence: boolean;
}

export function splitLines(text: string): string[] {
  return text.split(/\r?\n/);
}

export function markdownLines(text: string): TextLine[] {
  let fence: string | null = null;
  return splitLines(text).map((line, index) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence === null && marker !== undefined) {
      fence = marker;
      return { number: index + 1, text: line, inFence: true };
    }
    if (fence !== null) {
      const closes =
        marker !== undefined &&
        marker.startsWith(fence.charAt(0)) &&
        marker.length >= fence.length;
      if (closes) fence = null;
      return { number: index + 1, text: line, inFence: true };
    }
    return { number: index + 1, text: line, inFence: false };
  });
}

/** Removes HTML comments, so exemption reasons are not scanned as content. */
export function withoutComments(line: string): string {
  return line.replace(/<!--.*?-->/g, " ");
}

export interface Located {
  readonly line: number;
  readonly value: string;
}

/** Inline code spans outside fenced blocks, as in `commands.test`. */
export function codeSpans(lines: readonly TextLine[]): Located[] {
  const spans: Located[] = [];
  for (const line of lines) {
    if (line.inFence) continue;
    for (const match of line.text.matchAll(/(`+)([^`]+?)\1(?!`)/g)) {
      spans.push({ line: line.number, value: (match[2] ?? "").trim() });
    }
  }
  return spans;
}

export interface Link {
  readonly line: number;
  readonly target: string;
  /** The link as written, used to find its sentence. */
  readonly raw: string;
}

/** Inline links and images, and reference definitions, outside code. */
export function markdownLinks(lines: readonly TextLine[]): Link[] {
  const links: Link[] = [];
  for (const line of lines) {
    if (line.inFence) continue;
    const text = withoutComments(line.text).replace(/(`+)[^`]+?\1/g, (m) =>
      " ".repeat(m.length),
    );
    for (const match of text.matchAll(
      /!?\[[^\]]*\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g,
    )) {
      const target = (match[1] ?? "").replace(/^<|>$/g, "");
      links.push({ line: line.number, target, raw: match[0] });
    }
    const definition = /^\s{0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/.exec(text);
    if (definition !== null) {
      links.push({
        line: line.number,
        target: (definition[1] ?? "").replace(/^<|>$/g, ""),
        raw: definition[0],
      });
    }
  }
  return links;
}

/** The sentence holding `raw`, within the paragraph around a line. */
export function sentenceAround(
  lines: readonly TextLine[],
  lineNumber: number,
  raw: string,
): string {
  let start = lineNumber - 1;
  let end = lineNumber - 1;
  const blank = (i: number): boolean => (lines[i]?.text.trim() ?? "") === "";
  while (start > 0 && !blank(start - 1)) start--;
  while (end < lines.length - 1 && !blank(end + 1)) end++;
  const paragraph = lines
    .slice(start, end + 1)
    .map((line) => line.text.trim())
    .join(" ");
  const at = paragraph.indexOf(raw);
  if (at === -1) return paragraph;
  const before = paragraph.slice(0, at);
  const after = paragraph.slice(at + raw.length);
  const sentenceStart = Math.max(
    ...[". ", "! ", "? ", ": "].map((p) => before.lastIndexOf(p) + 1),
    0,
  );
  const stops = [". ", "! ", "? "]
    .map((p) => after.indexOf(p))
    .filter((i) => i !== -1);
  const sentenceEnd =
    stops.length === 0 ? after.length : Math.min(...stops) + 1;
  return (
    before.slice(sentenceStart) +
    raw +
    after.slice(0, sentenceEnd)
  ).trim();
}

export interface Exemption {
  /** Line of the comment itself. */
  readonly commentLine: number;
  /** Line the exemption applies to. */
  readonly line: number;
  readonly rule: string;
  readonly reason: string;
}

export interface MalformedExemption {
  readonly line: number;
  readonly text: string;
}

const EXEMPTION = /(?:<!--|\/\/|#)\s*keelson-ignore\b(.*?)(?:-->|$)/;

/**
 * Finds `keelson-ignore <rule-id>: <reason>` comments, in Markdown
 * (`<!-- ... -->`), JavaScript (`// ...`) or shell-style (`# ...`) form. A
 * comment alone on its line applies to the next line; a trailing one to its
 * own line.
 */
export function findExemptions(text: string): {
  exemptions: Exemption[];
  malformed: MalformedExemption[];
} {
  const exemptions: Exemption[] = [];
  const malformed: MalformedExemption[] = [];
  splitLines(text).forEach((line, index) => {
    const match = EXEMPTION.exec(line);
    if (match === null) return;
    const number = index + 1;
    const body = /^\s+([a-z0-9-]+)\s*:\s*(\S.*?)\s*$/.exec(match[1] ?? "");
    if (body === null) {
      malformed.push({ line: number, text: match[0].trim() });
      return;
    }
    const alone = line.replace(match[0], "").trim() === "";
    exemptions.push({
      commentLine: number,
      line: alone ? number + 1 : number,
      rule: body[1] ?? "",
      reason: body[2] ?? "",
    });
  });
  return { exemptions, malformed };
}

/** Lowercased words of a text, for comparing descriptions. */
export function words(
  text: string,
  stopwords: ReadonlySet<string>,
): Set<string> {
  const out = new Set<string>();
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (word.length > 1 && !stopwords.has(word)) out.add(word);
  }
  return out;
}

export function jaccard(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * A whole-word pattern for a name such as "next.js", ignoring case unless
 * `caseSensitive`; with `global`, one that finds every match.
 */
export function namePattern(
  name: string,
  options: { readonly caseSensitive?: boolean; readonly global?: boolean } = {},
): RegExp {
  const escaped = name
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/ /g, "\\s+");
  return new RegExp(
    `(?<![\\p{L}\\p{N}_./-])${escaped}(?![\\p{L}\\p{N}_]|[./-][\\p{L}\\p{N}])`,
    `${options.caseSensitive === true ? "" : "i"}${options.global === true ? "g" : ""}u`,
  );
}
