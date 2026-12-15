// A keelson block: the lines keelson writes between a begin-marker line and
// an end-marker line inside a file it does not own, such as `.gitattributes`
// or `AGENTS.md` (docs/spec/adapters.md). Finding, replacing and hashing a
// block (ADR 0041).
//
// Only `node:*` modules are used, so the runner's verify can find and hash a
// block by its markers alone.

import { hashFile } from "../hash/content-hash.ts";

/** The two lines around a keelson block, each a whole line of the file. */
export interface BlockMarkers {
  readonly begin: string;
  readonly end: string;
}

/** Where a block sits in a text, as offsets: `text.slice(start, end)`. */
export interface BlockSpan {
  readonly start: number;
  readonly end: number;
}

/**
 * Finds the block in `text`: from the start of the first line that is
 * exactly `markers.begin` through the end of the first later line that is
 * exactly `markers.end`, that line's line break not included. A CR before a
 * line's LF is not part of the line, so a file checked out with CRLF is
 * found too. Undefined when either marker line is missing.
 */
export function findBlock(
  text: string,
  markers: BlockMarkers,
): BlockSpan | undefined {
  let start: number | undefined;
  let offset = 0;
  for (;;) {
    const lf = text.indexOf("\n", offset);
    const lineEnd = lf === -1 ? text.length : lf;
    const end =
      lineEnd > offset && text[lineEnd - 1] === "\r" ? lineEnd - 1 : lineEnd;
    const line = text.slice(offset, end);
    if (start === undefined) {
      if (line === markers.begin) start = offset;
    } else if (line === markers.end) {
      return { start, end };
    }
    if (lf === -1) return undefined;
    offset = lf + 1;
  }
}

/**
 * `text` with its block replaced by `block`, which runs from the begin
 * marker through the end marker with no final line break. Everything outside
 * the block is kept byte for byte. When `text` is undefined or empty, the
 * result is the block and a line break; when its markers are missing, the
 * block is added at the end, on lines of its own, followed by a line break.
 */
export function replaceBlock(
  text: string | undefined,
  block: string,
  markers: BlockMarkers,
): string {
  if (text === undefined || text === "") return `${block}\n`;
  const span = findBlock(text, markers);
  if (span !== undefined)
    return text.slice(0, span.start) + block + text.slice(span.end);
  return `${text}${text.endsWith("\n") ? "" : "\n"}${block}\n`;
}

/**
 * The hash the lockfile's `adapters` records for the block in `text`, the
 * content of the file at `path`: the content hash of the block's text, from
 * the begin-marker line through the end-marker line, as a one-file set named
 * by the file's base name (ADR 0041). CRLF counts as LF, as in every file
 * hash. Undefined when the block is not found.
 */
export function hashBlock(
  path: string,
  text: string,
  markers: BlockMarkers,
): string | undefined {
  const span = findBlock(text, markers);
  if (span === undefined) return undefined;
  return hashFile(path, text.slice(span.start, span.end));
}
