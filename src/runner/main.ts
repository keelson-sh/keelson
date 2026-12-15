// Entry point of the runner bundle (.agents/keelson/runner.mjs).
//
// Stage 1 placeholder: the runner's commands (verify, checks, sync, hook)
// arrive in later stages. For now the bundle carries only the code it shares
// with the CLI, so the build and its tests (only `node:*` imports, runs on the
// runner's Node floor) are in place before the runner grows.

export {
  hashFile,
  hashFiles,
  normalizeLineEndings,
} from "../hash/content-hash.ts";
