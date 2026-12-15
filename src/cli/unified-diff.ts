// A unified diff of two versions of one file, for people to read: the
// update plan shows it for each script that needs a new yes
// (docs/spec/sources-and-trust.md#script-consent), and `fork diff` and
// `fork upstream` can show their patches with it. Lines are compared after
// the content hash's line-ending rule, so CRLF and LF are the same line.
// The edit script is Myers' O((N+M)D) difference algorithm.

import { isBinary, normalizeLineEndings } from "../hash/content-hash.ts";

/** One side of a diff. */
export interface DiffSide {
  /** The header label, such as `.agents/skills/tdd/run.py (1.2.0)`. */
  readonly label: string;
  /** The file's bytes; undefined when the file does not exist on this side. */
  readonly content: Uint8Array | undefined;
}

/** One line of a file, and whether a newline ends it. */
interface Line {
  readonly text: string;
  readonly newline: boolean;
}

type Edit =
  | { readonly kind: "equal" | "delete"; readonly line: Line }
  | { readonly kind: "insert"; readonly line: Line };

/** The lines of `content`, CRLF read as LF; none for a missing or empty file. */
function linesOf(content: Uint8Array | undefined): Line[] {
  if (content === undefined || content.length === 0) return [];
  const parts = new TextDecoder()
    .decode(normalizeLineEndings(content))
    .split("\n");
  const last = parts.pop() as string;
  const lines = parts.map((text) => ({ text, newline: true }));
  if (last !== "") lines.push({ text: last, newline: false });
  return lines;
}

const same = (a: Line, b: Line): boolean =>
  a.text === b.text && a.newline === b.newline;

/**
 * The shortest edit script from `a` to `b` (Myers 1986): equal, deleted and
 * inserted lines in order, deletions before insertions at each place.
 */
function editScript(a: readonly Line[], b: readonly Line[]): Edit[] {
  const n = a.length;
  const m = b.length;
  const offset = n + m + 1;
  const v = new Int32Array(2 * offset + 1);
  const trace: Int32Array[] = [];
  let found = false;
  for (let d = 0; d <= n + m && !found; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const down =
        k === -d ||
        (k !== d &&
          (v[offset + k - 1] as number) < (v[offset + k + 1] as number));
      let x = down
        ? (v[offset + k + 1] as number)
        : (v[offset + k - 1] as number) + 1;
      let y = x - k;
      while (x < n && y < m && same(a[x] as Line, b[y] as Line)) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = true;
        break;
      }
    }
  }
  const edits: Edit[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const before = trace[d] as Int32Array;
    const k = x - y;
    const down =
      k === -d ||
      (k !== d &&
        (before[offset + k - 1] as number) <
          (before[offset + k + 1] as number));
    const previousK = down ? k + 1 : k - 1;
    const previousX = before[offset + previousK] as number;
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      edits.push({ kind: "equal", line: a[x - 1] as Line });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === previousX)
        edits.push({ kind: "insert", line: b[y - 1] as Line });
      else edits.push({ kind: "delete", line: a[x - 1] as Line });
    }
    x = previousX;
    y = previousY;
  }
  return edits.reverse();
}

/** A hunk range as unified diffs write it: `start` alone for one line. */
function range(start: number, count: number): string {
  return count === 1 ? `${start}` : `${start},${count}`;
}

/** The lines of one edit: its prefix and text, and a marker when no newline ends it. */
function shown(edit: Edit): string[] {
  const prefix = { equal: " ", delete: "-", insert: "+" }[edit.kind];
  return [
    `${prefix}${edit.line.text}`,
    ...(edit.line.newline ? [] : ["\\ No newline at end of file"]),
  ];
}

/**
 * The unified diff from `before` to `after`, as lines without newlines:
 * the `---` and `+++` headers with the sides' labels, then each hunk with
 * `context` lines of context (3 by default), hunks whose context touches
 * joined into one. A side whose file is missing counts as empty, so a new
 * file is all added lines. A last line without a newline is followed by
 * `\ No newline at end of file`. CRLF counts as LF, as in the content hash.
 * Equal content gives no lines. When either side is binary, by the content
 * hash's test (a NUL byte), the diff is one line saying that the file
 * changed.
 */
export function unifiedDiff(
  before: DiffSide,
  after: DiffSide,
  context = 3,
): string[] {
  const binary = [before.content, after.content].some(
    (content) => content !== undefined && isBinary(content),
  );
  if (binary) {
    return [`Binary file ${after.label} differs from ${before.label}.`];
  }
  const edits = editScript(linesOf(before.content), linesOf(after.content));
  const changed = edits.flatMap((edit, i) =>
    edit.kind === "equal" ? [] : [i],
  );
  if (changed.length === 0) return [];

  // Old and new line numbers before each edit.
  const oldAt: number[] = [];
  const newAt: number[] = [];
  let oldLine = 0;
  let newLine = 0;
  for (const edit of edits) {
    oldAt.push(oldLine);
    newAt.push(newLine);
    if (edit.kind !== "insert") oldLine++;
    if (edit.kind !== "delete") newLine++;
  }

  const out = [`--- ${before.label}`, `+++ ${after.label}`];
  let i = 0;
  while (i < changed.length) {
    let j = i;
    while (
      j + 1 < changed.length &&
      (changed[j + 1] as number) - (changed[j] as number) - 1 <= 2 * context
    )
      j++;
    const start = Math.max(0, (changed[i] as number) - context);
    const end = Math.min(edits.length, (changed[j] as number) + 1 + context);
    const hunk = edits.slice(start, end);
    const oldCount = hunk.filter((edit) => edit.kind !== "insert").length;
    const newCount = hunk.filter((edit) => edit.kind !== "delete").length;
    const oldStart = (oldAt[start] as number) + (oldCount === 0 ? 0 : 1);
    const newStart = (newAt[start] as number) + (newCount === 0 ? 0 : 1);
    out.push(
      `@@ -${range(oldStart, oldCount)} +${range(newStart, newCount)} @@`,
      ...hunk.flatMap(shown),
    );
    i = j + 1;
  }
  return out;
}
