// The validate command: `keelson validate <path> [--json] [--strict]`.

import {
  TargetError,
  validatePath,
  type ValidationResult,
} from "../validator/index.ts";
import type { Command, Output } from "./command.ts";
import { CLI_VERSION } from "./version.ts";

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function formatText(result: ValidationResult): string {
  const lines: string[] = [];
  for (const finding of result.findings) {
    lines.push(
      `${finding.file}:${finding.line}  ${finding.severity}  ${finding.rule}`,
    );
    lines.push(`  ${finding.message}`);
    lines.push(`  Fix: ${finding.fix}`);
  }
  if (result.findings.length > 0) lines.push("");
  for (const pack of result.packs) {
    lines.push(
      `${pack.name}: about ${pack.passiveTokens} tokens in every session (estimate: auto skill names and descriptions, always rules)`,
    );
  }
  const summary = [
    plural(result.errors, "error"),
    plural(result.warnings, "warning"),
  ];
  if (result.exemptions > 0)
    summary.push(`${plural(result.exemptions, "exemption")} applied`);
  lines.push(
    `${plural(result.packs.length, "pack")} checked: ${summary.join(", ")}.`,
  );
  return `${lines.join("\n")}\n`;
}

/** Runs validate and returns the exit code: 0 clean, 1 on any error, 2 on bad usage. */
export function runValidate(
  path: string,
  flags: { json: boolean; strict: boolean },
  io: Output,
): number {
  let result: ValidationResult;
  try {
    result = validatePath(path, CLI_VERSION, { strict: flags.strict });
  } catch (error) {
    if (error instanceof TargetError) {
      io.err(`keelson validate: ${error.message}\n`);
      return 2;
    }
    throw error;
  }
  if (flags.json) {
    io.out(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    io.out(formatText(result));
  }
  return result.errors > 0 ? 1 : 0;
}

/** The `validate` entry of the command table. */
export const validateCommand: Command = {
  name: "validate",
  args: "<path>",
  summary: "Run the validator on a pack or a whole source.",
  options: {
    strict: "Make unacknowledged trigger overlap an error (the catalog's CI).",
  },
  run({ args, options, globals, usage }, io) {
    const [path] = args;
    if (args.length !== 1 || path === undefined) {
      io.err(
        `keelson validate: give exactly one path, a pack or a source.\n\n${usage}`,
      );
      return 2;
    }
    return runValidate(
      path,
      { json: globals.json, strict: options.strict === true },
      io,
    );
  },
};
