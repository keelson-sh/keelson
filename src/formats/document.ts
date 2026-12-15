// Shared handling for keelson's JSON documents: parsing with positions, the
// format number, and turning issues into lines.

import { JsonSyntaxError, parseJson, type ParsedJson } from "./json.ts";
import { KNOWN_SCHEMA } from "./primitives.ts";
import { validate, type Issue, type Schema } from "./schema.ts";

export interface DocumentKind {
  /** Human name, such as "pack manifest". */
  readonly label: string;
  /** Rule id for field issues, such as "manifest-field". */
  readonly rule: string;
  readonly schema: Schema;
  /** Checks across fields that JSON Schema cannot express. */
  readonly semantic?: (value: Record<string, unknown>) => Issue[];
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
 * Checks the format number first: a number newer than this CLI knows stops
 * validation with one issue saying to upgrade.
 */
export function checkValue(kind: DocumentKind, value: unknown): Issue[] {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const schema = (value as Record<string, unknown>).schema;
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

/** Parses and validates one document's text. */
export function checkText(kind: DocumentKind, text: string): DocumentResult {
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
  for (const issue of checkValue(kind, parsed.value)) {
    issues.push({ ...issue, line: locate(parsed, issue) });
  }
  issues.sort((a, b) => a.line - b.line);
  return {
    value: parsed.value,
    issues,
    valid: !issues.some((issue) => issue.severity === "error"),
  };
}
