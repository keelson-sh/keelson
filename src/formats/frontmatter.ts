// YAML frontmatter in SKILL.md and rule files.
//
// Skills and rules are Markdown with YAML frontmatter
// (docs/spec/pack-format.md#file-formats). Third-party skills being adapted
// can use any YAML, so a full YAML 1.2 parser is used (ADR 0033).

import { isMap, LineCounter, parseDocument } from "yaml";

export interface Frontmatter {
  /** The parsed mapping. */
  readonly data: Record<string, unknown>;
  /** 1-based line in the Markdown file of each top-level key. */
  readonly keyLines: ReadonlyMap<string, number>;
  /** 1-based line where the body starts (after the closing `---`). */
  readonly bodyLine: number;
  readonly body: string;
}

export type FrontmatterResult =
  | { readonly ok: true; readonly frontmatter: Frontmatter }
  | { readonly ok: false; readonly line: number; readonly message: string };

/** Splits and parses the frontmatter of a Markdown file. */
export function parseFrontmatter(markdown: string): FrontmatterResult {
  const text = markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trimEnd() !== "---") {
    return {
      ok: false,
      line: 1,
      message: "The file does not start with a frontmatter block (---).",
    };
  }
  const close = lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---");
  if (close === -1) {
    return {
      ok: false,
      line: 1,
      message: "The frontmatter block has no closing ---.",
    };
  }
  const yamlText = lines.slice(1, close).join("\n");
  const counter = new LineCounter();
  const doc = parseDocument(yamlText, {
    lineCounter: counter,
    prettyErrors: false,
    uniqueKeys: true,
  });
  const firstError = doc.errors[0];
  if (firstError !== undefined) {
    const at = counter.linePos(firstError.pos[0]).line;
    return {
      ok: false,
      line: at + 1,
      message: `The frontmatter is not valid YAML: ${firstError.message.split("\n")[0] ?? ""}`,
    };
  }
  if (!isMap(doc.contents)) {
    return {
      ok: false,
      line: 2,
      message: "The frontmatter must be a mapping of keys to values.",
    };
  }
  const keyLines = new Map<string, number>();
  for (const pair of doc.contents.items) {
    const key = pair.key as {
      value?: unknown;
      range?: [number, number, number];
    } | null;
    if (key?.range !== undefined) {
      keyLines.set(String(key.value), counter.linePos(key.range[0]).line + 1);
    }
  }
  const data = doc.toJS({ maxAliasCount: 100 }) as Record<string, unknown>;
  return {
    ok: true,
    frontmatter: {
      data,
      keyLines,
      bodyLine: close + 2,
      body: lines.slice(close + 1).join("\n"),
    },
  };
}
