// Shared handling for keelson's JSON documents: parsing with positions, the
// format number, and turning issues into lines.

import { JsonSyntaxError, parseJson, type ParsedJson } from "./json.ts";
import { KNOWN_SCHEMA, SEMVER } from "./primitives.ts";
import { validate, type Issue, type Schema } from "./schema.ts";
import { compareVersions } from "./semver.ts";

export interface DocumentKind {
  /** Human name, such as "pack manifest". */
  readonly label: string;
  /** Rule id for field issues, such as "manifest-field". */
  readonly rule: string;
  readonly schema: Schema;
  /** Checks across fields that JSON Schema cannot express. */
  readonly semantic?: (value: Record<string, unknown>) => Issue[];
  /**
   * True when the document may name `minKeelson`, the lowest CLI version
   * that can read it. Checking such a document needs the running CLI's
   * version (ADR 0103).
   */
  readonly minKeelson?: boolean;
}

export interface LocatedIssue extends Issue {
  readonly line: number;
}

export interface DocumentResult {
  /** The parsed value, or undefined when the text is not JSON. */
  readonly value: unknown;
  readonly issues: readonly LocatedIssue[];
  /** True when no issue is an error. */
  readonly valid: boolean;
}

function locate(parsed: ParsedJson, issue: Issue): number {
  const lines = issue.atKey === true ? parsed.keyLines : parsed.valueLines;
  return lines.get(issue.pointer) ?? parsed.valueLines.get(issue.pointer) ?? 1;
}

/**
 * The `min-keelson` issue when `value` names a `minKeelson` above
 * `cliVersion`; undefined when it does not, or when the value is not a
 * semantic version, which the schema then reports (ADR 0103).
 */
function minKeelsonIssue(
  kind: DocumentKind,
  value: Record<string, unknown>,
  cliVersion: string,
): Issue | undefined {
  const needed = value.minKeelson;
  if (typeof needed !== "string" || !SEMVER.test(needed)) return undefined;
  if (compareVersions(needed, cliVersion) <= 0) return undefined;
  return {
    rule: "min-keelson",
    severity: "error",
    pointer: "/minKeelson",
    message: `This ${kind.label} needs keelson ${needed} or later; this keelson is ${cliVersion}.`,
    fix: `Update keelson to ${needed} or later.`,
  };
}

/**
 * Checks `value` as a document of `kind`. The format number comes first: a
 * number newer than this CLI knows stops validation with one issue saying
 * to upgrade. For a kind that may name `minKeelson`, a version above
 * `cliVersion` stops it the same way, with one `min-keelson` issue
 * (ADR 0103). Throws when the kind may name `minKeelson` and no
 * `cliVersion` is given.
 */
export function checkValue(
  kind: DocumentKind,
  value: unknown,
  cliVersion?: string,
): Issue[] {
  if (kind.minKeelson === true && cliVersion === undefined) {
    throw new Error(`Checking a ${kind.label} needs the CLI's version.`);
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const schema = record.schema;
    if (
      typeof schema === "number" &&
      Number.isInteger(schema) &&
      schema > KNOWN_SCHEMA
    ) {
      return [
        {
          rule: "schema-version",
          severity: "error",
          pointer: "/schema",
          message: `This ${kind.label} uses format ${schema}; this keelson knows format ${KNOWN_SCHEMA} only.`,
          fix: "Upgrade keelson to a version that knows this format.",
        },
      ];
    }
    if (cliVersion !== undefined && kind.minKeelson === true) {
      const issue = minKeelsonIssue(kind, record, cliVersion);
      if (issue !== undefined) return [issue];
    }
  }
  const issues = validate(kind.schema, value, kind.rule);
  if (
    kind.semantic !== undefined &&
    !issues.some((issue) => issue.severity === "error") &&
    typeof value === "object" &&
    value !== null
  ) {
    issues.push(...kind.semantic(value as Record<string, unknown>));
  }
  return issues;
}

/**
 * Parses and validates one document's text, as {@link checkValue} does;
 * `cliVersion` is the running CLI's version, needed for a kind that may
 * name `minKeelson`.
 */
export function checkText(
  kind: DocumentKind,
  text: string,
  cliVersion?: string,
): DocumentResult {
  let parsed: ParsedJson;
  try {
    parsed = parseJson(text);
  } catch (error) {
    if (!(error instanceof JsonSyntaxError)) throw error;
    return {
      value: undefined,
      valid: false,
      issues: [
        {
          rule: "json-syntax",
          severity: "error",
          pointer: "",
          line: error.line,
          message: `The ${kind.label} is not valid JSON: ${error.message} at line ${error.line}, column ${error.column}.`,
          fix: "Fix the JSON syntax; keelson's files allow no comments or trailing commas.",
        },
      ],
    };
  }
  const issues: LocatedIssue[] = parsed.duplicateKeys.map((pointer) => ({
    rule: "json-duplicate-key",
    severity: "error",
    pointer,
    atKey: true,
    line: parsed.keyLines.get(pointer) ?? 1,
    message: `The key ${JSON.stringify(pointer.split("/").at(-1))} appears more than once in the same object.`,
    fix: "Keep one of the duplicate keys.",
  }));
  for (const issue of checkValue(kind, parsed.value, cliVersion)) {
    issues.push({ ...issue, line: locate(parsed, issue) });
  }
  issues.sort((a, b) => a.line - b.line);
  return {
    value: parsed.value,
    issues,
    valid: !issues.some((issue) => issue.severity === "error"),
  };
}
