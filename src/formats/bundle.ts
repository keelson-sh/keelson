// bundle.json (docs/spec/pack-format.md#bundles).

import type { DocumentKind } from "./document.ts";
import { nameSchema } from "./manifest.ts";
import {
  KNOWN_SCHEMA,
  NAME,
  NAME_MAX_LENGTH,
  SEMVER,
  SEMVER_HINT,
} from "./primitives.ts";
import { array, constant, object, string, type Schema } from "./schema.ts";

export interface Bundle {
  readonly schema: 1;
  readonly name: string;
  readonly version: string;
  readonly description: string;
  /** Packs from the bundle's own source, by bare name. */
  readonly packs: readonly string[];
  /**
   * The technologies the bundle is for, such as `["python", "django"]`;
   * absent for a bundle any project can use. `init` offers only bundles
   * without it, since the stack is decided later (ADR 0098).
   */
  readonly stack?: readonly string[];
  /** The lowest CLI version that can read the bundle (ADR 0103). */
  readonly minKeelson?: string;
}

export const bundleSchema: Schema = object({
  hint: "a bundle object",
  unknown: "error",
  description: "keelson bundle (bundle.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`,
      }),
    },
    name: { required: true, schema: nameSchema("bundle") },
    version: {
      required: true,
      schema: string({ hint: SEMVER_HINT, pattern: SEMVER }),
    },
    description: {
      required: true,
      schema: string({
        hint: "one sentence for people, on one line",
        oneLine: true,
      }),
    },
    packs: {
      required: true,
      schema: array(
        string({
          hint: "the bare name of a pack in this bundle's own source",
          pattern: NAME,
          maxLength: NAME_MAX_LENGTH,
          rule: "bundle-pack-name",
          fix: "List a pack from this bundle's own source by its bare name; a bundle cannot name another source's packs.",
        }),
        {
          hint: "a list of pack names from this source",
          minItems: 1,
          uniqueBy: true,
        },
      ),
    },
    stack: {
      required: false,
      schema: array(
        string({
          hint: "a technology the bundle is for, in lowercase, such as django",
          pattern: NAME,
          maxLength: NAME_MAX_LENGTH,
        }),
        {
          hint: 'the technologies the bundle is for, such as ["python", "django"]',
          minItems: 1,
          uniqueBy: true,
        },
      ),
    },
    minKeelson: {
      schema: string({ hint: SEMVER_HINT, pattern: SEMVER }),
    },
  },
});

export const bundleKind: DocumentKind = {
  label: "bundle",
  rule: "bundle-field",
  schema: bundleSchema,
  minKeelson: true,
};
