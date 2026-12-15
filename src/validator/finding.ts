import type { Severity } from "../formats/schema.ts";

/** One validator finding (docs/spec/validator.md#findings). */
export interface Finding {
  readonly rule: string;
  readonly severity: Severity;
  /** Path relative to the validated folder, with `/`. */
  readonly file: string;
  /** 1-based line. */
  readonly line: number;
  readonly message: string;
  /** One sentence on how to fix it. */
  readonly fix: string;
}

export type Report = (finding: Finding) => void;
