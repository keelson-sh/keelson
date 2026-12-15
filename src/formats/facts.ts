// .agents/project/facts.json, the facts file (docs/spec/project-layer.md).
//
// Known keys are typed; an unknown key is a warning, so a file an agent wrote
// into, or one from a newer CLI, still loads (ADR 0033).

import type { DocumentKind } from "./document.ts";
import {
  KNOWN_SCHEMA,
  NAME,
  NAME_HINT,
  RELATIVE_PATH,
  RELATIVE_PATH_HINT,
} from "./primitives.ts";
import {
  array,
  constant,
  object,
  record,
  string,
  type Field,
  type Schema,
} from "./schema.ts";

/** The facts file, relative to the repository root. */
export const FACTS_PATH = ".agents/project/facts.json";

export interface FactGroups {
  readonly project?: { readonly name?: string; readonly kind?: string };
  readonly language?: { readonly prose?: string; readonly ui?: string };
  readonly stack?: {
    readonly packageManager?: string;
    readonly manifests?: readonly string[];
  };
  readonly commands?: Readonly<
    Partial<
      Record<"install" | "dev" | "build" | "test" | "lint" | "format", string>
    >
  >;
  readonly tracker?: { readonly type?: string; readonly cli?: string };
  readonly docs?: Readonly<Record<string, string>>;
}

export interface Facts extends FactGroups {
  readonly schema: 1;
  readonly workspaces?: Readonly<Record<string, FactGroups>>;
}

const UNKNOWN_FIX =
  "Use a key from keelson's fixed set; skills cannot require other keys.";

const value = (hint: string): Schema => string({ hint });
const path = string({ hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH });

function group(hint: string, keys: Readonly<Record<string, Schema>>): Field {
  const fields: Record<string, Field> = {};
  for (const [key, schema] of Object.entries(keys)) fields[key] = { schema };
  return {
    schema: object({
      hint,
      unknown: "warning",
      unknownFix: UNKNOWN_FIX,
      fields,
    }),
  };
}

const groups: Record<string, Field> = {
  project: group("an object with name and kind", {
    name: value("the project's name"),
    kind: value("what kind of project it is"),
  }),
  language: group("an object with prose and ui", {
    prose: value("a language code such as en"),
    ui: value("a language code such as en"),
  }),
  stack: group("an object with packageManager and manifests", {
    packageManager: value("the package manager's name"),
    manifests: array(path, {
      hint: "a list of manifest paths",
      uniqueBy: true,
    }),
  }),
  commands: group("an object of commands", {
    install: value("a command"),
    dev: value("a command"),
    build: value("a command"),
    test: value("a command"),
    lint: value("a command"),
    format: value("a command"),
  }),
  tracker: group("an object with type and cli", {
    type: value("the issue tracker host, such as github"),
    cli: value("the tracker's command-line tool"),
  }),
  docs: {
    schema: record(path, {
      hint: "a map of long-fact names to paths",
      key: { hint: NAME_HINT, pattern: NAME },
    }),
  },
};

const workspace = object({
  hint: "an object of facts for this workspace",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  forbidden: {
    schema:
      "Remove `schema`; only the root of the facts file has a format number.",
    workspaces:
      "Move these workspaces to the root `workspaces`; workspaces do not nest.",
  },
  fields: groups,
});

export const factsSchema: Schema = object({
  hint: "a facts object",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  description: "keelson facts file (.agents/project/facts.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    ...groups,
    workspaces: {
      schema: record(workspace, {
        hint: "a map of workspace paths to facts",
        key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH },
      }),
    },
  },
});

export const factsKind: DocumentKind = {
  label: "facts file",
  rule: "facts-field",
  schema: factsSchema,
};
