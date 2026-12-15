// .agents/keelson/config.json, the keelson file
// (docs/spec/lockfile-and-updates.md#the-keelson-file).

import type { DocumentKind } from "./document.ts";
import { nameSchema } from "./manifest.ts";
import {
  KNOWN_SCHEMA,
  NAME,
  NAME_HINT,
  NAMESPACED,
  NAMESPACED_HINT,
  OFFICIAL_SOURCE,
  SEMVER,
  SEMVER_HINT,
  normalizeSourceUrl,
} from "./primitives.ts";
import {
  array,
  constant,
  object,
  record,
  string,
  type Issue,
  type Schema,
} from "./schema.ts";

export interface KeelsonConfig {
  readonly schema: 1;
  readonly agents: readonly string[];
  readonly sources: Readonly<Record<string, string>>;
  readonly bundles?: Readonly<
    Record<string, { readonly declined?: readonly string[] }>
  >;
  readonly packs?: readonly string[];
  readonly pinned?: Readonly<Record<string, string>>;
}

const namespaced = string({ hint: NAMESPACED_HINT, pattern: NAMESPACED });
const namespacedKey = { hint: NAMESPACED_HINT, pattern: NAMESPACED };

export const configSchema: Schema = object({
  hint: "a keelson file object",
  unknown: "error",
  description: "keelson file (.agents/keelson/config.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    agents: {
      required: true,
      schema: array(nameSchema("agent id"), {
        hint: "a list of agent ids",
        uniqueBy: true,
      }),
    },
    sources: {
      required: true,
      schema: record(string({ hint: "a git URL or a local folder path" }), {
        hint: "a map of source names to URLs",
        key: { hint: NAME_HINT, pattern: NAME, rule: "name-invalid" },
      }),
    },
    bundles: {
      schema: record(
        object({
          hint: "an object with the declined packs",
          unknown: "error",
          fields: {
            declined: {
              schema: array(namespaced, {
                hint: "a list of declined packs",
                uniqueBy: true,
              }),
            },
          },
        }),
        { hint: "a map of subscribed bundles", key: namespacedKey },
      ),
    },
    packs: {
      schema: array(namespaced, {
        hint: "a list of packs added directly",
        uniqueBy: true,
      }),
    },
    pinned: {
      schema: record(string({ hint: SEMVER_HINT, pattern: SEMVER }), {
        hint: "a map of pinned packs to versions",
        key: namespacedKey,
      }),
    },
  },
});

/** Every namespace must be a declared source, and `official` must be the official URL. */
function semantic(value: Record<string, unknown>): Issue[] {
  const config = value as unknown as KeelsonConfig;
  const issues: Issue[] = [];
  const official = config.sources.official;
  if (
    official !== undefined &&
    normalizeSourceUrl(official) !== OFFICIAL_SOURCE
  ) {
    issues.push({
      rule: "config-official-source",
      severity: "error",
      pointer: "/sources/official",
      message: `The name "official" is reserved for the official catalog, but it points at ${official}.`,
      fix: "Give this source another name; official must be https://github.com/keelson-sh/keelson-catalog.",
    });
  }
  const check = (name: string, pointer: string, atKey: boolean): void => {
    const namespace = name.split("/")[0] ?? "";
    if (Object.hasOwn(config.sources, namespace)) return;
    issues.push({
      rule: "config-unknown-source",
      severity: "error",
      pointer,
      atKey,
      message: `${name} names the source "${namespace}", which is not in sources.`,
      fix: `Add the source "${namespace}" to sources, or correct the name.`,
    });
  };
  const escape = (key: string): string =>
    key.replaceAll("~", "~0").replaceAll("/", "~1");
  for (const [name, entry] of Object.entries(config.bundles ?? {})) {
    check(name, `/bundles/${escape(name)}`, true);
    entry.declined?.forEach((pack, i) => {
      check(pack, `/bundles/${escape(name)}/declined/${i}`, false);
    });
  }
  config.packs?.forEach((pack, i) => {
    check(pack, `/packs/${i}`, false);
  });
  for (const name of Object.keys(config.pinned ?? {})) {
    check(name, `/pinned/${escape(name)}`, true);
  }
  return issues;
}

export const configKind: DocumentKind = {
  label: "keelson file",
  rule: "config-field",
  schema: configSchema,
  semantic,
};
