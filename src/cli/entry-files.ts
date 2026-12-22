// The entry files (docs/spec/adapters.md#entry-files-and-rules): the keelson
// block in `AGENTS.md`, written whatever agents the project uses, and each
// agent's entry pointer. A pointer is a file of its own, generated and
// hashed by its path, when its file is missing or holds only the pointer;
// otherwise it sits in a keelson block, hashed as `<path>#keelson`, and the
// rest of the file is left alone. When an agent goes, keelson deletes a
// pointer file it created and removes only its block from a file it did
// not create. Where a folder holds a pointer's path, no pointer is written
// and the folder is left alone (ADR 0105).

import {
  BLOCK_SUFFIX,
  blockFileOf,
  ENTRY_KEY,
  ENTRY_PATH,
  entryBlock,
  MARKDOWN_MARKERS,
  onlyPointer,
  pointerBlock,
  type SkillIndex,
} from "../formats/entry-block.ts";
import { GITATTRIBUTES_PATH } from "../formats/gitattributes.ts";
import {
  findBlock,
  hashBlock,
  replaceBlock,
} from "../formats/keelson-block.ts";
import type { Rule } from "../formats/rule-file.ts";
import type { Pointer } from "./adapters.ts";

export interface EntryFilesInput {
  /** The lockfile's earlier `adapters`. */
  readonly earlier: Readonly<Record<string, string>>;
  /** A file's text as the command's changes leave it; undefined when missing. */
  readonly read: (path: string) => string | undefined;
  /** Whether a folder holds `path`; `read` is never called on such a path. */
  readonly isFolder: (path: string) => boolean;
  /** Every rule in `.agents/rules/`, sorted by path. */
  readonly rules: readonly Rule[];
  /** The installed packs with scripts from a source that is not official. */
  readonly unverified: readonly string[];
  /** What the block says about the project's skills. */
  readonly skills: SkillIndex;
  /** The pointers the project's agents need. */
  readonly pointers: readonly Pointer[];
  /**
   * The pointer line of every file the agent table points from, by path,
   * so a pointer file keelson created for an agent that is gone is known.
   */
  readonly pointerFiles: ReadonlyMap<string, string>;
}

export interface EntryFiles {
  /** The new text of each file whose keelson block is written or removed. */
  readonly texts: ReadonlyMap<string, string>;
  /** The pointer files keelson owns as generated files, with their text. */
  readonly generated: ReadonlyMap<string, string>;
  /** The hash of each keelson block written, by its `adapters` key. */
  readonly blocks: Readonly<Record<string, string>>;
  /** The pointer files keelson created that are no longer needed. */
  readonly deletes: readonly string[];
  /**
   * The pointer files settled here, which the generic deletion of adapter
   * files that are no longer generated must leave alone.
   */
  readonly settled: ReadonlySet<string>;
  /** Facts the plan states, one sentence each. */
  readonly notes: readonly string[];
}

/** `text` without the block from `start` to `end` and that block's line break. */
function withoutBlock(text: string, start: number, end: number): string {
  const rest = text.slice(end);
  const lineBreak = rest.startsWith("\r\n") ? 2 : rest.startsWith("\n") ? 1 : 0;
  return text.slice(0, start) + rest.slice(lineBreak);
}

/**
 * The entry files: `AGENTS.md` with its block written, created when
 * missing, replaced in place, or added at the end with a note when its
 * markers are missing; each pointer as a generated file, created with the
 * pointer line or taken over as it is when it holds only that line, or
 * else as a block; and the pointers of agents that are gone taken away: a
 * pointer file keelson created deleted while it still holds only the
 * pointer, and left with a note when it holds more; a pointer block
 * removed from its file, the rest of the file kept. A pointer whose path a
 * folder holds is not written, with a note, and an earlier entry whose path
 * a folder now holds is treated as a file that is gone (ADR 0105).
 */
export function entryFiles(input: EntryFilesInput): EntryFiles {
  const texts = new Map<string, string>();
  const generated = new Map<string, string>();
  const blocks: Record<string, string> = {};
  const deletes: string[] = [];
  const settled = new Set<string>();
  const notes: string[] = [];

  const writeBlock = (path: string, block: string, missing: string): void => {
    const current = input.read(path);
    if (
      current !== undefined &&
      current !== "" &&
      findBlock(current, MARKDOWN_MARKERS) === undefined
    ) {
      notes.push(missing);
    }
    const text = replaceBlock(current, block, MARKDOWN_MARKERS);
    texts.set(path, text);
    blocks[`${path}${BLOCK_SUFFIX}`] = hashBlock(
      path,
      text,
      MARKDOWN_MARKERS,
    ) as string;
  };

  writeBlock(
    ENTRY_PATH,
    entryBlock(input.rules, input.unverified, input.skills),
    `${ENTRY_PATH} has no keelson block, so keelson adds the block at the end of the file.`,
  );

  const readFile = (path: string): string | undefined =>
    input.isFolder(path) ? undefined : input.read(path);

  for (const { path, line } of input.pointers) {
    settled.add(path);
    if (input.isFolder(path)) {
      notes.push(
        `${path} is a folder, so keelson writes no pointer to ${ENTRY_PATH} there and leaves the folder alone.`,
      );
      continue;
    }
    const current = input.read(path);
    if (current === undefined || onlyPointer(current, line)) {
      generated.set(path, current ?? `${line}\n`);
    } else {
      writeBlock(
        path,
        pointerBlock(line),
        `${path} holds content of its own and no keelson block, so keelson adds its pointer to ${ENTRY_PATH} in a block at the end of the file.`,
      );
    }
  }

  for (const [key] of Object.entries(input.earlier)) {
    const line = input.pointerFiles.get(key);
    if (line !== undefined && !settled.has(key)) {
      settled.add(key);
      const current = readFile(key);
      if (current === undefined) continue;
      if (onlyPointer(current, line)) deletes.push(key);
      else
        notes.push(
          `${key}, which keelson created, now holds more than the pointer to ${ENTRY_PATH}, so keelson leaves it.`,
        );
      continue;
    }
    const path = blockFileOf(key);
    if (
      path === undefined ||
      path === GITATTRIBUTES_PATH ||
      key === ENTRY_KEY ||
      Object.hasOwn(blocks, key)
    )
      continue;
    const current = readFile(path);
    const span =
      current === undefined ? undefined : findBlock(current, MARKDOWN_MARKERS);
    if (current === undefined || span === undefined) continue;
    texts.set(path, withoutBlock(current, span.start, span.end));
  }
  return { texts, generated, blocks, deletes: deletes.sort(), settled, notes };
}
