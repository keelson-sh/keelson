// Running one hook module (docs/spec/pack-format.md#hooks): in a worker
// thread, so that the runner can stop a module that runs over its time
// limit, with the normalised input, and reading its return value against
// the pack format's return table. Check scripts run the same way, with
// their own limit (ADR 0060). Bundled into the runner, so only `node:*`
// modules and APIs on the runner's Node floor are used (ADR 0031).

import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

/** A hook module's time limit, in milliseconds (ADR 0058). */
export const HOOK_TIME_LIMIT_MS = 10_000;

/** How a hook module's run ended. */
export type ModuleRun =
  /** It returned `value`, or a value that cannot be passed back (`undefined`). */
  | { readonly kind: "returned"; readonly value: unknown }
  /** The module file does not exist. */
  | { readonly kind: "missing" }
  /** It ran over its time limit and was stopped. */
  | { readonly kind: "timeout" }
  /** Loading or calling it threw, or the worker ended without an answer. */
  | { readonly kind: "threw"; readonly message: string }
  /** The module does not export exactly one function. */
  | { readonly kind: "no-function" };

// The worker's code. A string run with `eval`, so the runner stays one
// file. Node runs `eval` code as a CommonJS script, or as an ES module
// under flags such as `--input-type=module`, so it uses only `import()`,
// which both have. It posts exactly one message.
const WORKER = `
import("node:worker_threads").then(({ parentPort, workerData }) => {
  const post = (message) => {
    try {
      parentPort.postMessage(message);
    } catch {
      parentPort.postMessage({ kind: "returned", value: undefined });
    }
  };
  return import(workerData.url)
    .then(async (module) => {
      const names = Object.keys(module);
      const run = names.length === 1 ? module[names[0]] : undefined;
      if (typeof run !== "function") return post({ kind: "no-function" });
      post({ kind: "returned", value: await run(workerData.input) });
    })
    .catch((error) =>
      post({
        kind: "threw",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
});
`;

/**
 * Runs the hook module at `file` (absolute) with `input` in a worker
 * thread and settles with how the run ended; it never rejects. The module
 * must export exactly one function, which may return a promise. A run
 * still going after `limitMs` is stopped. What the module prints is not
 * shown.
 */
export function runHookModule(
  file: string,
  input: Readonly<Record<string, unknown>>,
  limitMs: number = HOOK_TIME_LIMIT_MS,
): Promise<ModuleRun> {
  if (!existsSync(file)) return Promise.resolve({ kind: "missing" });
  return new Promise((resolve) => {
    let settled = false;
    const worker = new Worker(WORKER, {
      eval: true,
      workerData: { url: pathToFileURL(file).href, input },
      stdout: true,
      stderr: true,
    });
    worker.stdout.resume();
    worker.stderr.resume();
    const settle = (run: ModuleRun): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(run);
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      settle({ kind: "timeout" });
    }, limitMs);
    worker.on("message", (message: ModuleRun) => {
      settle(message);
    });
    worker.on("error", (error: Error) => {
      settle({ kind: "threw", message: error.message });
    });
    worker.on("exit", () => {
      settle({ kind: "threw", message: "it ended without returning" });
    });
  });
}

/** A hook's decision, as the pack format's return table allows it. */
export type HookDecision =
  | { readonly decision: "allow" }
  | { readonly decision: "block"; readonly reason: string }
  | { readonly decision: "feedback"; readonly message: string };

/** True when `value` is a plain object with exactly the keys `keys`. */
function hasKeys(value: object, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
}

/** True when `value` is a string with something other than white space. */
function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The decision in a module's return `value` for `event`, or undefined when
 * it is not one the pack format's return table allows: `{ "decision":
 * "allow" }` on either event, `{ "decision": "block", "reason" }` on
 * `before-shell-command` and `{ "decision": "feedback", "message" }` on
 * `after-file-edit`, with a non-blank text and no other key.
 */
export function hookDecision(
  event: "before-shell-command" | "after-file-edit",
  value: unknown,
): HookDecision | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return undefined;
  const fields = value as Record<string, unknown>;
  if (fields.decision === "allow" && hasKeys(value, ["decision"]))
    return { decision: "allow" };
  if (
    event === "before-shell-command" &&
    fields.decision === "block" &&
    hasKeys(value, ["decision", "reason"]) &&
    isText(fields.reason)
  )
    return { decision: "block", reason: fields.reason };
  if (
    event === "after-file-edit" &&
    fields.decision === "feedback" &&
    hasKeys(value, ["decision", "message"]) &&
    isText(fields.message)
  )
    return { decision: "feedback", message: fields.message };
  return undefined;
}
