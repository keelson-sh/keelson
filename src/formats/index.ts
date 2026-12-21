// keelson's JSON file formats.

import { bundleKind } from "./bundle.ts";
import { catalogKind } from "./catalog.ts";
import { configKind } from "./config.ts";
import type { DocumentKind } from "./document.ts";
import { factsKind } from "./facts.ts";
import { lockfileKind } from "./lockfile.ts";
import { manifestKind } from "./manifest.ts";
import { sourceKind } from "./source.ts";
import type { JsonSchema } from "./schema.ts";

export interface Format {
  readonly kind: DocumentKind;
  /** File name of the generated JSON Schema in schemas/. */
  readonly schemaFile: string;
  readonly title: string;
}

export const FORMATS = {
  manifest: {
    kind: manifestKind,
    schemaFile: "pack.schema.json",
    title: "keelson pack manifest",
  },
  bundle: {
    kind: bundleKind,
    schemaFile: "bundle.schema.json",
    title: "keelson bundle",
  },
  config: {
    kind: configKind,
    schemaFile: "config.schema.json",
    title: "keelson file",
  },
  lockfile: {
    kind: lockfileKind,
    schemaFile: "lock.schema.json",
    title: "keelson lockfile",
  },
  facts: {
    kind: factsKind,
    schemaFile: "facts.schema.json",
    title: "keelson facts file",
  },
  source: {
    kind: sourceKind,
    schemaFile: "source.schema.json",
    title: "keelson source file",
  },
  catalog: {
    kind: catalogKind,
    schemaFile: "catalog.schema.json",
    title: "keelson catalog index",
  },
} as const satisfies Record<string, Format>;

export type FormatName = keyof typeof FORMATS;

/** The JSON Schema document for a format, as written to schemas/. */
export function toJsonSchema(format: Format): JsonSchema {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: format.title,
    ...format.kind.schema.json(),
  };
}

export function renderJsonSchema(format: Format): string {
  return `${JSON.stringify(toJsonSchema(format), null, 2)}\n`;
}
