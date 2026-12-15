// The keelson block in the repository's `.gitattributes` (ADR 0041;
// docs/spec/lockfile-and-updates.md#content-hash): one line per pack-owned
// file, for the runner and per adapter copy, asking git to keep text files
// with LF endings and to leave binary files alone, and marking adapter
// copies as generated so GitHub and GitLab collapse them in review.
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

/** The attributes that mark a file as generated on GitHub and GitLab. */
export const GENERATED_ATTRIBUTES =
  "linguist-generated=true gitlab-generated=true";

/**
 * The block's line for one file: `<path> -text` when the content is binary
 * by the content hash's test, otherwise `<path> text eol=lf`; for a
 * `generated` file, such as an adapter copy, followed by
 * {@link GENERATED_ATTRIBUTES}.
 */
export function gitattributesLine(
  path: string,
  content: Uint8Array,
  generated = false,
): string {
  const line = isBinary(content) ? `${path} -text` : `${path} text eol=lf`;
  return generated ? `${line} ${GENERATED_ATTRIBUTES}` : line;
}

/**
 * The block for the given files (path relative to the root, with `/`, to
 * content): the begin marker, one line per file sorted by the UTF-8 bytes of
 * its path, the paths in `generated` marked as generated, and the end
 * marker, joined with LF, with no final line break.
 */
export function gitattributesBlock(
  files: ReadonlyMap<string, Uint8Array>,
  generated: ReadonlySet<string> = new Set(),
): string {
  const paths = [...files.keys()].sort((a, b) =>
    Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8")),
  );
  return [
    GITATTRIBUTES_MARKERS.begin,
    ...paths.map((path) =>
      gitattributesLine(
        path,
        files.get(path) as Uint8Array,
        generated.has(path),
      ),
    ),
    GITATTRIBUTES_MARKERS.end,
  ].join("\n");
}
