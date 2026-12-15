// keelson-source.json, optional at a source repository's root
// (docs/spec/pack-format.md#source-layout, ADR 0034).

import type { DocumentKind } from "./document.ts";
import {
  KNOWN_SCHEMA,
  NAME_MAX_LENGTH,
  RELATIVE_PATH,
  RELATIVE_PATH_HINT,
} from "./primitives.ts";
import { constant, object, string, type Schema } from "./schema.ts";

export interface SourceFile {
  readonly schema: 1;
  /** Folder holding packs/ and bundles/, relative to the repository root. */
  readonly root?: string;
  /** Suggested short name for the source. */
  readonly name?: string;
}

export const sourceSchema: Schema = object({
  hint: "a source object",
  unknown: "error",
  description: "keelson source file (keelson-source.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    root: {
      schema: string({ hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH }),
    },
    name: {
      schema: string({
        hint: 'a name in lowercase letters and digits joined by single hyphens, other than "official"',
        pattern: /^(?!official$)[a-z0-9]+(?:-[a-z0-9]+)*$/,
        maxLength: NAME_MAX_LENGTH,
        rule: "name-invalid",
        fix: 'Suggest a lowercase hyphenated name; "official" is reserved for the official catalog.',
      }),
    },
  },
});

export const sourceKind: DocumentKind = {
  label: "source file",
  rule: "source-field",
  schema: sourceSchema,
};
