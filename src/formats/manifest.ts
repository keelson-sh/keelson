// pack.json, the pack manifest (docs/spec/pack-format.md, ADR 0033).

import type { DocumentKind } from "./document.ts";
import {
  CHECK_SCRIPT,
  COMMIT,
  COMMIT_HINT,
  DEPENDENCY,
  DEPENDENCY_HINT,
  ENV_NAME,
  GIT_URL,
  HOOK_MODULE,
  KNOWN_SCHEMA,
  NAME,
  NAME_HINT,
  NAME_MAX_LENGTH,
  RELATIVE_PATH,
  RELATIVE_PATH_HINT,
  READS_ENTRY,
  RULE_FILE,
  SEMVER,
  SEMVER_HINT,
  SHORT_FACT_KEYS,
  SPDX,
  SPDX_HINT,
  type ShortFactKey,
} from "./primitives.ts";
import {
  array,
  constant,
  object,
  oneOf,
  string,
  type Issue,
  type Schema,
} from "./schema.ts";

export type Invocation = "auto" | "manual";
export type HookEvent = "before-shell-command" | "after-file-edit";

export interface SkillEntry {
  readonly name: string;
  readonly invocation: Invocation;
  /** Skills whose trigger overlap this skill acknowledges (ADR 0034). */
  readonly overlaps?: readonly string[];
}

export interface HookEntry {
  readonly id: string;
  readonly event: HookEvent;
  readonly module: string;
  readonly match?: readonly string[];
}

export interface McpEntry {
  readonly name: string;
  readonly command: string;
  readonly args?: readonly string[];
  readonly env?: readonly string[];
}

export interface CheckEntry {
  readonly id: string;
  readonly script: string;
  readonly description: string;
}

export interface Origin {
  readonly repository: string;
  readonly path: string;
  readonly commit: string;
  readonly license: string;
  readonly modified: true;
  readonly licenseFile: string;
  readonly noticeFile?: string;
}

/** A pack's `facts` (docs/spec/pack-format.md#fields). */
export interface FactNeeds {
  readonly requires?: readonly ShortFactKey[];
  /** Facts read when present: long-fact names, and short keys (ADR 0035). */
  readonly reads?: readonly string[];
  /**
   * Long-fact names the pack's skills create and register in the facts
   * file's `docs` map (ADR 0082).
   */
  readonly writes?: readonly string[];
}

export interface Manifest {
  readonly schema: 1;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly license: string;
  readonly skills?: readonly SkillEntry[];
  readonly rules?: readonly string[];
  readonly hooks?: readonly HookEntry[];
  readonly mcp?: readonly McpEntry[];
  readonly checks?: readonly CheckEntry[];
  readonly facts?: FactNeeds;
  readonly requires?: readonly string[];
  readonly suggests?: readonly string[];
  readonly detect?: readonly { readonly anyFile: readonly string[] }[];
  readonly stack?: readonly string[];
  readonly origin?: Origin;
  readonly minKeelson?: string;
}

export const nameSchema = (what: string): Schema =>
  string({
    hint: NAME_HINT,
    pattern: NAME,
    maxLength: NAME_MAX_LENGTH,
    rule: "name-invalid",
    fix: `Rename the ${what} to lowercase letters and digits joined by single hyphens.`,
  });

const text = (hint: string, description?: string): Schema =>
  string({
    hint,
    oneLine: true,
    ...(description === undefined ? {} : { description }),
  });

const strings = (hint: string, item: Schema, minItems?: number): Schema =>
  array(item, {
    hint,
    uniqueBy: true,
    ...(minItems === undefined ? {} : { minItems }),
  });

/**
 * A pack's `facts`: the short facts it requires, the facts it reads when
 * present, and the long facts it writes. The lockfile records the same
 * object (ADR 0070, ADR 0082).
 */
export const factNeedsSchema: Schema = object({
  hint: "an object with requires, reads and writes",
  unknown: "error",
  fields: {
    requires: {
      schema: strings(
        "a list of short fact keys",
        oneOf(SHORT_FACT_KEYS, {
          hint: `one of the short fact keys (${SHORT_FACT_KEYS.join(", ")})`,
          fix: "Use a key from the fixed set in the project layer, or name the need as a long fact in facts.reads.",
        }),
      ),
    },
    reads: {
      schema: strings(
        "a list of facts read when present: long-fact names and short fact keys",
        string({
          hint: "a long-fact name, or a short fact key such as commands.lint",
          pattern: READS_ENTRY,
          maxLength: NAME_MAX_LENGTH,
          fix: "Write a long-fact name in lowercase letters and digits joined by hyphens, or a short fact key from the fixed set.",
        }),
      ),
    },
    writes: {
      schema: strings(
        "a list of long-fact names the pack's skills write and register",
        string({
          hint: "a long-fact name such as testing-conventions",
          pattern: NAME,
          maxLength: NAME_MAX_LENGTH,
          fix: "Write a long-fact name in lowercase letters and digits joined by hyphens; short facts cannot be listed here.",
        }),
      ),
    },
  },
});

const pattern = (hint: string, value: RegExp): Schema =>
  string({ hint, pattern: value });

const dependencies = (what: string): Schema =>
  strings(
    `a list of packs this pack ${what}`,
    string({
      hint: DEPENDENCY_HINT,
      pattern: DEPENDENCY,
      rule: "dependency-name",
      fix: 'Name a pack from the same source ("grilling") or from the official catalog ("official/grilling").',
    }),
  );

const skill = object({
  hint: 'a skill entry such as { "name": "tdd", "invocation": "auto" }',
  unknown: "error",
  fields: {
    name: { required: true, schema: nameSchema("skill") },
    invocation: {
      required: true,
      schema: oneOf(["auto", "manual"], { hint: '"auto" or "manual"' }),
    },
    overlaps: {
      schema: strings(
        "a list of skill names whose overlap is acknowledged",
        nameSchema("skill"),
      ),
    },
  },
});

/** One hook entry of a manifest, which the lockfile also records as it is (ADR 0056). */
export const hookEntrySchema: Schema = object({
  hint: "a hook entry with an id, an event and a module",
  unknown: "error",
  fields: {
    id: { required: true, schema: nameSchema("hook id") },
    event: {
      required: true,
      schema: oneOf(["before-shell-command", "after-file-edit"], {
        hint: '"before-shell-command" or "after-file-edit"',
      }),
    },
    module: {
      required: true,
      schema: pattern(
        'a .mjs file under hooks/, such as "hooks/name.mjs"',
        HOOK_MODULE,
      ),
    },
    match: {
      schema: strings("a list of file patterns", text("a file pattern"), 1),
    },
  },
});

/** One MCP entry of a manifest, which the lockfile also records as it is (ADR 0051). */
export const mcpEntrySchema: Schema = object({
  hint: "an MCP entry with a name and a command",
  unknown: "error",
  fields: {
    name: { required: true, schema: nameSchema("MCP server") },
    command: {
      required: true,
      schema: text("the command that starts the server"),
    },
    args: {
      schema: array(string({ hint: "a string" }), {
        hint: "a list of strings",
      }),
    },
    env: {
      schema: strings(
        "a list of environment variable names",
        string({
          hint: "an environment variable name, not a value",
          pattern: ENV_NAME,
          rule: "mcp-env-value",
          fix: "Replace the value with the variable's name; values come from each user's environment.",
        }),
      ),
    },
  },
});

/** One check entry of a manifest, which the lockfile also records as it is (ADR 0056). */
export const checkEntrySchema: Schema = object({
  hint: "a check entry with an id, a script and a description",
  unknown: "error",
  fields: {
    id: { required: true, schema: nameSchema("check id") },
    script: {
      required: true,
      schema: pattern(
        'a .mjs file under checks/, such as "checks/name.mjs"',
        CHECK_SCRIPT,
      ),
    },
    description: {
      required: true,
      schema: text("one line describing the rule the check enforces"),
    },
  },
});

const origin = object({
  hint: "an origin object",
  unknown: "error",
  fields: {
    repository: {
      required: true,
      schema: pattern("the upstream repository's git URL", GIT_URL),
    },
    path: {
      required: true,
      schema: pattern(RELATIVE_PATH_HINT, RELATIVE_PATH),
    },
    commit: { required: true, schema: pattern(COMMIT_HINT, COMMIT) },
    license: { required: true, schema: pattern(SPDX_HINT, SPDX) },
    modified: {
      required: true,
      schema: constant(true, {
        hint: "true: adapted files are always modified",
      }),
    },
    licenseFile: {
      required: true,
      schema: pattern(
        `the path of the upstream license text: ${RELATIVE_PATH_HINT}`,
        RELATIVE_PATH,
      ),
    },
    noticeFile: {
      schema: pattern(
        `the path of the upstream NOTICE file: ${RELATIVE_PATH_HINT}`,
        RELATIVE_PATH,
      ),
    },
  },
});

export const manifestSchema: Schema = object({
  hint: "a pack manifest object",
  unknown: "error",
  description: "keelson pack manifest (pack.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    name: { required: true, schema: nameSchema("pack") },
    version: { required: true, schema: pattern(SEMVER_HINT, SEMVER) },
    description: {
      required: true,
      schema: text("one sentence for people, on one line"),
    },
    license: { required: true, schema: pattern(SPDX_HINT, SPDX) },
    skills: {
      schema: array(skill, {
        hint: "a list of skill entries",
        uniqueBy: "name",
      }),
    },
    rules: {
      schema: strings(
        'a list of rule files such as "rules/testing.md"',
        string({
          hint: 'a rule file such as "rules/testing.md"',
          pattern: RULE_FILE,
          rule: "name-invalid",
          fix: "Name the rule file rules/<name>.md, with a lowercase hyphenated name.",
        }),
      ),
    },
    hooks: {
      schema: array(hookEntrySchema, {
        hint: "a list of hook entries",
        uniqueBy: "id",
      }),
    },
    mcp: {
      schema: array(mcpEntrySchema, {
        hint: "a list of MCP entries",
        uniqueBy: "name",
      }),
    },
    checks: {
      schema: array(checkEntrySchema, {
        hint: "a list of check entries",
        uniqueBy: "id",
      }),
    },
    facts: { schema: factNeedsSchema },
    requires: { schema: dependencies("cannot work without") },
    suggests: { schema: dependencies("suggests") },
    detect: {
      schema: array(
        object({
          hint: 'a hint such as { "anyFile": ["package.json"] }',
          unknown: "error",
          fields: {
            anyFile: {
              required: true,
              schema: strings("a list of paths", text("a path"), 1),
            },
          },
        }),
        { hint: "a list of detect hints" },
      ),
    },
    stack: {
      schema: strings(
        "a list of stack or tool names",
        text("a stack or tool name"),
      ),
    },
    origin: { schema: origin },
    minKeelson: { schema: pattern(SEMVER_HINT, SEMVER) },
  },
});

/** A fact listed in both facts.requires and facts.reads. */
function semantic(value: Record<string, unknown>): Issue[] {
  const facts = (value as unknown as Manifest).facts;
  const requires = new Set<string>(facts?.requires ?? []);
  const issues: Issue[] = [];
  (facts?.reads ?? []).forEach((key, i) => {
    if (!requires.has(key)) return;
    issues.push({
      rule: "manifest-field",
      severity: "error",
      pointer: `/facts/reads/${i}`,
      message: `${key} is in both facts.requires and facts.reads.`,
      fix: "Keep it in requires if the pack cannot work without it, or in reads if it only reads it when present.",
    });
  });
  return issues;
}

export const manifestKind: DocumentKind = {
  label: "pack manifest",
  rule: "manifest-field",
  schema: manifestSchema,
  semantic,
  minKeelson: true,
};
