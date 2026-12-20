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
  /**
   * For `link-unchecked` only: the link's target inside the installed
   * layout, such as `skills/grilling/SKILL.md`, and the dependencies it may
   * belong to, as the manifest names them. Install drops the finding when
   * one of them is in the plan or the lockfile with that file (ADR 0082).
   */
  readonly link?: {
    readonly target: string;
    readonly packs: readonly string[];
  };
}

export type Report = (finding: Finding) => void;
