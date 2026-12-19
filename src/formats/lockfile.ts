// .agents/keelson/lock.json, the lockfile
// (docs/spec/lockfile-and-updates.md#the-lockfile).

import type { DocumentKind } from "./document.ts";
import {
  checkEntrySchema,
  factNeedsSchema,
  hookEntrySchema,
  mcpEntrySchema,
  type CheckEntry,
  type FactNeeds,
  type HookEntry,
  type McpEntry,
} from "./manifest.ts";
import {
  COMMIT,
  COMMIT_HINT,
  CONTENT_TYPES,
  DATE,
  HASH,
  HASH_HINT,
  KNOWN_SCHEMA,
  NAME,
  NAME_HINT,
  NAMESPACED,
  NAMESPACED_HINT,
  RELATIVE_PATH,
  RELATIVE_PATH_HINT,
  SEMVER,
  SEMVER_HINT,
  WRITTEN_BY,
} from "./primitives.ts";
import {
  array,
  constant,
  object,
  oneOf,
  record,
  string,
  type Schema,
} from "./schema.ts";

export interface LockedPack {
  readonly version: string;
  readonly commit: string;
  readonly hash: string;
  readonly via?: string;
  /**
   * The packs this pack requires, as namespaced names resolved at install,
   * such as `official/git-guard`; absent when it requires none (ADR 0045).
   */
  readonly requires?: readonly string[];
  /**
   * The pack's MCP entries, as its manifest gives them; absent when it has
   * none (ADR 0051). Sync writes the agents' MCP config from them offline.
   */
  readonly mcp?: readonly McpEntry[];
  /**
   * The pack's hooks, as its manifest gives them, with `module` a path inside
   * the pack such as `hooks/x.mjs`; absent when it has none (ADR 0056).
   */
  readonly hooks?: readonly HookEntry[];
  /**
   * The pack's checks, as its manifest gives them, with `script` a path
   * inside the pack such as `checks/x.mjs`; absent when it has none
   * (ADR 0056).
   */
  readonly checks?: readonly CheckEntry[];
  /**
   * The pack's `facts`, its required facts and the facts it reads, as its
   * manifest gives them; absent when it names none (ADR 0070). `keelson
   * facts` and the install-time facts check read them offline.
   */
  readonly facts?: FactNeeds;
  readonly files: Readonly<Record<string, string>>;
  /** Script consent for a pack from a non-official source (ADR 0035). */
  readonly consent?: {
    readonly date: string;
    readonly scripts: Readonly<Record<string, string>>;
  };
}

export interface Lockfile {
  readonly schema: 1;
  readonly writtenBy: string;
  readonly agentTable: string;
  readonly packs: Readonly<Record<string, LockedPack>>;
  readonly bundles?: Readonly<
    Record<string, { readonly version: string; readonly commit: string }>
  >;
  readonly forks?: Readonly<
    Record<
      string,
      {
        readonly from: string;
        readonly version: string;
        readonly commit: string;
        readonly hash: string;
      }
    >
  >;
  readonly adapters?: Readonly<Record<string, string>>;
  readonly notInstalled?: Readonly<Record<string, readonly string[]>>;
}

const hash = string({ hint: HASH_HINT, pattern: HASH });
const commit = string({ hint: COMMIT_HINT, pattern: COMMIT });
const version = string({ hint: SEMVER_HINT, pattern: SEMVER });
const namespaced = string({ hint: NAMESPACED_HINT, pattern: NAMESPACED });
const namespacedKey = { hint: NAMESPACED_HINT, pattern: NAMESPACED };

export const lockfileSchema: Schema = object({
  hint: "a lockfile object",
  unknown: "error",
  description: "keelson lockfile (.agents/keelson/lock.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    writtenBy: {
      required: true,
      schema: string({
        hint: '"keelson <version>", such as "keelson 1.4.0"',
        pattern: WRITTEN_BY,
      }),
    },
    agentTable: {
      required: true,
      schema: string({ hint: "a date such as 2026-12-15", pattern: DATE }),
    },
    packs: {
      required: true,
      schema: record(
        object({
          hint: "a locked pack entry",
          unknown: "error",
          fields: {
            version: { required: true, schema: version },
            commit: { required: true, schema: commit },
            hash: { required: true, schema: hash },
            via: { schema: namespaced },
            requires: {
              schema: array(namespaced, {
                hint: "a list of required packs, each as <source>/<pack>",
                minItems: 1,
                uniqueBy: true,
              }),
            },
            mcp: {
              schema: array(mcpEntrySchema, {
                hint: "a list of MCP entries, as the pack's manifest gives them",
                minItems: 1,
                uniqueBy: "name",
              }),
            },
            hooks: {
              schema: array(hookEntrySchema, {
                hint: "a list of hook entries, as the pack's manifest gives them",
                minItems: 1,
                uniqueBy: "id",
              }),
            },
            checks: {
              schema: array(checkEntrySchema, {
                hint: "a list of check entries, as the pack's manifest gives them",
                minItems: 1,
                uniqueBy: "id",
              }),
            },
            facts: { schema: factNeedsSchema },
            consent: {
              schema: object({
                hint: "a consent object with the date and the agreed scripts",
                unknown: "error",
                fields: {
                  date: {
                    required: true,
                    schema: string({
                      hint: "a date such as 2026-12-15",
                      pattern: DATE,
                    }),
                  },
                  scripts: {
                    required: true,
                    schema: record(hash, {
                      hint: "a map of installed script paths to file hashes",
                      key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH },
                    }),
                  },
                },
              }),
            },
            files: {
              required: true,
              schema: record(hash, {
                hint: "a map of installed paths to file hashes",
                key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH },
              }),
            },
          },
        }),
        { hint: "a map of installed packs", key: namespacedKey },
      ),
    },
    bundles: {
      schema: record(
        object({
          hint: "a locked bundle entry",
          unknown: "error",
          fields: {
            version: { required: true, schema: version },
            commit: { required: true, schema: commit },
          },
        }),
        { hint: "a map of subscribed bundles", key: namespacedKey },
      ),
    },
    forks: {
      schema: record(
        object({
          hint: "a fork entry",
          unknown: "error",
          fields: {
            from: { required: true, schema: namespaced },
            version: { required: true, schema: version },
            commit: { required: true, schema: commit },
            hash: { required: true, schema: hash },
          },
        }),
        { hint: "a map of forks", key: { hint: NAME_HINT, pattern: NAME } },
      ),
    },
    adapters: {
      schema: record(hash, {
        hint: "a map of generated files and entries to hashes",
        key: {
          // A path, or a path and `#<entry>` for a keelson block or config
          // entry inside a project-owned file, as in "AGENTS.md#keelson".
          hint: `${RELATIVE_PATH_HINT}, optionally followed by #<entry>`,
          pattern: RELATIVE_PATH,
        },
      }),
    },
    notInstalled: {
      schema: record(
        array(
          oneOf(CONTENT_TYPES, {
            hint: `a content type (${CONTENT_TYPES.join(", ")})`,
          }),
          { hint: "a list of content types", uniqueBy: true },
        ),
        {
          hint: "a map of agent ids to content types",
          key: { hint: NAME_HINT, pattern: NAME },
        },
      ),
    },
  },
});

export const lockfileKind: DocumentKind = {
  label: "lockfile",
  rule: "lock-field",
  schema: lockfileSchema,
};
