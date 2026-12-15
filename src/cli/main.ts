// keelson's command-line entry point. Stage 1 has one command: validate.

import { parseArgs } from "node:util";
import { runValidate, type Output } from "./validate.ts";

const MIN_NODE_MAJOR = 24;

const USAGE = `Usage: keelson <command> [options]

Commands:
  validate <path>   Run the validator on a pack or a whole source.

Options for validate:
  --json            Print the findings as data.
  --strict          Make unacknowledged trigger overlap an error (the catalog's CI).
`;

export function main(
  argv: readonly string[],
  io: Output,
  nodeVersion = process.versions.node,
): number {
  const major = Number(nodeVersion.split(".")[0]);
  if (major < MIN_NODE_MAJOR) {
    io.err(
      `keelson needs Node ${MIN_NODE_MAJOR} or later; this is Node ${nodeVersion}.\n`,
    );
    return 2;
  }
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        json: { type: "boolean", default: false },
        strict: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    io.err(`keelson: ${(error as Error).message}\n\n${USAGE}`);
    return 2;
  }
  const [command, ...rest] = parsed.positionals;
  if (parsed.values.help) {
    io.out(USAGE);
    return 0;
  }
  if (command === undefined) {
    io.err(USAGE);
    return 2;
  }
  if (command !== "validate") {
    io.err(
      `keelson: unknown command "${command}". Stage 1 of keelson has only validate.\n\n${USAGE}`,
    );
    return 2;
  }
  if (rest.length !== 1 || rest[0] === undefined) {
    io.err(
      `keelson validate: give exactly one path, a pack or a source.\n\n${USAGE}`,
    );
    return 2;
  }
  return runValidate(
    rest[0],
    { json: parsed.values.json, strict: parsed.values.strict },
    io,
  );
}
