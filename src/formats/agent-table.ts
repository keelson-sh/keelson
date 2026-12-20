// The agent table (docs/spec/adapters.md#the-agent-table): what keelson knows
// about each agent, as data. The rows live in agent-table.json next to this
// module, which ships in the build; this module types and validates them.

import tableJson from "./agent-table.json" with { type: "json" };
import { checkValue, type DocumentKind } from "./document.ts";
import { nameSchema } from "./manifest.ts";
import { DATE, RELATIVE_PATH, RELATIVE_PATH_HINT } from "./primitives.ts";
import {
  array,
  boolean,
  integer,
  object,
  oneOf,
  record,
  string,
  type Issue,
  type Schema,
} from "./schema.ts";

/** How far a row is confirmed (docs/spec/adapters.md#row-states). */
export type RowState = "verified" | "checked" | "seeded";

/**
 * The lists a seeded row is copied from (docs/spec/adapters.md#which-agents-are-listed):
 * the skills CLI's supported-agents page, rulesync's supported-tools
 * reference, rulesync's own per-target path constants, and Ruler's README.
 */
export type SeedList = "skills-cli" | "rulesync" | "rulesync-source" | "ruler";

const SEED_LISTS: readonly SeedList[] = [
  "skills-cli",
  "rulesync",
  "rulesync-source",
  "ruler",
];

/**
 * How a hook answers the agent, by the shape of its output:
 * - `hook-specific-permission-decision`: `hookSpecificOutput` with
 *   `hookEventName`, `permissionDecision: "deny"` and
 *   `permissionDecisionReason`;
 * - `hook-specific-additional-context`: `hookSpecificOutput` with
 *   `hookEventName` and `additionalContext`;
 * - `decision-block`: `decision: "block"` with `reason`;
 * - `decision-deny`: `decision: "deny"` with `reason`;
 * - `permission-with-messages`: `permission: "deny"` with `user_message`
 *   and `agent_message`;
 * - `top-level-permission-decision`: `permissionDecision: "deny"` with
 *   `permissionDecisionReason`, at the top level;
 * - `top-level-additional-context`: `additionalContext` at the top level;
 * - `throw-error`: no output; the hook module throws an `Error` whose
 *   message is the reason.
 */
export type HookReply =
  | "hook-specific-permission-decision"
  | "hook-specific-additional-context"
  | "decision-block"
  | "decision-deny"
  | "permission-with-messages"
  | "top-level-permission-decision"
  | "top-level-additional-context"
  | "throw-error";

const HOOK_REPLIES: readonly HookReply[] = [
  "hook-specific-permission-decision",
  "hook-specific-additional-context",
  "decision-block",
  "decision-deny",
  "permission-with-messages",
  "top-level-permission-decision",
  "top-level-additional-context",
  "throw-error",
];

/** One canonical event as an agent names and delivers it. */
export interface HookEvent {
  /** The agent's own event name. */
  readonly name: string;
  /** The matcher written in the agent's hook config, a pattern of tool names. */
  readonly matcher?: string;
  /** The agent's tool names for the event, where its config has no matcher. */
  readonly tools?: readonly string[];
  /**
   * Where the tool's name sits in the payload, as a dotted path, where the
   * runner checks it against `tools`.
   */
  readonly tool?: string;
  /**
   * Where the folder the action runs in sits in the payload, as a dotted
   * path; absent when the payload gives none (ADR 0058).
   */
  readonly cwd?: string;
  /** Where the shell command sits in the payload, as a dotted path. */
  readonly command?: string;
  /** Where the edited file's path sits in the payload, as a dotted path. */
  readonly files?: string;
  /** Where patch text sits in the payload; the edited paths are parsed from it. */
  readonly patch?: string;
  /** How the hook answers; absent when the agent takes no answer. */
  readonly reply?: HookReply;
  /**
   * What the agent does when the hook fails: its command does not start,
   * exits with a code the agent does not read as a block, or the module
   * throws. `blocks` when it blocks on any platform the agent runs on.
   */
  readonly failure?: "allows" | "blocks";
  /**
   * The handler fields that keep a failed hook from blocking, where
   * `failure` is `blocks` and the agent has a setting for it.
   */
  readonly failOpen?: Readonly<Record<string, string>>;
  /** The agent's own time limit for the hook, in seconds, when documented. */
  readonly defaultTimeout?: number;
}

export interface AgentRow {
  readonly id: string;
  /**
   * The agent's display name, such as `Claude Code`: from its documentation
   * on a checked or verified row, from the first list that names it on a
   * seeded row (ADR 0084).
   */
  readonly name?: string;
  readonly state: RowState;
  /** The date and pages the row was read from; required unless seeded. */
  readonly checked?: {
    readonly date: string;
    readonly sources: readonly string[];
  };
  /**
   * Where a seeded row came from: the date its lists were read and the
   * lists, `rulesync-source` when a path came from rulesync's own source
   * (ADR 0080). Required on a seeded row.
   */
  readonly seeded?: {
    readonly date: string;
    readonly lists: readonly SeedList[];
  };
  /**
   * The agent's entry files and pointer. Absent only on a seeded row for
   * which no list gives a root entry file: it gets no pointer (ADR 0080).
   */
  readonly entry?: {
    /** The root entry files the agent reads, as its documentation lists them. */
    readonly reads: readonly string[];
    /**
     * How to point the agent at `AGENTS.md` in the first file of `reads`;
     * absent when the agent reads `AGENTS.md` whatever else exists.
     */
    readonly pointer?: "import" | "sentence";
  };
  readonly skills: {
    /** Every project folder the agent reads skills from. */
    readonly reads: readonly string[];
    /**
     * Which copy loads when two folders in `reads` hold a skill of the same
     * name: `later-wins` (the later folder in `reads`) or `all-listed`.
     * Absent when the documentation does not say.
     */
    readonly duplicates?: "later-wins" | "all-listed";
    /** The key, in a file of the skill folder, that makes a skill `manual`. */
    readonly manualMarker?: {
      readonly file: string;
      readonly key: readonly string[];
      readonly value: boolean;
    };
  };
  /** Native scoped rules, when the agent has them. */
  readonly rules?: {
    readonly path: string;
    readonly extension: string;
    readonly scopeKey: string;
    /** A YAML list of globs, or one string of comma-separated globs. */
    readonly scopeValue: "list" | "comma-separated";
    /** Fixed frontmatter keys every scoped rule also carries. */
    readonly frontmatter?: Readonly<Record<string, boolean>>;
  };
  readonly mcp?: {
    readonly path: string;
    /**
     * Another name the agent reads the same file under, such as
     * `opencode.jsonc` beside `opencode.json`: keelson writes it only when
     * the project has it and not `path` (C47).
     */
    readonly alternative?: string;
    /**
     * Other agents' MCP files the agent also reads, which keelson uses for
     * it when it writes one of them for another agent (C46).
     */
    readonly alsoReads?: readonly string[];
    readonly format: "json" | "toml";
    /** The path of keys the servers sit under, from the file's root. */
    readonly key: readonly string[];
    readonly entry: {
      /** The value of the entry's `type` field; absent when none is written. */
      readonly type?: string;
      /**
       * `separate`: `command` is the program and `args` its arguments;
       * `list`: `command` is one list of the program and its arguments.
       */
      readonly command: "separate" | "list";
      /**
       * How a pack's environment variable names are passed: under `key`,
       * as a `map` from each name to `reference`, with `NAME` standing
       * for the name, or as a list of `names` the agent forwards; or
       * `inherited`, when the agent gives the server its own environment
       * and nothing is written.
       */
      readonly env: {
        readonly key?: string;
        readonly form: "map" | "names" | "inherited";
        readonly reference?: string;
      };
    };
  };
  readonly hooks?: {
    /** The hook config file, or a glob of files, or a folder of modules. */
    readonly path: string;
    readonly format: "json" | "toml" | "module";
    /**
     * The config's layout: `matcher-groups` (event, matcher, handlers),
     * `event-list` (event, commands), `event-list-per-shell` (event, one
     * command per shell) or `plugin-module` (code).
     */
    readonly config:
      | "matcher-groups"
      | "event-list"
      | "event-list-per-shell"
      | "plugin-module";
    /** The handler field that sets a hook's time limit, in seconds. */
    readonly timeoutKey?: string;
    /**
     * The agent's project-root variable as written in a hook line, where its
     * documentation gives one spelling for every shell it runs hooks in.
     * keelson writes the runner path as
     * `"<rootVariable>/.agents/keelson/runner.mjs"` (ADR 0057).
     */
    readonly rootVariable?: string;
    /**
     * Text appended to each hook line, by the config's shell key, so that a
     * line whose runner cannot start exits 0 (ADR 0057).
     */
    readonly failOpenSuffix?: Readonly<Record<string, string>>;
    /**
     * The top-level reply field whose text the agent shows the user as a
     * warning, such as `systemMessage`. Absent where the agent documents
     * none; the runner then writes its warnings to standard error.
     */
    readonly warningKey?: string;
    /**
     * True when the runner answers with JSON on every run, `{}` when it has
     * nothing to say (GitHub Copilot, ADR 0057).
     */
    readonly alwaysJson?: boolean;
    readonly events: {
      readonly "before-shell-command"?: HookEvent;
      readonly "after-file-edit"?: HookEvent;
    };
  };
  /**
   * True on a row without `hooks` whose agent has hooks but reads them only
   * from the user's own config, not from a project file (Kimi Code), so
   * keelson writes none; the agent report says "no project hooks" (ADR
   * 0064).
   */
  readonly userHooks?: boolean;
  /** What the documentation did not settle, by field. */
  readonly toVerify?: readonly {
    readonly field: string;
    readonly what: string;
  }[];
}

export interface AgentTable {
  /** The date the table was last compared with the agents' documentation. */
  readonly date: string;
  readonly agents: readonly AgentRow[];
}

const path = string({ hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH });
const text = string({ hint: "one line of text", oneLine: true });
const date = string({ hint: "a date as YYYY-MM-DD", pattern: DATE });
const keyPath = array(string({ hint: "a key name" }), {
  hint: "a non-empty list of key names",
  minItems: 1,
});
const dottedPath = string({
  hint: 'a dotted path such as "tool_input.command"',
  pattern: /^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/,
});
const pathList = (hint: string): Schema =>
  array(path, { hint, minItems: 1, uniqueBy: true });

const hookEvent: Schema = object({
  hint: "a hook event mapping",
  unknown: "error",
  fields: {
    name: { required: true, schema: text },
    matcher: { schema: text },
    tools: {
      schema: array(text, {
        hint: "a list of tool names",
        minItems: 1,
        uniqueBy: true,
      }),
    },
    tool: { schema: dottedPath },
    cwd: { schema: dottedPath },
    command: { schema: dottedPath },
    files: { schema: dottedPath },
    patch: { schema: dottedPath },
    reply: {
      schema: oneOf(HOOK_REPLIES, {
        hint: `one of ${HOOK_REPLIES.join(", ")}`,
      }),
    },
    failure: {
      schema: oneOf(["allows", "blocks"], { hint: "allows or blocks" }),
    },
    failOpen: {
      schema: record(text, {
        hint: "a map of handler fields to values",
        key: { hint: "a key name", pattern: /^[A-Za-z][\w-]*$/ },
      }),
    },
    defaultTimeout: {
      schema: integer({ hint: "a whole number of seconds", minimum: 1 }),
    },
  },
});

const rowSchema: Schema = object({
  hint: "an agent row",
  unknown: "error",
  fields: {
    id: { required: true, schema: nameSchema("agent") },
    name: { schema: text },
    state: {
      required: true,
      schema: oneOf(["verified", "checked", "seeded"], {
        hint: "verified, checked or seeded",
      }),
    },
    checked: {
      schema: object({
        hint: "the date and pages the row was read from",
        unknown: "error",
        fields: {
          date: { required: true, schema: date },
          sources: {
            required: true,
            schema: array(
              string({ hint: "an https URL", pattern: /^https:\/\/\S+$/ }),
              { hint: "a list of page URLs", minItems: 1, uniqueBy: true },
            ),
          },
        },
      }),
    },
    seeded: {
      schema: object({
        hint: "the date and lists the row was copied from",
        unknown: "error",
        fields: {
          date: { required: true, schema: date },
          lists: {
            required: true,
            schema: array(
              oneOf(SEED_LISTS, { hint: `one of ${SEED_LISTS.join(", ")}` }),
              { hint: "a list of seed lists", minItems: 1, uniqueBy: true },
            ),
          },
        },
      }),
    },
    entry: {
      schema: object({
        hint: "the entry files and pointer",
        unknown: "error",
        fields: {
          reads: { required: true, schema: pathList("a list of entry files") },
          pointer: {
            schema: oneOf(["import", "sentence"], {
              hint: "import or sentence",
            }),
          },
        },
      }),
    },
    skills: {
      required: true,
      schema: object({
        hint: "the skill folders and manual marker",
        unknown: "error",
        fields: {
          reads: {
            required: true,
            schema: pathList("a list of skill folders"),
          },
          duplicates: {
            schema: oneOf(["later-wins", "all-listed"], {
              hint: "later-wins or all-listed",
            }),
          },
          manualMarker: {
            schema: object({
              hint: "a file, key and value",
              unknown: "error",
              fields: {
                file: { required: true, schema: path },
                key: { required: true, schema: keyPath },
                value: {
                  required: true,
                  schema: boolean({ hint: "a boolean" }),
                },
              },
            }),
          },
        },
      }),
    },
    rules: {
      schema: object({
        hint: "the native scoped-rule format",
        unknown: "error",
        fields: {
          path: { required: true, schema: path },
          extension: {
            required: true,
            schema: string({
              hint: 'a file extension such as ".md"',
              pattern: /^(?:\.[a-z0-9]+)+$/,
            }),
          },
          scopeKey: { required: true, schema: text },
          scopeValue: {
            required: true,
            schema: oneOf(["list", "comma-separated"], {
              hint: "list or comma-separated",
            }),
          },
          frontmatter: {
            schema: record(boolean({ hint: "a boolean" }), {
              hint: "a map of frontmatter keys to values",
              key: { hint: "a key name", pattern: /^[A-Za-z][\w-]*$/ },
            }),
          },
        },
      }),
    },
    mcp: {
      schema: object({
        hint: "the MCP config file and entry shape",
        unknown: "error",
        fields: {
          path: { required: true, schema: path },
          alternative: { schema: path },
          alsoReads: { schema: pathList("a list of MCP files") },
          format: {
            required: true,
            schema: oneOf(["json", "toml"], { hint: "json or toml" }),
          },
          key: { required: true, schema: keyPath },
          entry: {
            required: true,
            schema: object({
              hint: "the shape of one server entry",
              unknown: "error",
              fields: {
                type: { schema: text },
                command: {
                  required: true,
                  schema: oneOf(["separate", "list"], {
                    hint: "separate or list",
                  }),
                },
                env: {
                  required: true,
                  schema: object({
                    hint: "how environment variables are passed",
                    unknown: "error",
                    fields: {
                      key: { schema: text },
                      form: {
                        required: true,
                        schema: oneOf(["map", "names", "inherited"], {
                          hint: "map, names or inherited",
                        }),
                      },
                      reference: { schema: text },
                    },
                  }),
                },
              },
            }),
          },
        },
      }),
    },
    hooks: {
      schema: object({
        hint: "the hook config and event mapping",
        unknown: "error",
        fields: {
          path: { required: true, schema: path },
          format: {
            required: true,
            schema: oneOf(["json", "toml", "module"], {
              hint: "json, toml or module",
            }),
          },
          config: {
            required: true,
            schema: oneOf(
              [
                "matcher-groups",
                "event-list",
                "event-list-per-shell",
                "plugin-module",
              ],
              {
                hint: "matcher-groups, event-list, event-list-per-shell or plugin-module",
              },
            ),
          },
          timeoutKey: { schema: text },
          rootVariable: { schema: text },
          failOpenSuffix: {
            schema: record(text, {
              hint: "a map of shell keys to the text appended to each line",
              key: { hint: "a key name", pattern: /^[A-Za-z][\w-]*$/ },
            }),
          },
          warningKey: { schema: text },
          alwaysJson: { schema: boolean({ hint: "a boolean" }) },
          events: {
            required: true,
            schema: object({
              hint: "the canonical events",
              unknown: "error",
              fields: {
                "before-shell-command": { schema: hookEvent },
                "after-file-edit": { schema: hookEvent },
              },
            }),
          },
        },
      }),
    },
    userHooks: { schema: boolean({ hint: "a boolean" }) },
    toVerify: {
      schema: array(
        object({
          hint: "a field and what is not settled",
          unknown: "error",
          fields: {
            field: { required: true, schema: dottedPath },
            what: { required: true, schema: text },
          },
        }),
        { hint: "a list of open items", minItems: 1 },
      ),
    },
  },
});

export const agentTableSchema: Schema = object({
  hint: "an agent table object",
  unknown: "error",
  description: "keelson's agent table.",
  fields: {
    date: { required: true, schema: date },
    agents: {
      required: true,
      schema: array(rowSchema, {
        hint: "a list of agent rows",
        minItems: 1,
        uniqueBy: "id",
      }),
    },
  },
});

/**
 * Checks across fields: a `checked` or `verified` row says where it was read
 * and names its entry files; a `seeded` row says which lists it came from;
 * an environment `map` has a key and a reference with `NAME` in it, a
 * `names` list a key and no reference, and `inherited` neither; and a row
 * has fail-open fields, or a fail-open suffix, only where a failed hook
 * blocks.
 */
function semantic(value: Record<string, unknown>): Issue[] {
  const table = value as unknown as AgentTable;
  const issues: Issue[] = [];
  table.agents.forEach((row, index) => {
    if (row.state !== "seeded" && row.checked === undefined) {
      issues.push({
        rule: "agent-table-checked",
        severity: "error",
        pointer: `/agents/${index}`,
        message: `The ${row.state} row ${row.id} does not say where it was read.`,
        fix: "Add `checked` with the date and the URL of each page read.",
      });
    }
    if (row.state === "seeded" && row.seeded === undefined) {
      issues.push({
        rule: "agent-table-seeded",
        severity: "error",
        pointer: `/agents/${index}`,
        message: `The seeded row ${row.id} does not say which lists it came from.`,
        fix: "Add `seeded` with the date and the lists the row was copied from.",
      });
    }
    if (row.state !== "seeded" && row.entry === undefined) {
      issues.push({
        rule: "agent-table-entry",
        severity: "error",
        pointer: `/agents/${index}`,
        message: `The ${row.state} row ${row.id} does not name its entry files.`,
        fix: "Add `entry` with the root entry files the agent reads.",
      });
    }
    const events = Object.entries(row.hooks?.events ?? {});
    if (
      row.hooks?.failOpenSuffix !== undefined &&
      !events.some(([, event]) => event.failure === "blocks")
    ) {
      issues.push({
        rule: "agent-table-fail-open",
        severity: "error",
        pointer: `/agents/${index}/hooks/failOpenSuffix`,
        message: `The row ${row.id} gives a fail-open suffix, where it does not say that a failed hook blocks on any event.`,
        fix: 'Set `failure` to "blocks" on the events where it does, or remove `failOpenSuffix`.',
      });
    }
    for (const [name, event] of events) {
      if (event.failOpen !== undefined && event.failure !== "blocks") {
        issues.push({
          rule: "agent-table-fail-open",
          severity: "error",
          pointer: `/agents/${index}/hooks/events/${name}/failOpen`,
          message: `The row ${row.id} gives fail-open fields for ${name}, where it does not say that a failed hook blocks.`,
          fix: 'Set `failure` to "blocks", or remove `failOpen`.',
        });
      }
    }
    const env = row.mcp?.entry.env;
    if (env === undefined) return;
    const problem = envProblem(row.id, env);
    if (problem !== undefined) {
      issues.push({
        rule: "agent-table-env",
        severity: "error",
        pointer: `/agents/${index}/mcp/entry/env`,
        ...problem,
      });
    }
  });
  return issues;
}

/** What is wrong with a row's `mcp.entry.env`, if anything. */
function envProblem(
  id: string,
  env: NonNullable<AgentRow["mcp"]>["entry"]["env"],
): { message: string; fix: string } | undefined {
  if (env.form === "inherited") {
    return env.key === undefined && env.reference === undefined
      ? undefined
      : {
          message: `The row ${id} gives servers the agent's own environment, which takes no key or reference.`,
          fix: "Remove `key` and `reference`.",
        };
  }
  if (env.key === undefined) {
    return {
      message: `The row ${id} passes environment variables without the key that holds them.`,
      fix: 'Set `key` to the entry\'s field for environment variables, such as "env".',
    };
  }
  if (env.form === "map" && env.reference?.includes("NAME") !== true) {
    return {
      message: `The row ${id} passes environment variables as a map without a reference that contains NAME.`,
      fix: 'Set `reference` to how a value refers to a variable, such as "${NAME}".',
    };
  }
  if (env.form === "names" && env.reference !== undefined) {
    return {
      message: `The row ${id} passes environment variable names, which take no reference.`,
      fix: "Remove `reference`.",
    };
  }
  return undefined;
}

export const agentTableKind: DocumentKind = {
  label: "agent table",
  rule: "agent-table-field",
  schema: agentTableSchema,
  semantic,
};

/**
 * The agent table, validated. Takes the shipped agent-table.json unless
 * given another value. Throws when the value is not a valid table, which
 * for the shipped file means keelson itself is broken.
 */
export function loadAgentTable(value: unknown = tableJson): AgentTable {
  const errors = checkValue(agentTableKind, value).filter(
    (issue) => issue.severity === "error",
  );
  if (errors.length > 0) {
    const lines = errors.map((issue) => `${issue.pointer}: ${issue.message}`);
    throw new Error(`keelson's agent table is not valid:\n${lines.join("\n")}`);
  }
  return value as AgentTable;
}
