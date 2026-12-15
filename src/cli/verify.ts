// The verify command: `keelson verify` (docs/spec/cli.md#verify). It runs
// the runner's verify code on the repository at `io.cwd`, so both print the
// same text and exit with the same codes. It never writes.

import { formatVerifyReport, verifyRepository } from "../runner/verify.ts";
import type { Command } from "./command.ts";

export const verifyCommand: Command = {
  name: "verify",
  args: "",
  summary: "Check pack-owned and generated files against the lockfile.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson verify: takes no arguments.\n\n${usage}`);
      return 2;
    }
    const report = verifyRepository(io.cwd);
    io.out(
      globals.json
        ? `${JSON.stringify(report, null, 2)}\n`
        : formatVerifyReport(report),
    );
    return report.errors > 0 ? 1 : 0;
  },
};
