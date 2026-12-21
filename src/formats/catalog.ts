// catalog.json, a source's catalog index beside packs/
// (docs/spec/pack-format.md#the-catalog-index, ADR 0100).
//
// It holds only what a person decides: the categories and roles, each pack's
// place among them, and outside skills shown as links. An unknown field is a
// warning, as in the facts file, so later data does not break an older CLI.

import type { DocumentKind } from "./document.ts";
import {
  KNOWN_SCHEMA,
  NAME,
  NAME_HINT,
  RELATIVE_PATH,
  RELATIVE_PATH_HINT,
  SPDX,
  SPDX_HINT,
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

/** A pack's place in the index. */
export interface CatalogPackEntry {
  readonly category: string;
  readonly roles: readonly string[];
  /** Language tags, only for a pack whose craft is specific to them. */
  readonly languages?: readonly string[];
}

/** An outside skill, shown as a link and not installable with keelson. */
export interface ListedSkill {
  readonly name: string;
  readonly repository: string;
  readonly path: string;
  readonly commit: string;
  readonly license: string;
  readonly category: string;
  readonly roles: readonly string[];
  readonly description: string;
}

export interface CatalogIndex {
  readonly schema: 1;
  /** Category name to a one-line description. */
  readonly categories: Readonly<Record<string, string>>;
  /** Role name to a one-line description. */
  readonly roles: Readonly<Record<string, string>>;
  /** Pack name to its entry. */
  readonly packs: Readonly<Record<string, CatalogPackEntry>>;
  readonly listed?: readonly ListedSkill[];
}

/** The index's file name, beside packs/ under a source's content root. */
export const CATALOG_FILE = "catalog.json";

/** A language tag such as `fa` or `pt-BR`. */
export const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const HTTPS_URL = /^https:\/\/[^\s]+$/;
export const COMMIT_SHA1 = /^[0-9a-f]{40}$/;

const UNKNOWN_FIX =
  "Remove the field or correct its spelling; a newer keelson may know it.";

const name = (hint: string): Schema =>
  string({ hint: `${hint}: ${NAME_HINT}`, pattern: NAME });

const oneLine = (hint: string): Schema => string({ hint, oneLine: true });

const roles: Schema = array(name("a role name"), {
  hint: "a non-empty list of role names",
  minItems: 1,
  uniqueBy: true,
});

const terms = (what: string): Schema =>
  record(oneLine(`a one-line description of the ${what}`), {
    hint: `a map of ${what} names to one-line descriptions`,
    key: { hint: NAME_HINT, pattern: NAME },
  });

/** One entry of `packs`, checked on its own. */
export const catalogPackSchema: Schema = object({
  hint: "an object with category, roles and languages",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  fields: {
    category: { required: true, schema: name("a category name") },
    roles: { required: true, schema: roles },
    languages: {
      schema: array(
        string({ hint: 'a language tag such as "fa"', pattern: LANGUAGE_TAG }),
        {
          hint: "a non-empty list of language tags",
          minItems: 1,
          uniqueBy: true,
        },
      ),
    },
  },
});

/** One entry of `listed`, checked on its own. */
export const listedSkillSchema: Schema = object({
  hint: "an outside skill with name, repository, path, commit, license, category, roles and description",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  fields: {
    name: { required: true, schema: name("the skill's name") },
    repository: {
      required: true,
      schema: string({
        hint: 'an https URL such as "https://github.com/acme/skills"',
        pattern: HTTPS_URL,
      }),
    },
    path: {
      required: true,
      schema: string({ hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH }),
    },
    commit: {
      required: true,
      schema: string({
        hint: "a full git commit id: 40 lowercase hex characters",
        pattern: COMMIT_SHA1,
      }),
    },
    license: {
      required: true,
      schema: string({ hint: SPDX_HINT, pattern: SPDX }),
    },
    category: { required: true, schema: name("a category name") },
    roles: { required: true, schema: roles },
    description: {
      required: true,
      schema: oneLine("one sentence for people, on one line"),
    },
  },
});

export const catalogSchema: Schema = object({
  hint: "a catalog index object",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  description: "keelson catalog index (catalog.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    categories: { required: true, schema: terms("category") },
    roles: { required: true, schema: terms("role") },
    packs: {
      required: true,
      schema: record(catalogPackSchema, {
        hint: "a map of pack names to entries",
        key: { hint: NAME_HINT, pattern: NAME },
      }),
    },
    listed: {
      schema: array(listedSkillSchema, {
        hint: "a list of outside skills",
        uniqueBy: "name",
      }),
    },
  },
});

/**
 * The `catalog-index-term` issues of a well-formed index: each category and
 * role an entry or listed skill names that is not in the index's
 * `categories` or `roles`.
 */
export function catalogTermIssues(index: CatalogIndex): Issue[] {
  const issues: Issue[] = [];
  const check = (
    entry: { readonly category: string; readonly roles: readonly string[] },
    pointer: string,
  ): void => {
    if (!Object.hasOwn(index.categories, entry.category)) {
      issues.push({
        rule: "catalog-index-term",
        severity: "error",
        pointer: `${pointer}/category`,
        message: `The category ${entry.category} is not in the index's categories.`,
        fix: `Use a category from the list, or add ${entry.category} to categories.`,
      });
    }
    entry.roles.forEach((role, i) => {
      if (Object.hasOwn(index.roles, role)) return;
      issues.push({
        rule: "catalog-index-term",
        severity: "error",
        pointer: `${pointer}/roles/${i}`,
        message: `The role ${role} is not in the index's roles.`,
        fix: `Use a role from the list, or add ${role} to roles.`,
      });
    });
  };
  for (const [pack, entry] of Object.entries(index.packs)) {
    check(entry, `/packs/${pack}`);
  }
  (index.listed ?? []).forEach((skill, i) => {
    check(skill, `/listed/${i}`);
  });
  return issues;
}

/**
 * The `catalog-index-pack` issues of a well-formed index against the names
 * of the source's packs: a pack without an entry, reported at `packs`, and
 * an entry for a name that is not a pack of the source.
 */
export function catalogPackIssues(
  index: CatalogIndex,
  packNames: ReadonlySet<string>,
): Issue[] {
  const issues: Issue[] = [];
  for (const pack of [...packNames].sort()) {
    if (Object.hasOwn(index.packs, pack)) continue;
    issues.push({
      rule: "catalog-index-pack",
      severity: "error",
      pointer: "/packs",
      atKey: true,
      message: `The pack ${pack} has no entry in the catalog index.`,
      fix: `Add an entry for ${pack} to packs, with its category and roles.`,
    });
  }
  for (const pack of Object.keys(index.packs)) {
    if (packNames.has(pack)) continue;
    issues.push({
      rule: "catalog-index-pack",
      severity: "error",
      pointer: `/packs/${pack}`,
      atKey: true,
      message: `The catalog index has an entry for ${pack}, which is not a pack in this source.`,
      fix: `Remove the entry for ${pack}, or add the pack to packs/.`,
    });
  }
  return issues;
}

export const catalogKind: DocumentKind = {
  label: "catalog index",
  rule: "catalog-index-field",
  schema: catalogSchema,
  semantic: (value) => catalogTermIssues(value as unknown as CatalogIndex),
};
