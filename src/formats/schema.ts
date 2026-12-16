// A small schema language for keelson's JSON files.
//
// Each schema both validates a value, producing issues with a rule id, a
// message and a one-line fix, and describes itself as JSON Schema. The JSON
// Schema files in schemas/ are generated from these definitions, so the two
// cannot drift; a test runs both over every fixture to prove it.

import { pointerChild } from "./json.ts";

export type Severity = "error" | "warning";

export interface Issue {
  /** Stable rule id. */
  readonly rule: string;
  readonly severity: Severity;
  /** JSON pointer of the value the issue is about. */
  readonly pointer: string;
  /** True when the issue is about an object key rather than its value. */
  readonly atKey?: boolean;
  readonly message: string;
  readonly fix: string;
}

export type JsonSchema = Record<string, unknown>;

export interface Context {
  readonly issues: Issue[];
  /** Rule id used when a schema does not name its own. */
  readonly rule: string;
}

export interface Schema {
  /** Validates value and records issues. Returns false on any error. */
  check(value: unknown, pointer: string, ctx: Context): boolean;
  json(): JsonSchema;
}

/** Renders a JSON pointer as a readable path, such as `skills[0].name`. */
export function displayPath(pointer: string): string {
  if (pointer === "") return "the file";
  let out = "";
  for (const raw of pointer.slice(1).split("/")) {
    const part = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (/^\d+$/.test(part)) out += `[${part}]`;
    else if (/^[A-Za-z_$][\w$]*$/.test(part))
      out += out === "" ? part : `.${part}`;
    else out += `[${JSON.stringify(part)}]`;
  }
  return out;
}

function typeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "an array";
  if (typeof value === "object") return "an object";
  if (typeof value === "string") return "a string";
  if (typeof value === "number") return "a number";
  if (typeof value === "boolean") return "a boolean";
  return typeof value;
}

/** A JSON value as it appears in a message. */
function show(value: unknown): string {
  return value === undefined ? "undefined" : JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface Hinted {
  /** What a valid value looks like, as a noun phrase ("a semantic version"). */
  readonly hint: string;
  /** Rule id for issues about this value. */
  readonly rule?: string;
  /** One-line fix, overriding the generated one. */
  readonly fix?: string;
  /** JSON Schema description. */
  readonly description?: string;
}

function report(
  ctx: Context,
  pointer: string,
  opts: Hinted,
  message: string,
  severity: Severity = "error",
): false {
  ctx.issues.push({
    rule: opts.rule ?? ctx.rule,
    severity,
    pointer,
    message,
    fix: opts.fix ?? `Change ${displayPath(pointer)} to ${opts.hint}.`,
  });
  return false;
}

function withDescription(schema: JsonSchema, opts: Hinted): JsonSchema {
  return opts.description === undefined
    ? schema
    : { description: opts.description, ...schema };
}

export interface StringOptions extends Hinted {
  /** A full-match pattern. Must be JSON Schema (ECMA-262) compatible. */
  readonly pattern?: RegExp;
  readonly maxLength?: number;
  /** Disallow line breaks. */
  readonly oneLine?: boolean;
}

export function string(opts: StringOptions): Schema {
  return {
    check(value, pointer, ctx) {
      if (typeof value !== "string" || value.trim() === "") {
        return report(
          ctx,
          pointer,
          opts,
          typeof value === "string"
            ? `${displayPath(pointer)} is empty; it must be ${opts.hint}.`
            : `${displayPath(pointer)} is ${typeName(value)}; it must be ${opts.hint}.`,
        );
      }
      const bad =
        (opts.pattern !== undefined && !opts.pattern.test(value)) ||
        (opts.maxLength !== undefined && value.length > opts.maxLength) ||
        (opts.oneLine === true && /[\r\n]/.test(value));
      if (bad) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${JSON.stringify(value)}; it must be ${opts.hint}.`,
        );
      }
      return true;
    },
    json() {
      const schema: JsonSchema = { type: "string", pattern: "\\S" };
      if (opts.pattern !== undefined) schema.pattern = opts.pattern.source;
      if (opts.maxLength !== undefined) schema.maxLength = opts.maxLength;
      if (opts.oneLine === true && opts.pattern === undefined) {
        schema.pattern = "^[^\\r\\n]*\\S[^\\r\\n]*$";
      }
      return withDescription(schema, opts);
    },
  };
}

export function constant(
  value: string | number | boolean,
  opts: Hinted,
): Schema {
  return {
    check(actual, pointer, ctx) {
      if (actual !== value) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${show(actual)}; it must be ${opts.hint}.`,
        );
      }
      return true;
    },
    json() {
      return withDescription({ const: value }, opts);
    },
  };
}

export function boolean(opts: Hinted): Schema {
  return {
    check(value, pointer, ctx) {
      if (typeof value !== "boolean") {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value)}; it must be ${opts.hint}.`,
        );
      }
      return true;
    },
    json() {
      return withDescription({ type: "boolean" }, opts);
    },
  };
}

export interface IntegerOptions extends Hinted {
  /** The smallest value allowed. */
  readonly minimum: number;
}

/** A whole number no smaller than `minimum`. */
export function integer(opts: IntegerOptions): Schema {
  return {
    check(value, pointer, ctx) {
      if (!Number.isInteger(value) || (value as number) < opts.minimum) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${show(value)}; it must be ${opts.hint}.`,
        );
      }
      return true;
    },
    json() {
      return withDescription({ type: "integer", minimum: opts.minimum }, opts);
    },
  };
}

export function oneOf(values: readonly string[], opts: Hinted): Schema {
  return {
    check(value, pointer, ctx) {
      if (typeof value !== "string" || !values.includes(value)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${show(value)}; it must be ${opts.hint}.`,
        );
      }
      return true;
    },
    json() {
      return withDescription({ enum: [...values] }, opts);
    },
  };
}

export interface ArrayOptions extends Hinted {
  readonly minItems?: number;
  /** Items must be distinct; for objects, by the value of this key. */
  readonly uniqueBy?: true | string;
}

export function array(item: Schema, opts: ArrayOptions): Schema {
  return {
    check(value, pointer, ctx) {
      if (!Array.isArray(value)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value)}; it must be ${opts.hint}.`,
        );
      }
      let ok = true;
      if (opts.minItems !== undefined && value.length < opts.minItems) {
        ok = report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is empty; it must be ${opts.hint}.`,
        );
      }
      const seen = new Set<unknown>();
      value.forEach((element: unknown, index) => {
        const child = pointerChild(pointer, index);
        if (!item.check(element, child, ctx)) ok = false;
        if (opts.uniqueBy === undefined) return;
        const key =
          opts.uniqueBy === true
            ? element
            : isRecord(element)
              ? element[opts.uniqueBy]
              : undefined;
        if (key === undefined) return;
        if (seen.has(key)) {
          ok = report(
            ctx,
            child,
            {
              ...opts,
              fix: `Remove the second ${JSON.stringify(key)} from ${displayPath(pointer)}.`,
            },
            `${displayPath(pointer)} lists ${JSON.stringify(key)} more than once.`,
          );
        }
        seen.add(key);
      });
      return ok;
    },
    json() {
      const schema: JsonSchema = { type: "array", items: item.json() };
      if (opts.minItems !== undefined) schema.minItems = opts.minItems;
      if (opts.uniqueBy === true) schema.uniqueItems = true;
      return withDescription(schema, opts);
    },
  };
}

export interface Field {
  readonly schema: Schema;
  readonly required?: boolean;
}

export interface ObjectOptions extends Hinted {
  readonly fields: Readonly<Record<string, Field>>;
  /** What to do with a key that is not a known field. */
  readonly unknown: "error" | "warning";
  /** Fix text for an unknown key. */
  readonly unknownFix?: string;
  /** Keys that are always an error here, with the fix for each. */
  readonly forbidden?: Readonly<Record<string, string>>;
}

export function object(opts: ObjectOptions): Schema {
  return {
    check(value, pointer, ctx) {
      if (!isRecord(value)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value)}; it must be ${opts.hint}.`,
        );
      }
      let ok = true;
      for (const [key, field] of Object.entries(opts.fields)) {
        const child = pointerChild(pointer, key);
        if (!Object.hasOwn(value, key)) {
          if (field.required === true) {
            ok = report(
              ctx,
              pointer,
              { ...opts, fix: `Add the \`${key}\` field.` },
              `${displayPath(child)} is missing; it is required.`,
            );
          }
          continue;
        }
        if (!field.schema.check(value[key], child, ctx)) ok = false;
      }
      for (const key of Object.keys(value)) {
        if (Object.hasOwn(opts.fields, key)) continue;
        const child = pointerChild(pointer, key);
        const forbiddenFix = opts.forbidden?.[key];
        if (forbiddenFix !== undefined) {
          ctx.issues.push({
            rule: opts.rule ?? ctx.rule,
            severity: "error",
            pointer: child,
            atKey: true,
            message: `${displayPath(child)} is not allowed here.`,
            fix: forbiddenFix,
          });
          ok = false;
          continue;
        }
        const known = Object.keys(opts.fields).join(", ");
        ctx.issues.push({
          rule: opts.rule ?? ctx.rule,
          severity: opts.unknown,
          pointer: child,
          atKey: true,
          message: `${displayPath(child)} is not a known field (known: ${known}).`,
          fix: opts.unknownFix ?? `Remove \`${key}\` or correct its spelling.`,
        });
        if (opts.unknown === "error") ok = false;
      }
      return ok;
    },
    json() {
      const properties: Record<string, JsonSchema | false> = {};
      const required: string[] = [];
      for (const [key, field] of Object.entries(opts.fields)) {
        properties[key] = field.schema.json();
        if (field.required === true) required.push(key);
      }
      const schema: JsonSchema = {
        type: "object",
        properties,
        additionalProperties: opts.unknown === "warning",
      };
      if (required.length > 0) schema.required = required;
      for (const key of Object.keys(opts.forbidden ?? {})) {
        properties[key] = false;
      }
      return withDescription(schema, opts);
    },
  };
}

export interface RecordOptions extends Hinted {
  readonly key: StringOptions;
}

/** An object used as a map: every key matches a pattern, every value a schema. */
export function record(valueSchema: Schema, opts: RecordOptions): Schema {
  return {
    check(value, pointer, ctx) {
      if (!isRecord(value)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value)}; it must be ${opts.hint}.`,
        );
      }
      let ok = true;
      for (const [key, element] of Object.entries(value)) {
        const child = pointerChild(pointer, key);
        if (opts.key.pattern !== undefined && !opts.key.pattern.test(key)) {
          ctx.issues.push({
            rule: opts.key.rule ?? opts.rule ?? ctx.rule,
            severity: "error",
            pointer: child,
            atKey: true,
            message: `The key ${JSON.stringify(key)} in ${displayPath(pointer)} is not valid; keys must be ${opts.key.hint}.`,
            fix: opts.key.fix ?? `Rename the key to ${opts.key.hint}.`,
          });
          ok = false;
        }
        if (!valueSchema.check(element, child, ctx)) ok = false;
      }
      return ok;
    },
    json() {
      const schema: JsonSchema = {
        type: "object",
        additionalProperties: valueSchema.json(),
      };
      if (opts.key.pattern !== undefined) {
        schema.propertyNames = { pattern: opts.key.pattern.source };
      }
      return withDescription(schema, opts);
    },
  };
}

/** Runs a schema over a value and returns the issues. */
export function validate(
  schema: Schema,
  value: unknown,
  rule: string,
): Issue[] {
  const ctx: Context = { issues: [], rule };
  schema.check(value, "", ctx);
  return ctx.issues;
}
