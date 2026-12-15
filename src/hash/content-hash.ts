// The content hash, shared by the CLI and the runner.
//
// keelson uses the algorithm documented by the skills CLI ("Lock File Content
// Hash" in its README), so other tools can reproduce it:
//
//   1. Paths are written with `/`.
//   2. In text files (files without a NUL byte), CRLF becomes LF.
//   3. Files are sorted by the raw UTF-8 bytes of their path.
//   4. For each file, `path NUL length NUL content` goes into one SHA-256,
//      where length is the decimal byte length after step 2.
//   5. The digest is lowercase hex.
//
// This module is bundled into the runner, so it uses only `node:*` APIs that
// exist on the runner's Node floor (ADR 0031).

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

export interface HashInput {
  /** Path relative to the hashed folder, with `/` or `\` separators. */
  readonly path: string;
  /** File bytes, or a string taken as UTF-8. */
  readonly content: Uint8Array | string;
}

const NUL = 0x00;
const CR = 0x0d;
const LF = 0x0a;

/**
 * True when the content is binary: it holds a NUL byte. Everything else is
 * text, whose CRLF the hash turns into LF. The `.gitattributes` block uses
 * the same test (ADR 0041).
 */
export function isBinary(content: Uint8Array): boolean {
  return content.includes(NUL);
}

/**
 * Replaces CRLF with LF in text content. Binary content ({@link isBinary})
 * is returned unchanged, as is content without a CRLF.
 */
export function normalizeLineEndings(content: Uint8Array): Uint8Array {
  if (isBinary(content)) return content;
  let crlf = 0;
  for (let i = 0; i + 1 < content.length; i++) {
    if (content[i] === CR && content[i + 1] === LF) crlf++;
  }
  if (crlf === 0) return content;
  const out = new Uint8Array(content.length - crlf);
  let j = 0;
  for (let i = 0; i < content.length; i++) {
    const byte = content[i] as number;
    if (byte === CR && content[i + 1] === LF) continue;
    out[j++] = byte;
  }
  return out;
}

/** Computes the content hash of a set of files. */
export function hashFiles(files: readonly HashInput[]): string {
  const entries = files.map((file) => {
    const path = file.path.split("\\").join("/");
    const content =
      typeof file.content === "string"
        ? Buffer.from(file.content, "utf8")
        : file.content;
    return {
      path,
      pathBytes: Buffer.from(path, "utf8"),
      content: normalizeLineEndings(content),
    };
  });
  entries.sort((a, b) => Buffer.compare(a.pathBytes, b.pathBytes));

  const hash = createHash("sha256");
  let previous: Buffer | undefined;
  for (const entry of entries) {
    if (previous?.equals(entry.pathBytes) === true) {
      throw new Error(`content hash: duplicate path ${entry.path}`);
    }
    previous = entry.pathBytes;
    hash.update(entry.pathBytes);
    hash.update("\0");
    hash.update(String(entry.content.length));
    hash.update("\0");
    hash.update(entry.content);
  }
  return hash.digest("hex");
}

/**
 * The hash of one file, as the lockfile records it for an installed or
 * generated file: the content hash of a one-file set named by the file's base
 * name (ADR 0035). This is also the skills CLI's single-file hash.
 */
export function hashFile(path: string, content: Uint8Array | string): string {
  const name = path.split(/[\\/]/).at(-1) ?? path;
  return hashFiles([{ path: name, content }]);
}
