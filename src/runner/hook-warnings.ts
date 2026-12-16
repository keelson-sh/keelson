// The record of hook payload mismatches (ADR 0058): when an agent's payload
// does not have the shape its row describes, the runner allows and adds
// the mismatch to `keelson/hook-warnings.json` in the repository's git
// folder, which git does not track. A local verify lists them; CI, with no
// such file, sees nothing. Bundled into the runner, so only `node:*`
// modules and APIs on the runner's Node floor are used (ADR 0031).

import {
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

/** The record's path inside the git folder. */
export const HOOK_WARNINGS_FILE = "keelson/hook-warnings.json";

/** One payload that did not have the shape the agent's row describes. */
export interface HookMismatch {
  /** The agent id, as in the hook line. */
  readonly agent: string;
  /** The canonical event. */
  readonly event: string;
  /** What the payload did not have, such as `the command at tool_input.command`. */
  readonly missing: string;
  /** When it last happened, as an ISO 8601 time in UTC. */
  readonly time: string;
}

/**
 * The repository's git folder: `<root>/.git` when it is a folder, the
 * folder a `.git` file points at with its `gitdir:` line (a worktree or a
 * submodule), resolved from `root`, or undefined when there is neither.
 */
export function gitFolder(root: string): string | undefined {
  const dotGit = join(root, ".git");
  try {
    if (statSync(dotGit).isDirectory()) return dotGit;
    const line = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, "utf8"));
    return line?.[1] === undefined ? undefined : resolve(root, line[1]);
  } catch {
    return undefined;
  }
}

/** The record's absolute path for the repository at `root`, if it has a git folder. */
export function hookWarningsPath(root: string): string | undefined {
  const git = gitFolder(root);
  return git === undefined ? undefined : join(git, HOOK_WARNINGS_FILE);
}

/** True when `value` is a mismatch as the record holds it. */
function isMismatch(value: unknown): value is HookMismatch {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return ["agent", "event", "missing", "time"].every(
    (key) => typeof fields[key] === "string",
  );
}

/** What the record holds. */
export type HookWarningsRead =
  | { readonly state: "none" }
  | {
      readonly state: "found";
      readonly path: string;
      readonly mismatches: readonly HookMismatch[];
    }
  | { readonly state: "unreadable"; readonly path: string };

/**
 * Reads the record of the repository at `root`. `none` when there is no
 * git folder or no record; `unreadable` when the record is not a JSON
 * object with a `mismatches` list of mismatches.
 */
export function readHookWarnings(root: string): HookWarningsRead {
  const path = hookWarningsPath(root);
  if (path === undefined) return { state: "none" };
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return { state: "none" };
    return { state: "unreadable", path };
  }
  try {
    const value = JSON.parse(text) as { mismatches?: unknown };
    const list = value.mismatches;
    if (Array.isArray(list) && list.every(isMismatch))
      return { state: "found", path, mismatches: list };
  } catch {
    // Not JSON: unreadable, below.
  }
  return { state: "unreadable", path };
}

/**
 * Adds `mismatch` to the record of the repository at `root`, and returns
 * true when it was written. The record keeps one entry per agent, event
 * and what was missing, with the latest time. Without a git folder nothing
 * is written. An unreadable record is replaced. It never throws: a record
 * that cannot be written must not fail the hook. The record is replaced
 * through a temporary file, so a reader never sees half of it.
 */
export function recordHookMismatch(
  root: string,
  mismatch: HookMismatch,
): boolean {
  try {
    const path = hookWarningsPath(root);
    if (path === undefined) return false;
    const read = readHookWarnings(root);
    const kept = (read.state === "found" ? read.mismatches : []).filter(
      (entry) =>
        entry.agent !== mismatch.agent ||
        entry.event !== mismatch.event ||
        entry.missing !== mismatch.missing,
    );
    const record = { mismatches: [...kept, mismatch] };
    mkdirSync(dirname(path), { recursive: true });
    const temporary = `${path}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`);
    renameSync(temporary, path);
    return true;
  } catch {
    return false;
  }
}
