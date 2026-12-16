// keelson's OpenCode plugin module (docs/spec/adapters.md#the-runners-hook;
// ADR 0059): a generated file in `.opencode/plugins/`, which OpenCode loads
// by itself. For each event it is written for, it registers a tool hook
// that, for the row's tools, passes `{ "tool", "input" }` on standard input
// to `node .agents/keelson/runner.mjs hook <agent> <event>`, run from the
// project root, two folders above the module. It throws an Error with the
// reason when the runner prints `{ "throw": "<reason>" }`, and does nothing
// otherwise; the runner's standard error passes through. A runner that
// cannot start, as without Node, allows.

import { RUNNER_PATH } from "../formats/keelson-files.ts";
import type { HookEventName } from "../formats/hook-lines.ts";

/** One event the module calls the runner for. */
export interface PluginHook {
  /** The agent's hook name, such as `execute.before`. */
  readonly name: string;
  /** The canonical event. */
  readonly event: HookEventName;
  /** The tool names the agent reports for the event. */
  readonly tools: readonly string[];
}

/**
 * The plugin module's text for `agent` and `hooks`: a plain default export
 * of `id` and `setup`, with no dependency but `node:*` modules.
 */
export function pluginModule(
  agent: string,
  hooks: readonly PluginHook[],
): string {
  const table = JSON.stringify(
    hooks.map(({ name, event, tools }) => ({ name, event, tools })),
    null,
    2,
  );
  return `// Written by keelson sync: do not edit. It calls keelson's runner for the
// hooks of the installed packs (docs/spec/adapters.md#hook-translation).

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const HOOKS = ${table};

/** The runner's standard output for \`event\`, or "" when it cannot start. */
function runner(event, payload) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(
        "node",
        [${JSON.stringify(RUNNER_PATH)}, "hook", ${JSON.stringify(agent)}, event],
        { cwd: ROOT, stdio: ["pipe", "pipe", "inherit"] },
      );
    } catch {
      resolve("");
      return;
    }
    let out = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", () => resolve(""));
    child.on("close", () => resolve(out));
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(payload));
  });
}

/** The reason in the runner's \`{ "throw": "<reason>" }\`, if it printed one. */
function reasonOf(out) {
  try {
    const reply = JSON.parse(out);
    return typeof reply?.throw === "string" ? reply.throw : undefined;
  } catch {
    return undefined;
  }
}

export default {
  id: "keelson",
  async setup(ctx) {
    for (const hook of HOOKS) {
      await ctx.tool.hook(hook.name, async (event) => {
        if (!hook.tools.includes(event?.tool)) return;
        const out = await runner(hook.event, {
          tool: event.tool,
          input: event.input,
        });
        const reason = reasonOf(out);
        if (reason !== undefined) throw new Error(reason);
      });
    }
  },
};
`;
}
