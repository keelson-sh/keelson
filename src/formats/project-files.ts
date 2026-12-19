// The project's own hooks, checks and MCP entries
// (docs/spec/project-layer.md#project-owned-content, ADR 0065):
// `.agents/project/hooks.json`, `checks.json` and `mcp.json`, each a JSON
// list in the shape of the manifest's `hooks`, `checks` and `mcp` lists. A
// hook's `module` and a check's `script` are read from `.agents/project/`,
// as a pack's are from its folder.
//
// Only `node:*` modules are used, so the runner can read them.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkText, type DocumentKind } from "./document.ts";
import type { ReadResult } from "./keelson-files.ts";
import {
  checkEntrySchema,
  hookEntrySchema,
  mcpEntrySchema,
  type CheckEntry,
  type HookEntry,
  type McpEntry,
} from "./manifest.ts";
import { array } from "./schema.ts";

/** The folder of the project layer, relative to the repository root. */
export const PROJECT_FOLDER = ".agents/project";
/** The project's own hooks. */
export const PROJECT_HOOKS_PATH = `${PROJECT_FOLDER}/hooks.json`;
/** The project's own checks. */
export const PROJECT_CHECKS_PATH = `${PROJECT_FOLDER}/checks.json`;
/** The project's own MCP entries. */
export const PROJECT_MCP_PATH = `${PROJECT_FOLDER}/mcp.json`;

/**
 * The name that stands where a pack's name would for the project's own
 * hooks and checks in the runner's output (ADR 0065). A pack's name is
 * always `namespace/name`, so it never equals this.
 */
export const PROJECT_LABEL = "project";

/** One of the project's files: its path and its format. */
export interface ProjectFile<T> {
  readonly path: string;
  readonly kind: DocumentKind;
  /** Never set: it carries the type of the file's entries. */
  readonly entries?: readonly T[];
}

export const PROJECT_HOOKS: ProjectFile<HookEntry> = {
  path: PROJECT_HOOKS_PATH,
  kind: {
    label: "project's hooks file",
    rule: "project-file-field",
    schema: array(hookEntrySchema, {
      hint: "a list of hook entries",
      uniqueBy: "id",
    }),
  },
};

export const PROJECT_CHECKS: ProjectFile<CheckEntry> = {
  path: PROJECT_CHECKS_PATH,
  kind: {
    label: "project's checks file",
    rule: "project-file-field",
    schema: array(checkEntrySchema, {
      hint: "a list of check entries",
      uniqueBy: "id",
    }),
  },
};

export const PROJECT_MCP: ProjectFile<McpEntry> = {
  path: PROJECT_MCP_PATH,
  kind: {
    label: "project's MCP file",
    rule: "project-file-field",
    schema: array(mcpEntrySchema, {
      hint: "a list of MCP entries",
      uniqueBy: "name",
    }),
  },
};

/**
 * The project file `file` from its `text`: missing when the text is
 * undefined; invalid, with its issues, when it is not JSON or is not a
 * list in the shape of the manifest's matching list, ids or names unique;
 * valid otherwise.
 */
export function checkProjectFile<T>(
  file: ProjectFile<T>,
  text: string | undefined,
): ReadResult<readonly T[]> {
  if (text === undefined) return { state: "missing", path: file.path };
  const result = checkText(file.kind, text);
  if (!result.valid)
    return { state: "invalid", path: file.path, issues: result.issues };
  return {
    state: "valid",
    path: file.path,
    value: result.value as readonly T[],
    issues: result.issues,
  };
}

/**
 * Reads the project file `file` under `root`, with the states of
 * {@link checkProjectFile}. Other read errors are thrown.
 */
export function readProjectFile<T>(
  root: string,
  file: ProjectFile<T>,
): ReadResult<readonly T[]> {
  let text: string;
  try {
    text = readFileSync(join(root, file.path), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return { state: "missing", path: file.path };
    throw error;
  }
  return checkProjectFile(file, text);
}

/**
 * The path of the project's hook module or check script `path`, as its
 * file gives it, relative to the repository root: `hooks/x.mjs` is
 * `.agents/project/hooks/x.mjs`.
 */
export function projectScript(path: string): string {
  return `${PROJECT_FOLDER}/${path}`;
}
