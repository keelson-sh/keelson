// Written by keelson sync: do not edit. It calls keelson's runner for the
// hooks of the installed packs (docs/spec/adapters.md#hook-translation).

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const HOOKS = [
  {
    "name": "execute.before",
    "event": "before-shell-command",
    "tools": [
      "shell"
    ]
  },
  {
    "name": "execute.after",
    "event": "after-file-edit",
    "tools": [
      "edit",
      "write",
      "patch"
    ]
  }
];

/** The runner's standard output for `event`, or "" when it cannot start. */
function runner(event, payload) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(
        "node",
        [".agents/keelson/runner.mjs", "hook", "opencode", event],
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

/** The reason in the runner's `{ "throw": "<reason>" }`, if it printed one. */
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
