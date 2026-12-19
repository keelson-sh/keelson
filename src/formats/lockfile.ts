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

/**
 * A fork's lockfile entry (ADR 0071): the pack it came from, as
 * `<source>/<name>`, the version, commit and content hash of that pack when
 * it was forked, and the lists and files its pack entry had then. Verify
 * never checks `files`: they record which installed paths belong to the
 * fork. Sync, the runner and the facts commands read the lists as they
 * read a pack's.
 */
export interface LockedFork {
  readonly from: string;
  readonly version: string;
  readonly commit: string;
  readonly hash: string;
  readonly requires?: readonly string[];
  readonly mcp?: readonly McpEntry[];
  readonly hooks?: readonly HookEntry[];
  readonly checks?: readonly CheckEntry[];
  readonly facts?: FactNeeds;
  readonly files: Readonly<Record<string, string>>;
}

export interface Lockfile {
  readonly schema: 1;
  readonly writtenBy: string;
  readonly agentTable: string;
  readonly packs: Readonly<Record<string, LockedPack>>;
  readonly bundles?: Readonly<
    Record<string, { readonly version: string; readonly commit: string }>
  >;
  /** Each fork by its name without namespace (ADR 0019, ADR 0071). */
  readonly forks?: Readonly<Record<string, LockedFork>>;
  readonly adapters?: Readonly<Record<string, string>>;
  readonly notInstalled?: Readonly<Record<string, readonly string[]>>;
}

const hash = string({ hint: HASH_HINT, pattern: HASH });
const commit = string({ hint: COMMIT_HINT, pattern: COMMIT });
const version = string({ hint: SEMVER_HINT, pattern: SEMVER });
const namespaced = string({ hint: NAMESPACED_HINT, pattern: NAMESPACED });
const namespacedKey = { hint: NAMESPACED_HINT, pattern: NAMESPACED };

/** The version, commit and content hash a pack entry and a fork entry share. */
const idFields = {
  version: { required: true, schema: version },
  commit: { required: true, schema: commit },
  hash: { required: true, schema: hash },
};

/** The lists a pack entry and a fork entry share. */
const listFields = {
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
};

/** An entry's `files`: installed paths to file hashes. */
const filesField = {
  required: true,
  schema: record(hash, {
    hint: "a map of installed paths to file hashes",
    key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH },
  }),
};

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
            ...idFields,
            via: { schema: namespaced },
            ...listFields,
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
            files: filesField,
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
            ...idFields,
            ...listFields,
            files: filesField,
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

/**
 * The owners of installed hooks, checks, MCP entries and facts in `lock`,
 * in the order the runner runs and reports them (ADR 0071): every
 * installed pack, sorted by name, then every fork, sorted by name. A pack's
 * name is namespaced and a fork's is not, so no two share a name.
 */
export function contentOwners(
  lock: Pick<Lockfile, "packs" | "forks">,
): [string, LockedPack | LockedFork][] {
  const sorted = <T>(record: Readonly<Record<string, T>>): [string, T][] =>
    Object.keys(record)
      .sort()
      .map((name) => [name, record[name] as T]);
  return [...sorted(lock.packs), ...sorted(lock.forks ?? {})];
}

/**
 * The name of the fork in `lock` that came from the pack `name`
 * (`<source>/<name>`), or undefined when there is none. A fork stands in
 * for its pack: it satisfies a `requires`, and counts as installed for a
 * bundle that lists the pack (ADR 0022, ADR 0071).
 */
export function forkOf(
  lock: Pick<Lockfile, "forks"> | undefined,
  name: string,
): string | undefined {
  return Object.entries(lock?.forks ?? {}).find(
    ([, fork]) => fork.from === name,
  )?.[0];
}
