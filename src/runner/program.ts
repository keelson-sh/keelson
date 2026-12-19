// The runner as a program: `node .agents/keelson/runner.mjs <command>`
// (docs/spec/cli.md#the-runner). It runs `verify` and `checks`, which take
// `--json` as `keelson verify` and `keelson checks` do, `sync`, which copies
// the project's own skills (ADR 0066), and `hook <agent> <event>`, which an
// agent's hook config calls.
//
// The Node floor check comes first and must itself run on a Node older than
// the floor, down to Node 12.20, the oldest the bundle starts on (ADR 0062).
// The build lowers the syntax; the code up to the check uses only APIs that
// Node 12.20 has: string and array methods and `process.versions`
// (ADR 0044).
// Below the floor `verify` and `checks` print one line and fail only in CI
// (ADR 0044, ADR 0061); `sync` prints one line and writes nothing (ADR
// 0066); `hook` runs no hook and allows, with one warning (ADR 0031).

import { checksOutput, runChecks } from "./checks.ts";
import { allowHook, runHook } from "./hook.ts";
import { runSync } from "./sync.ts";
import {
  formatVerifyJson,
  formatVerifyReport,
  verifyRepository,
} from "./verify.ts";

/** The runner's Node floor, a major version (ADR 0031). */
export const RUNNER_NODE_MAJOR = 22;

/**
 * True when `nodeVersion`, as `process.versions.node` gives it, is older
 * than the runner's Node floor. Runs on any Node.
 */
function belowFloor(nodeVersion: string): boolean {
  const major = Number(nodeVersion.split(".")[0]);
  return !(major >= RUNNER_NODE_MAJOR);
}

/** Everything the runner touches outside its arguments. Tests inject it. */
export interface RunnerIo {
  out(text: string): void;
  err(text: string): void;
  /** The environment variables, read for `CI`, and the one git runs in. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The running Node's version, as `process.versions.node` gives it. */
  readonly nodeVersion: string;
  /** The repository root: two folders above the runner file. */
  readonly root: string;
  /** The runner's working folder, for `hook`. */
  readonly cwd: string;
  /** Reads standard input to its end, for `hook`. */
  stdin(): Promise<string>;
  /** The current time, for `hook`. */
  now(): Date;
}

const USAGE = `Usage: node .agents/keelson/runner.mjs <command> [--json]

Commands:
  verify                Check pack-owned and generated files against the lockfile.
  checks [--staged]     Run the installed packs' checks.
  sync                  Copy the project's own skills to the agents' skills folders.
  hook <agent> <event>  Answer an agent's hook call; an agent's hook config runs it.

Options:
  --json     Print the report of verify or checks as data.
  --staged   Check only the files staged for commit.
`;

/**
 * Runs the runner with `argv`, the arguments after the runner's path, and
 * returns the exit code. `--json` may stand anywhere in `argv`, as keelson's
 * global options may; the command is the first other argument.
 * - `verify` and `checks` below the Node floor print one line saying they
 *   need the floor, and return 1 when the `CI` variable is set (any
 *   value), else 0 (ADR 0044, ADR 0061);
 * - `verify` prints the same text as `keelson verify`, or with `--json` the
 *   same data as `keelson verify --json`, and returns 1 on any error
 *   finding, else 0;
 * - `checks` runs the installed packs' checks on the whole repository, or
 *   with `--staged` on the staged files, and prints the same text as
 *   `keelson checks`, or with `--json` the same data, with the same exit
 *   code: 1 on any finding or when no check could run, else 0 (ADR 0060);
 * - `sync` copies the project's own skills and records them in the
 *   lockfile and `.gitattributes`, printing what it wrote, and returns 0,
 *   or 1 when it refuses (ADR 0066); below the Node floor it prints one
 *   line, writes nothing and returns 0, in CI too;
 * - `hook <agent> <event>` reads the payload from standard input, prints
 *   the agent's reply, and settles with 0 whatever happens, since an exit
 *   code can block an agent's action; a missing or extra argument allows,
 *   with one warning (docs/spec/adapters.md#hook-translation); below the
 *   Node floor it runs no hook and allows, with one warning saying hooks
 *   need the floor (ADR 0031);
 * - no command, an unknown one, `verify` with any argument but `--json`,
 *   `checks` with any but `--staged` and `--json`, and `sync` with any
 *   argument, `--json` included, return 2.
 */
export function runRunner(
  argv: readonly string[],
  io: RunnerIo,
): number | Promise<number> {
  const json = argv.includes("--json");
  const words = argv.filter((arg) => arg !== "--json");
  const command = words[0];
  if (
    (command === "verify" || command === "checks") &&
    belowFloor(io.nodeVersion)
  ) {
    io.err(
      `keelson runner: ${command} needs Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}.\n`,
    );
    return io.env.CI !== undefined ? 1 : 0;
  }
  if (command === undefined) {
    io.err(USAGE);
    return 2;
  }
  if (command === "hook") return hook(words, io);
  if (command === "checks") return checks(words, json, io);
  if (command === "sync") return sync(argv, io);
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

/**
 * The runner's `sync`: takes no argument; below the Node floor it prints
 * one line and writes nothing, and never fails (ADR 0031).
 */
function sync(argv: readonly string[], io: RunnerIo): number {
  if (argv.length > 1) {
    io.err(`keelson runner: sync takes no arguments.\n\n${USAGE}`);
    return 2;
  }
  if (belowFloor(io.nodeVersion)) {
    io.err(
      `keelson runner: sync needs Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}, so it wrote nothing.\n`,
    );
    return 0;
  }
  const output = runSync(io.root);
  io.out(output.stdout);
  io.err(output.stderr);
  return output.code;
}

/** The runner's `checks`: the same code and output as `keelson checks`. */
async function checks(
  words: readonly string[],
  json: boolean,
  io: RunnerIo,
): Promise<number> {
  const rest = words.slice(1);
  if (rest.some((arg) => arg !== "--staged") || rest.length > 1) {
    io.err(
      `keelson runner: checks takes no arguments other than --staged and --json.\n\n${USAGE}`,
    );
    return 2;
  }
  const output = checksOutput(
    await runChecks({ root: io.root, staged: rest.length === 1, env: io.env }),
    json,
  );
  io.out(output.stdout);
  io.err(output.stderr);
  return output.code;
}

/**
 * The runner's `hook`: answers the agent and settles with 0. Below the
 * Node floor it runs no hook and allows, with one warning.
 */
async function hook(words: readonly string[], io: RunnerIo): Promise<number> {
  let stdin = "";
  try {
    stdin = await io.stdin();
  } catch {
    // An unreadable payload is a payload of another shape.
  }
  const extra = words.length > 3;
  const agent = extra ? undefined : words[1];
  const event = extra ? undefined : words[2];
  const output = belowFloor(io.nodeVersion)
    ? allowHook(
        agent,
        event,
        `keelson: hooks need Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}, so it allowed.`,
      )
    : await runHook(agent, event, {
        root: io.root,
        cwd: io.cwd,
        stdin,
        now: () => io.now(),
      });
  io.out(output.stdout);
  io.err(output.stderr);
  return 0;
}
