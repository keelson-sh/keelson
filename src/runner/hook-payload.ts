// Reading an agent's hook payload (docs/spec/adapters.md#hook-translation):
// the shell command, or the paths of the edited files, at the places the
// agent's row names. Bundled into the runner, so only `node:*` modules and
// APIs on the runner's Node floor are used (ADR 0031).

import type { HookEvent } from "../formats/agent-table.ts";

/** What the runner found in a payload for one canonical event. */
export type PayloadReading =
  /**
   * The shell command, for `before-shell-command`, and the folder the
   * payload says it runs in, if the row names its place and it is there.
   */
  | {
      readonly kind: "command";
      readonly command: string;
      readonly cwd: string | undefined;
    }
  /**
   * The edited paths, as the payload gives them, for `after-file-edit`,
   * and the folder as for a command.
   */
  | {
      readonly kind: "files";
      readonly paths: readonly string[];
      readonly cwd: string | undefined;
    }
  /** The payload is about a tool outside the row's `tools`: no hook runs. */
  | { readonly kind: "other-tool"; readonly tool: string }
  /** The row names no place for what the event needs. */
  | { readonly kind: "unmapped"; readonly field: string }
  /** The payload is not of the shape the row describes. */
  | { readonly kind: "mismatch"; readonly missing: string };

/** The value of a payload found at a dotted path, or why there is none. */
type Found =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false };

/**
 * The value at the dotted `path` in `value`. Where a key holds a string of
 * JSON, as GitHub Copilot's `toolArgs` can, the path goes on inside the
 * parsed value.
 */
function valueAt(value: unknown, path: string): Found {
  let current = value;
  for (const key of path.split(".")) {
    if (typeof current === "string") {
      try {
        current = JSON.parse(current) as unknown;
      } catch {
        return { ok: false };
      }
    }
    if (typeof current !== "object" || current === null) return { ok: false };
    if (!Object.hasOwn(current, key)) return { ok: false };
    current = (current as Record<string, unknown>)[key];
  }
  return { ok: true, value: current };
}

/** The string at `path`, or undefined when there is none or it is empty. */
function stringAt(value: unknown, path: string): string | undefined {
  const found = valueAt(value, path);
  return found.ok && typeof found.value === "string" && found.value !== ""
    ? found.value
    : undefined;
}

const PATCH_HEADER =
  /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+?)\s*$/;

/**
 * The paths a patch in the `apply_patch` format touches, in the order the
 * patch names them, each once: the path of every `*** Add File:`,
 * `*** Update File:` and `*** Delete File:` section, and the target of
 * every `*** Move to:` line (docs/spec/adapters.md#hook-translation).
 */
export function patchPaths(patch: string): string[] {
  const paths: string[] = [];
  for (const line of patch.split(/\r?\n/)) {
    const path = PATCH_HEADER.exec(line)?.[1];
    if (path !== undefined && !paths.includes(path)) paths.push(path);
  }
  return paths;
}

/**
 * Reads the payload `text` for the canonical `event`, by the agent's row
 * for that event (`mapping`). In order:
 * - a row that names no place for the command (`before-shell-command`), or
 *   for the file path or patch text (`after-file-edit`), is `unmapped`;
 * - text that is not a JSON object is a `mismatch`;
 * - where the row names `tools` and the place of the tool's name (`tool`),
 *   a payload without a tool name is a `mismatch`, and one about another
 *   tool is `other-tool`;
 * - a command, file path or patch text that is missing, empty or not a
 *   string, or patch text that names no file, is a `mismatch` naming the
 *   place in the payload.
 * A folder missing from the place the row names (`cwd`) is not a mismatch:
 * the reading's `cwd` is then undefined.
 */
export function readHookPayload(
  event: "before-shell-command" | "after-file-edit",
  mapping: HookEvent,
  text: string,
): PayloadReading {
  const place =
    event === "before-shell-command"
      ? mapping.command
      : (mapping.files ?? mapping.patch);
  if (place === undefined) {
    return {
      kind: "unmapped",
      field:
        event === "before-shell-command" ? "the command" : "the edited file",
    };
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    payload = undefined;
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return { kind: "mismatch", missing: "a JSON object on standard input" };
  }
  if (mapping.tools !== undefined && mapping.tool !== undefined) {
    const tool = stringAt(payload, mapping.tool);
    if (tool === undefined) {
      return {
        kind: "mismatch",
        missing: `the tool's name at ${mapping.tool}`,
      };
    }
    if (!mapping.tools.includes(tool)) return { kind: "other-tool", tool };
  }
  const value = stringAt(payload, place);
  const cwd =
    mapping.cwd === undefined ? undefined : stringAt(payload, mapping.cwd);
  if (event === "before-shell-command") {
    return value === undefined
      ? { kind: "mismatch", missing: `the command at ${place}` }
      : { kind: "command", command: value, cwd };
  }
  if (mapping.files !== undefined) {
    return value === undefined
      ? { kind: "mismatch", missing: `the file's path at ${place}` }
      : { kind: "files", paths: [value], cwd };
  }
  const paths = value === undefined ? [] : patchPaths(value);
  return paths.length === 0
    ? { kind: "mismatch", missing: `patch text naming a file at ${place}` }
    : { kind: "files", paths, cwd };
}
