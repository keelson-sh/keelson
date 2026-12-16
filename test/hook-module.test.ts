import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import {
  HOOK_TIME_LIMIT_MS,
  hookDecision,
  runHookModule,
} from "../src/runner/hook-module.ts";

const dir = mkdtempSync(join(tmpdir(), "keelson-hook-module-"));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Writes a module with `source` and returns its absolute path. */
function hookModule(name: string, source: string): string {
  const path = join(dir, `${name}.mjs`);
  writeFileSync(path, source);
  return path;
}

const INPUT = { event: "before-shell-command", command: "ls", cwd: dir };

describe("running a hook module", () => {
  it("gives each module 10 seconds (ADR 0058)", () => {
    assert.equal(HOOK_TIME_LIMIT_MS, 10_000);
  });

  it("passes the input and returns the module's value", async () => {
    const path = hookModule(
      "echo",
      "export default function echo(input) { return { decision: 'block', reason: input.command }; }\n",
    );
    assert.deepEqual(await runHookModule(path, INPUT), {
      kind: "returned",
      value: { decision: "block", reason: "ls" },
    });
  });

  it("waits for a module that returns a promise, under any export name", async () => {
    const path = hookModule(
      "later",
      "export async function check() { await new Promise((r) => setTimeout(r, 10)); return { decision: 'allow' }; }\n",
    );
    assert.deepEqual(await runHookModule(path, INPUT), {
      kind: "returned",
      value: { decision: "allow" },
    });
  });

  it("reports a missing module (ADR 0058)", async () => {
    assert.deepEqual(await runHookModule(join(dir, "none.mjs"), INPUT), {
      kind: "missing",
    });
  });

  it("stops a module that runs over its time limit", async () => {
    const path = hookModule(
      "loop",
      "export default function loop() { for (;;) {} }\n",
    );
    const started = Date.now();
    assert.deepEqual(await runHookModule(path, INPUT, 200), {
      kind: "timeout",
    });
    assert.ok(Date.now() - started < 5_000);
  });

  for (const [label, source] of [
    ["throws", "export default function boom() { throw new Error('boom'); }\n"],
    [
      "rejects",
      "export default async function boom() { throw new Error('boom'); }\n",
    ],
    ["cannot load", "export default function (\n"],
    [
      "throws a value that is not an Error",
      "export default function boom() { throw 'boom'; }\n",
    ],
    [
      "ends its thread",
      "export default function quit() { process.exit(3); }\n",
    ],
    [
      "throws outside its call",
      "export default function late() { setTimeout(() => { throw new Error('late'); }, 0); return new Promise(() => {}); }\n",
    ],
  ] as const) {
    it(`reports a module that ${label}`, async () => {
      const run = await runHookModule(
        hookModule(`threw-${label}`, source),
        INPUT,
      );
      assert.equal(run.kind, "threw");
    });
  }

  for (const [label, source] of [
    [
      "two exports",
      "export const a = () => ({}); export const b = () => ({});\n",
    ],
    [
      "an export that is not a function",
      "export default { decision: 'allow' };\n",
    ],
    ["no export", "const x = 1;\n"],
  ] as const) {
    it(`reports a module with ${label}`, async () => {
      const run = await runHookModule(
        hookModule(`exports-${label}`, source),
        INPUT,
      );
      assert.deepEqual(run, { kind: "no-function" });
    });
  }

  it("returns no value for one that cannot be passed back", async () => {
    const path = hookModule(
      "function-value",
      "export default function f() { return { decision: () => 'allow' }; }\n",
    );
    assert.deepEqual(await runHookModule(path, INPUT), {
      kind: "returned",
      value: undefined,
    });
  });

  it("does not let a module print on the runner's output", () => {
    const path = hookModule(
      "noisy",
      "export default function noisy() { console.log('noise'); console.error('noise'); return { decision: 'allow' }; }\n",
    );
    const runner = pathToFileURL(
      join(import.meta.dirname, "..", "src", "runner", "hook-module.ts"),
    ).href;
    const script = `import { runHookModule } from ${JSON.stringify(runner)};
const run = await runHookModule(${JSON.stringify(path)}, {});
process.stdout.write(JSON.stringify(run));`;
    const result = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      { encoding: "utf8" },
    );
    assert.equal(result.stderr, "");
    assert.deepEqual(JSON.parse(result.stdout), {
      kind: "returned",
      value: { decision: "allow" },
    });
  });
});

describe("a hook's decision", () => {
  for (const [event, value] of [
    ["before-shell-command", { decision: "allow" }],
    ["before-shell-command", { decision: "block", reason: "No." }],
    ["after-file-edit", { decision: "allow" }],
    ["after-file-edit", { decision: "feedback", message: "Lint failed." }],
  ] as const) {
    it(`takes ${JSON.stringify(value)} on ${event}`, () => {
      assert.deepEqual(hookDecision(event, value), value);
    });
  }

  for (const [label, event, value] of [
    ["no value", "before-shell-command", undefined],
    ["a string", "before-shell-command", "allow"],
    ["a list", "before-shell-command", [{ decision: "allow" }]],
    ["an unknown decision", "before-shell-command", { decision: "ask" }],
    [
      "allow with another key",
      "before-shell-command",
      { decision: "allow", reason: "x" },
    ],
    ["block without a reason", "before-shell-command", { decision: "block" }],
    [
      "block with a blank reason",
      "before-shell-command",
      { decision: "block", reason: " " },
    ],
    [
      "block on an edit",
      "after-file-edit",
      { decision: "block", reason: "No." },
    ],
    [
      "feedback before a command",
      "before-shell-command",
      { decision: "feedback", message: "Hi." },
    ],
    [
      "feedback with a message that is not text",
      "after-file-edit",
      { decision: "feedback", message: 3 },
    ],
  ] as const) {
    it(`refuses ${label}`, () => {
      assert.equal(hookDecision(event, value), undefined);
    });
  }
});
