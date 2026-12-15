// Entry point of the runner bundle (.agents/keelson/runner.mjs).
//
// Run as a program (`node .agents/keelson/runner.mjs verify`), it runs
// `runRunner` for the repository that holds the runner file, two folders
// above it, from any working directory. Imported, as the bundle's tests do,
// it runs nothing and exports the code it shares with the CLI.

import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runRunner } from "./program.ts";

export {
  hashFile,
  hashFiles,
  isBinary,
  normalizeLineEndings,
} from "../hash/content-hash.ts";
export {
  GITATTRIBUTES_KEY,
  GITATTRIBUTES_MARKERS,
  GITATTRIBUTES_PATH,
  gitattributesBlock,
} from "../formats/gitattributes.ts";
export { findBlock, hashBlock } from "../formats/keelson-block.ts";
export { RUNNER_NODE_MAJOR, runRunner, type RunnerIo } from "./program.ts";
export { formatVerifyReport, verifyRepository } from "./verify.ts";

/**
 * True when the module at `moduleUrl` is the program Node was started with:
 * `import.meta.main` where Node has it (24.2 and later), otherwise when the
 * script path Node was given resolves to the module's file.
 */
export function isProgram(
  moduleUrl: string,
  main: boolean | undefined,
  script: string | undefined,
): boolean {
  if (main !== undefined) return main;
  if (script === undefined) return false;
  try {
    return realpathSync(script) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

/** The repository root for the runner file at `moduleUrl`: two folders above it. */
export function runnerRoot(moduleUrl: string): string {
  return resolve(dirname(fileURLToPath(moduleUrl)), "..", "..");
}

if (isProgram(import.meta.url, import.meta.main, process.argv[1])) {
  process.exitCode = runRunner(process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
    env: process.env,
    nodeVersion: process.versions.node,
    root: runnerRoot(import.meta.url),
  });
}
