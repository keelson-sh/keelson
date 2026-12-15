// The runner as a program: `node .agents/keelson/runner.mjs <command>`
// (docs/spec/cli.md#the-runner). This version runs `verify` only, which
// takes `--json` as `keelson verify` does.
//
// The Node floor check comes first and must itself run on a Node older than
// the floor, so the code up to it uses only syntax and APIs that Node has had
// for years: string and array methods and `process.versions` (ADR 0044).

import {
  formatVerifyJson,
  formatVerifyReport,
  verifyRepository,
} from "./verify.ts";

/** The runner's Node floor, a major version (ADR 0031). */
export const RUNNER_NODE_MAJOR = 22;

/** Everything the runner touches outside its arguments. Tests inject it. */
export interface RunnerIo {
  out(text: string): void;
  err(text: string): void;
  /** The environment variables, read for `CI`. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The running Node's version, as `process.versions.node` gives it. */
  readonly nodeVersion: string;
  /** The repository root: two folders above the runner file. */
  readonly root: string;
}

const USAGE = `Usage: node .agents/keelson/runner.mjs <command> [--json]

Commands:
  verify   Check pack-owned and generated files against the lockfile.

Options:
  --json   Print verify's report as data.
`;

/** Subcommands of the runner's design that this version does not have. */
const LATER = ["checks", "sync", "hook"];

/**
 * Runs the runner with `argv`, the arguments after the runner's path, and
 * returns the exit code. `--json` may stand anywhere in `argv`, as keelson's
 * global options may; the command is the first other argument.
 * - `verify` below the Node floor prints one line saying it needs the
 *   floor, and returns 1 when the `CI` variable is set (any value), else 0
 *   (ADR 0044);
 * - `verify` prints the same text as `keelson verify`, or with `--json` the
 *   same data as `keelson verify --json`, and returns 1 on any error
 *   finding, else 0;
 * - no command, an unknown one, `verify` with any argument but `--json`,
 *   and `checks`, `sync` or `hook`, which this version does not have,
 *   return 2.
 */
export function runRunner(argv: readonly string[], io: RunnerIo): number {
  const json = argv.includes("--json");
  const words = argv.filter((arg) => arg !== "--json");
  const command = words[0];
  if (command === "verify") {
    const major = Number(io.nodeVersion.split(".")[0]);
    if (!(major >= RUNNER_NODE_MAJOR)) {
      io.err(
        `keelson runner: verify needs Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}.\n`,
      );
      return io.env.CI !== undefined ? 1 : 0;
    }
  }
  if (command === undefined) {
    io.err(USAGE);
    return 2;
  }
  if (LATER.includes(command)) {
    io.err(
      `keelson runner: ${command} is not in this version of the runner.\n`,
    );
    return 2;
  }
  if (command !== "verify") {
    io.err(`keelson runner: unknown command "${command}".\n\n${USAGE}`);
    return 2;
  }
  if (words.length > 1) {
    io.err(
      `keelson runner: verify takes no arguments other than --json.\n\n${USAGE}`,
    );
    return 2;
  }
  const report = verifyRepository(io.root);
  io.out(json ? formatVerifyJson(report) : formatVerifyReport(report));
  return report.errors > 0 ? 1 : 0;
}
