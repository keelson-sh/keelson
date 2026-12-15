// The validate command: `keelson validate <path> [--json] [--strict]`.

import {
  TargetError,
  validatePath,
  type ValidationResult,
} from "../validator/index.ts";

export interface Output {
  out(text: string): void;
  err(text: string): void;
}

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
    result = validatePath(path, { strict: flags.strict });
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
