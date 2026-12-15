// The keelson block in the repository's `.gitattributes` (ADR 0041;
// docs/spec/lockfile-and-updates.md#content-hash): one line per pack-owned
// file and for the runner, asking git to keep text files with LF endings
// and to leave binary files alone.
//
// Only `node:*` modules are used, so the runner's verify can use it.

import { Buffer } from "node:buffer";
import { isBinary } from "../hash/content-hash.ts";
import type { BlockMarkers } from "./keelson-block.ts";

/** The file, relative to the repository root. */
export const GITATTRIBUTES_PATH = ".gitattributes";

/** The block's key in the lockfile's `adapters`. */
export const GITATTRIBUTES_KEY = `${GITATTRIBUTES_PATH}#keelson`;

/** The block's marker lines, the AGENTS.md markers as `#` comments. */
export const GITATTRIBUTES_MARKERS: BlockMarkers = {
  begin: "# keelson:begin — generated, edit outside this block",
  end: "# keelson:end",
};

/**
 * The block's line for one file: `<path> -text` when the content is binary
 * by the content hash's test, otherwise `<path> text eol=lf`.
 */
export function gitattributesLine(path: string, content: Uint8Array): string {
  return isBinary(content) ? `${path} -text` : `${path} text eol=lf`;
}

/**
 * The block for the given files (path relative to the root, with `/`, to
 * content): the begin marker, one line per file sorted by the UTF-8 bytes of
 * its path, and the end marker, joined with LF, with no final line break.
 */
export function gitattributesBlock(
  files: ReadonlyMap<string, Uint8Array>,
): string {
  const paths = [...files.keys()].sort((a, b) =>
    Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8")),
  );
  return [
    GITATTRIBUTES_MARKERS.begin,
    ...paths.map((path) =>
      gitattributesLine(path, files.get(path) as Uint8Array),
    ),
    GITATTRIBUTES_MARKERS.end,
  ].join("\n");
}
