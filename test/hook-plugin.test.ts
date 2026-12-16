// keelson's OpenCode plugin module (docs/spec/adapters.md#the-runners-hook;
// ADR 0059), loaded from a repository with a stand-in runner and given a
// stand-in for OpenCode's `ctx.tool.hook`.

import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { before, describe, it } from "node:test";
import { pluginModule } from "../src/cli/hook-plugin.ts";
import { RUNNER_PATH } from "../src/formats/keelson-files.ts";
import { root, tempDir, write } from "./repo-helpers.ts";

type Handler = (event: unknown) => Promise<void>;

/**
 * A stand-in runner: records its arguments, working folder and standard
 * input in `seen.json`, and asks to throw for a command with `--force`.
 */
const RUNNER = `import { readFileSync, writeFileSync } from "node:fs";
const input = readFileSync(0, "utf8");
writeFileSync("seen.json", JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), input: JSON.parse(input) }));
if (input.includes("--force")) process.stdout.write(JSON.stringify({ throw: "force push blocked" }));
`;

let repo = "";
const handlers = new Map<string, Handler>();

before(async () => {
  repo = tempDir("keelson-plugin-");
  write(
    repo,
    ".opencode/plugins/keelson.js",
    pluginModule("opencode", [
      {
        name: "execute.before",
        event: "before-shell-command",
        tools: ["shell"],
      },
      { name: "execute.after", event: "after-file-edit", tools: ["edit"] },
    ]),
  );
  write(repo, RUNNER_PATH, RUNNER);
  const url = pathToFileURL(join(repo, ".opencode/plugins/keelson.js"));
  const plugin = (await import(url.href)) as {
    default: {
      id: string;
      setup: (ctx: unknown) => Promise<void>;
    };
  };
  assert.equal(plugin.default.id, "keelson");
  await plugin.default.setup({
    tool: {
      hook: (name: string, handler: Handler) => {
        handlers.set(name, handler);
        return Promise.resolve({ dispose: () => undefined });
      },
    },
  });
});

function call(name: string, event: unknown): Promise<void> {
  const handler = handlers.get(name);
  assert.ok(handler !== undefined, name);
  return handler(event);
}

const seen = (): { argv: string[]; cwd: string; input: unknown } =>
  JSON.parse(readFileSync(join(repo, "seen.json"), "utf8")) as {
    argv: string[];
    cwd: string;
    input: unknown;
  };

describe("keelson's OpenCode plugin", () => {
  it("registers one tool hook per event it is written for", () => {
    assert.deepEqual([...handlers.keys()], ["execute.before", "execute.after"]);
  });

  it("passes the tool and its input to the runner from the project root, and throws the runner's reason", async () => {
    await assert.rejects(
      call("execute.before", {
        tool: "shell",
        input: { command: "git push --force" },
      }),
      { message: "force push blocked" },
    );
    assert.deepEqual(seen().argv, ["hook", "opencode", "before-shell-command"]);
    // The runner's working folder, as the system gives it, is a real path,
    // as on macOS, whose temp folder /var is a link to /private/var.
    assert.equal(realpathSync.native(seen().cwd), realpathSync.native(repo));
    assert.deepEqual(seen().input, {
      tool: "shell",
      input: { command: "git push --force" },
    });
  });

  it("passes on an edit as the protocol's recorded payload, and allows without a reason", async () => {
    await call("execute.after", { tool: "edit", input: {} });
    const fixture = JSON.parse(
      readFileSync(
        join(root, "test/fixtures/hooks/opencode/after-file-edit.json"),
        "utf8",
      ),
    ) as unknown;
    assert.deepEqual(seen().input, fixture);
  });

  it("does not call the runner for another tool", async () => {
    write(repo, "seen.json", "{}");
    await call("execute.before", { tool: "read", input: {} });
    await call("execute.before", undefined);
    assert.deepEqual(
      JSON.parse(readFileSync(join(repo, "seen.json"), "utf8")),
      {},
    );
  });

  it("allows when the runner fails or Node cannot start", async () => {
    write(repo, RUNNER_PATH, "process.exit(3);\n");
    await call("execute.before", { tool: "shell", input: { command: "x" } });
    const path = process.env.PATH;
    process.env.PATH = join(repo, "no-such-folder");
    try {
      await call("execute.before", {
        tool: "shell",
        input: { command: "git push --force" },
      });
    } finally {
      process.env.PATH = path;
    }
    assert.ok(existsSync(join(repo, RUNNER_PATH)));
  });
});
