// The checks command: `keelson checks [--staged]` (docs/spec/cli.md#checks).
// It runs the runner's checks code on the repository at `io.cwd`, so both
// print the same text and exit with the same codes. It never writes.

import { checksOutput, runChecks } from "../runner/checks.ts";
import type { Command } from "./command.ts";

export const checksCommand: Command = {
  name: "checks",
  args: "",
  summary: "Run the installed packs' checks.",
  options: { staged: "Check only the files staged for commit." },
  async run({ args, options, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson checks: takes no arguments.\n\n${usage}`);
      return 2;
    }
    const output = checksOutput(
      await runChecks({
        root: io.cwd,
        staged: options.staged === true,
        env: io.env,
      }),
      globals.json,
    );
    io.out(output.stdout);
    io.err(output.stderr);
    return output.code;
  },
};
