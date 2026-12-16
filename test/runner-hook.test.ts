import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, parse } from "node:path";
import { after, describe, it } from "node:test";
import { loadAgentTable } from "../src/formats/agent-table.ts";
import { HOOK_EVENTS } from "../src/formats/hook-lines.ts";
import { installedHookModule } from "../src/formats/install-paths.ts";
import type { HookEntry } from "../src/formats/manifest.ts";
import { runHook, type HookIo } from "../src/runner/hook.ts";
import { HOOK_WARNINGS_FILE } from "../src/runner/hook-warnings.ts";
import { hookReply } from "../src/runner/hook-reply.ts";
import { runRunner, type RunnerIo } from "../src/runner/program.ts";

// The runner's `hook <agent> <event>` against repositories built in a temp
// folder: an agent's recorded payload in, the agent's reply out.

const FIXTURES = join(import.meta.dirname, "fixtures", "hooks");
const decisions = JSON.parse(
  readFileSync(join(FIXTURES, "decisions.json"), "utf8"),
) as { block: { reason: string }; feedback: { message: string } };
const NOW = new Date("2026-12-16T10:00:00.000Z");

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-hook-"));
  temps.push(dir);
  return dir;
}

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** One installed hook: its manifest entry and its module's source. */
interface Installed extends HookEntry {
  readonly source?: string;
}

/**
 * A repository with a `.git` folder and a lockfile whose packs have the
 * given hooks, each module written where install puts it (a hook without
 * `source` is listed but not installed). Returns its root.
 */
function repository(packs: Record<string, readonly Installed[]>): string {
  const root = tempDir();
  mkdirSync(join(root, ".git"));
  const locked: Record<string, unknown> = {};
  for (const [pack, hooks] of Object.entries(packs)) {
    for (const hook of hooks) {
      if (hook.source !== undefined)
        write(root, installedHookModule(pack, hook.module), hook.source);
    }
    locked[pack] = {
      version: "1.0.0",
      commit: "a".repeat(40),
      hash: "b".repeat(64),
      hooks: hooks.map((hook) => ({
        id: hook.id,
        event: hook.event,
        module: hook.module,
        ...(hook.match === undefined ? {} : { match: hook.match }),
      })),
      files: {},
    };
  }
  write(
    root,
    ".agents/keelson/lock.json",
    `${JSON.stringify({ schema: 1, writtenBy: "keelson 0.0.0", agentTable: "2026-12-16", packs: locked }, null, 2)}\n`,
  );
  return root;
}

const returns = (value: unknown): string =>
  `export default function hook() { return ${JSON.stringify(value)}; }\n`;

/** A hook that returns its input as its block reason or feedback message. */
const ECHO = `export default function echo(input) {
  const text = JSON.stringify(input);
  return input.event === "before-shell-command"
    ? { decision: "block", reason: text }
    : { decision: "feedback", message: text };
}
`;

const GUARD: Installed = {
  id: "guard",
  event: "before-shell-command",
  module: "hooks/guard.mjs",
  source: returns({ decision: "block", reason: decisions.block.reason }),
};
const LINT: Installed = {
  id: "lint",
  event: "after-file-edit",
  module: "hooks/lint.mjs",
  source: returns({
    decision: "feedback",
    message: decisions.feedback.message,
  }),
};

async function hook(
  root: string,
  agent: string | undefined,
  event: string | undefined,
  stdin: string,
  io: Partial<HookIo> = {},
): Promise<{ stdout: string; stderr: string }> {
  return runHook(agent, event, {
    root,
    cwd: root,
    stdin,
    now: () => NOW,
    ...io,
  });
}

function fixture(agent: string, name: string): string {
  return readFileSync(join(FIXTURES, agent, name), "utf8");
}

const rows = loadAgentTable().agents.filter((row) => row.hooks !== undefined);

describe("the runner's hook, per agent and event", () => {
  const root = repository({ "acme/example-guard": [GUARD, LINT] });
  for (const row of rows) {
    for (const [event, reply] of [
      ["before-shell-command", "before-shell-command.reply-block.json"],
      ["after-file-edit", "after-file-edit.reply-feedback.json"],
    ] as const) {
      const mapping = row.hooks?.events[event];
      const mapped =
        mapping?.command !== undefined ||
        (event === "after-file-edit" &&
          (mapping?.files !== undefined || mapping?.patch !== undefined));
      const json = row.hooks?.alwaysJson === true ? "{}\n" : "";
      it(`answers ${row.id}'s ${event} payload`, async () => {
        const output = await hook(
          root,
          row.id,
          event,
          fixture(row.id, `${event}.json`),
        );
        if (!mapped) {
          // No place for the command or file: allow, with one warning.
          assert.equal(output.stdout, json);
          assert.equal(output.stderr.split("\n").length, 2);
          return;
        }
        if (existsSync(join(FIXTURES, row.id, reply))) {
          assert.deepEqual(
            JSON.parse(output.stdout),
            JSON.parse(fixture(row.id, reply)),
          );
          assert.equal(output.stderr, "");
          return;
        }
        // The agent takes no reply on this event.
        assert.equal(output.stdout, json);
        assert.equal(output.stderr, `${decisions.feedback.message}\n`);
      });
    }
  }
});

describe("the runner's hook input", () => {
  it("gives a command and the payload's folder", async () => {
    const root = repository({
      "acme/echo": [{ ...GUARD, source: ECHO }],
    });
    const output = await hook(
      root,
      "codex",
      "before-shell-command",
      fixture("codex", "before-shell-command.json"),
    );
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { permissionDecisionReason: string };
    };
    assert.deepEqual(
      JSON.parse(reply.hookSpecificOutput.permissionDecisionReason),
      {
        event: "before-shell-command",
        command: "git push --force origin main",
        cwd: "/home/user/my-project",
      },
    );
  });

  it("gives absolute files, a patch's relative paths resolved from the payload's folder", async () => {
    const root = repository({ "acme/echo": [{ ...LINT, source: ECHO }] });
    const payload = {
      cwd: root,
      tool_input: {
        command:
          "*** Begin Patch\n*** Update File: src/app.ts\n*** Add File: /elsewhere/b.ts\n*** End Patch",
      },
    };
    const output = await hook(
      root,
      "codex",
      "after-file-edit",
      JSON.stringify(payload),
    );
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { additionalContext: string };
    };
    assert.deepEqual(JSON.parse(reply.hookSpecificOutput.additionalContext), {
      event: "after-file-edit",
      // A path from the root of a drive stays on the payload folder's drive.
      files: [
        join(root, "src", "app.ts"),
        join(parse(root).root, "elsewhere", "b.ts"),
      ],
      cwd: root,
    });
  });

  it("gives the runner's folder when the payload gives none", async () => {
    const root = repository({ "acme/echo": [{ ...LINT, source: ECHO }] });
    const elsewhere = tempDir();
    const output = await hook(
      root,
      "cursor",
      "after-file-edit",
      JSON.stringify({ file_path: "src/app.ts" }),
      { cwd: elsewhere },
    );
    assert.deepEqual(JSON.parse(output.stderr), {
      event: "after-file-edit",
      files: [join(elsewhere, "src", "app.ts")],
      cwd: elsewhere,
    });
  });
});

describe("the runner's hook with match patterns (ADR 0058)", () => {
  const match = (patterns: readonly string[]): Installed => ({
    ...LINT,
    source: ECHO,
    match: patterns,
  });

  it("gives a hook only the files that match, by their path in the repository", async () => {
    const root = repository({ "acme/echo": [match(["src/**/*.ts"])] });
    const payload = {
      cwd: root,
      tool_input: {
        command: [
          "*** Begin Patch",
          "*** Update File: src/a/app.ts",
          "*** Update File: README.md",
          "*** Update File: ../outside/src/x.ts",
          "*** End Patch",
        ].join("\n"),
      },
    };
    const output = await hook(
      root,
      "codex",
      "after-file-edit",
      JSON.stringify(payload),
    );
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { additionalContext: string };
    };
    assert.deepEqual(
      (
        JSON.parse(reply.hookSpecificOutput.additionalContext) as {
          files: string[];
        }
      ).files,
      [join(root, "src", "a", "app.ts")],
    );
  });

  it("skips a hook when no file matches, a file outside the repository included", async () => {
    const root = repository({ "acme/echo": [match(["**/*.ts"])] });
    const outside = join(dirname(root), "elsewhere", "app.ts");
    const output = await hook(
      root,
      "claude-code",
      "after-file-edit",
      JSON.stringify({ cwd: root, tool_input: { file_path: outside } }),
    );
    assert.deepEqual(output, { stdout: "", stderr: "" });
  });

  it("matches a file the agent names through a linked folder, as macOS's temp folder is", async () => {
    // Node starts the runner by its real path, so its root is real; the
    // agent may name a file, one not written yet included, through a
    // symbolic link, as through macOS's /var, a link to /private/var.
    const root = repository({ "acme/echo": [match(["src/**/*.ts"])] });
    const linked = join(tempDir(), "repo");
    symlinkSync(root, linked, "junction");
    const file = join(linked, "src", "app.ts");
    const output = await hook(
      root,
      "claude-code",
      "after-file-edit",
      JSON.stringify({ cwd: linked, tool_input: { file_path: file } }),
    );
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { additionalContext: string };
    };
    assert.deepEqual(
      (
        JSON.parse(reply.hookSpecificOutput.additionalContext) as {
          files: string[];
        }
      ).files,
      [file],
    );
  });
});

describe("the runner's hook with several hooks (ADR 0058)", () => {
  const block = (id: string, reason: string): Installed => ({
    id,
    event: "before-shell-command",
    module: `hooks/${id}.mjs`,
    source: returns({ decision: "block", reason }),
  });
  const allowing: Installed = {
    id: "fine",
    event: "before-shell-command",
    module: "hooks/fine.mjs",
    source: returns({ decision: "allow" }),
  };
  const payload = fixture("claude-code", "before-shell-command.json");

  it("blocks when any hook blocks, with every reason in pack and manifest order", async () => {
    const root = repository({
      "acme/zeta": [block("last", "Third.")],
      "acme/alpha": [block("one", "First."), allowing, block("two", "Second.")],
    });
    const output = await hook(
      root,
      "claude-code",
      "before-shell-command",
      payload,
    );
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { permissionDecisionReason: string };
    };
    assert.equal(
      reply.hookSpecificOutput.permissionDecisionReason,
      "First.\nSecond.\nThird.",
    );
  });

  it("joins feedback messages the same way, and allows when every hook allows", async () => {
    const feedback = (id: string, message: string): Installed => ({
      id,
      event: "after-file-edit",
      module: `hooks/${id}.mjs`,
      source: returns({ decision: "feedback", message }),
    });
    const root = repository({
      "acme/b": [feedback("two", "Two.")],
      "acme/a": [feedback("one", "One."), allowing],
    });
    const edit = await hook(
      root,
      "claude-code",
      "after-file-edit",
      fixture("claude-code", "after-file-edit.json"),
    );
    assert.equal(
      (
        JSON.parse(edit.stdout) as {
          hookSpecificOutput: { additionalContext: string };
        }
      ).hookSpecificOutput.additionalContext,
      "One.\nTwo.",
    );
    const command = await hook(
      root,
      "claude-code",
      "before-shell-command",
      payload,
    );
    assert.deepEqual(command, { stdout: "", stderr: "" });
  });

  it("runs the hooks at once, so the call waits about one time limit", async () => {
    const slow = (id: string): Installed => ({
      id,
      event: "before-shell-command",
      module: `hooks/${id}.mjs`,
      source:
        "export default async function slow() { await new Promise((r) => setTimeout(r, 400)); return { decision: 'allow' }; }\n",
    });
    const root = repository({
      "acme/slow": [slow("a"), slow("b"), slow("c"), slow("d")],
    });
    const started = Date.now();
    const output = await hook(
      root,
      "claude-code",
      "before-shell-command",
      payload,
    );
    assert.deepEqual(output, { stdout: "", stderr: "" });
    assert.ok(Date.now() - started < 1_400, `${Date.now() - started} ms`);
  });
});

describe("the runner's hook fails open", () => {
  const payload = fixture("claude-code", "before-shell-command.json");
  const broken = (id: string, source?: string): Installed => ({
    id,
    event: "before-shell-command",
    module: `hooks/${id}.mjs`,
    ...(source === undefined ? {} : { source }),
  });

  for (const [label, hookEntry] of [
    [
      "runs over its time limit",
      broken("slow", "export default function slow() { for (;;) {} }\n"),
    ],
    [
      "throws",
      broken(
        "boom",
        "export default function boom() { throw new Error('boom'); }\n",
      ),
    ],
    ["is missing (ADR 0058)", broken("gone")],
    [
      "does not export one function",
      broken(
        "two",
        "export const a = () => ({}); export const b = () => ({});\n",
      ),
    ],
    [
      "returns something the format does not allow",
      broken("odd", returns({ decision: "maybe" })),
    ],
  ] as const) {
    it(`allows when a hook ${label}, with one warning naming the hook and the agent`, async (t) => {
      const root = repository({ "acme/example-guard": [hookEntry] });
      const output = await hook(
        root,
        "claude-code",
        "before-shell-command",
        payload,
        {
          limitMs: 300,
        },
      );
      const reply = JSON.parse(output.stdout) as Record<string, string>;
      assert.deepEqual(Object.keys(reply), ["systemMessage"]);
      assert.match(
        reply.systemMessage as string,
        /acme\/example-guard\/\w+ on claude-code/,
      );
      assert.equal(output.stderr, "");
      t.assert.snapshot(reply.systemMessage);
    });
  }

  it("still blocks for the other hooks, with the warning beside the block", async () => {
    const root = repository({
      "acme/a": [
        broken(
          "boom",
          "export default function boom() { throw new Error('boom'); }\n",
        ),
      ],
      "acme/b": [GUARD],
    });
    const output = await hook(root, "codex", "before-shell-command", payload);
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { permissionDecision: string };
      systemMessage: string;
    };
    assert.equal(reply.hookSpecificOutput.permissionDecision, "deny");
    assert.match(reply.systemMessage, /acme\/a\/boom on codex/);
  });

  it("writes the warning on standard error where the agent has no warning field", async () => {
    const root = repository({ "acme/example-guard": [broken("gone")] });
    const output = await hook(
      root,
      "copilot",
      "before-shell-command",
      fixture("copilot", "before-shell-command.json"),
    );
    assert.equal(output.stdout, "{}\n");
    assert.match(
      output.stderr,
      /^keelson: [^\n]*acme\/example-guard\/gone on copilot[^\n]*\n$/,
    );
  });

  it("records a payload of another shape in the git folder and allows (ADR 0058)", async (t) => {
    const root = repository({ "acme/example-guard": [GUARD] });
    const output = await hook(
      root,
      "claude-code",
      "before-shell-command",
      '{"tool_input":{}}',
    );
    const reply = JSON.parse(output.stdout) as { systemMessage: string };
    assert.deepEqual(Object.keys(reply), ["systemMessage"]);
    t.assert.snapshot(reply.systemMessage);
    assert.deepEqual(
      JSON.parse(readFileSync(join(root, ".git", HOOK_WARNINGS_FILE), "utf8")),
      {
        mismatches: [
          {
            agent: "claude-code",
            event: "before-shell-command",
            missing: "the command at tool_input.command",
            time: NOW.toISOString(),
          },
        ],
      },
    );
  });

  it("allows with the warning when the record cannot be written, or there is no git folder", async () => {
    const root = repository({ "acme/example-guard": [GUARD] });
    write(root, ".git/keelson", "a file where the folder should be");
    const blocked = await hook(
      root,
      "cursor",
      "before-shell-command",
      "not json",
    );
    assert.equal(blocked.stdout, "");
    assert.equal(blocked.stderr.split("\n").length, 2);
    rmSync(join(root, ".git"), { recursive: true });
    const unrecorded = await hook(
      root,
      "cursor",
      "before-shell-command",
      "not json",
    );
    assert.deepEqual(unrecorded, blocked);
  });

  it("allows silently for a tool outside the row's tools", async () => {
    const root = repository({ "acme/example-guard": [GUARD] });
    const output = await hook(
      root,
      "copilot",
      "before-shell-command",
      JSON.stringify({ toolName: "view", toolArgs: "{}" }),
    );
    assert.deepEqual(output, { stdout: "{}\n", stderr: "" });
  });

  for (const [label, agent, event, stdout] of [
    ["an agent it does not know", "example-agent", "before-shell-command", ""],
    ["an agent without hooks", "kimi-code", "before-shell-command", ""],
    ["an event it does not know", "copilot", "session-start", "{}\n"],
    ["a missing agent and event", undefined, undefined, ""],
  ] as const) {
    it(`allows for ${label}, with one warning and no record`, async (t) => {
      const root = repository({ "acme/example-guard": [GUARD] });
      const output = await hook(root, agent, event, payload);
      assert.equal(output.stdout, stdout);
      assert.equal(output.stderr.split("\n").length, 2);
      assert.equal(existsSync(join(root, ".git", "keelson")), false);
      t.assert.snapshot(output.stderr);
    });
  }

  it("allows with one warning when the lockfile is missing or not valid", async () => {
    const root = tempDir();
    const missing = await hook(
      root,
      "cursor",
      "before-shell-command",
      fixture("cursor", "before-shell-command.json"),
    );
    assert.equal(missing.stdout, "");
    assert.equal(missing.stderr.split("\n").length, 2);
    write(root, ".agents/keelson/lock.json", "{}");
    const invalid = await hook(
      root,
      "cursor",
      "before-shell-command",
      fixture("cursor", "before-shell-command.json"),
    );
    assert.equal(invalid.stdout, "");
    assert.equal(invalid.stderr.split("\n").length, 2);
  });

  it("allows with one warning when anything else goes wrong", async () => {
    const root = repository({ "acme/example-guard": [GUARD] });
    const output = await hook(
      root,
      "cursor",
      "before-shell-command",
      fixture("cursor", "before-shell-command.json"),
      {
        now: () => {
          throw new Error("no clock");
        },
        stdin: "not json",
      },
    );
    assert.equal(output.stdout, "");
    assert.match(output.stderr, /^keelson: [^\n]*no clock[^\n]*\n$/);
  });
});

describe("the runner program's hook", () => {
  /** Runs `hook` through `runRunner`, as the runner file does. */
  async function program(
    argv: readonly string[],
    root: string,
    stdin: () => Promise<string>,
    io: Partial<RunnerIo> = {},
  ): Promise<{ code: number; out: string; err: string }> {
    const printed = { out: "", err: "" };
    const code = await runRunner(argv, {
      out: (text) => (printed.out += text),
      err: (text) => (printed.err += text),
      env: {},
      nodeVersion: "22.12.0",
      root,
      cwd: root,
      stdin,
      now: () => NOW,
      ...io,
    });
    return { code, ...printed };
  }

  it("prints the agent's reply and exits 0", async () => {
    const root = repository({ "acme/example-guard": [GUARD] });
    const result = await program(
      ["hook", "claude-code", "before-shell-command"],
      root,
      () =>
        Promise.resolve(fixture("claude-code", "before-shell-command.json")),
    );
    assert.equal(result.code, 0);
    assert.deepEqual(
      JSON.parse(result.out),
      JSON.parse(
        fixture("claude-code", "before-shell-command.reply-block.json"),
      ),
    );
    assert.equal(result.err, "");
  });

  it("exits 0 with one warning for an extra argument or unreadable input", async () => {
    const root = repository({ "acme/example-guard": [GUARD] });
    const extra = await program(
      ["hook", "cursor", "before-shell-command", "extra"],
      root,
      () => Promise.resolve("{}"),
    );
    assert.equal(extra.code, 0);
    assert.equal(extra.out, "");
    assert.equal(extra.err.split("\n").length, 2);
    const unreadable = await program(
      ["hook", "cursor", "before-shell-command"],
      root,
      () => Promise.reject(new Error("closed")),
    );
    assert.equal(unreadable.code, 0);
    assert.equal(unreadable.out, "");
    assert.equal(unreadable.err.split("\n").length, 2);
  });

  describe("below the Node floor (ADR 0031)", () => {
    const root = repository({ "acme/example-guard": [GUARD, LINT] });
    for (const row of rows) {
      for (const event of HOOK_EVENTS) {
        it(`allows ${row.id}'s ${event} without running a hook, with one warning`, async () => {
          const result = await program(
            ["hook", row.id, event],
            root,
            () => Promise.resolve(fixture(row.id, `${event}.json`)),
            { env: { CI: "true" }, nodeVersion: "20.18.1" },
          );
          assert.equal(result.code, 0);
          const key = row.hooks?.warningKey;
          const line =
            key === undefined
              ? result.err.slice(0, -1)
              : String(
                  (JSON.parse(result.out) as Record<string, unknown>)[key],
                );
          assert.match(line, /^[^\n]*Node 22 or later[^\n]*$/);
          assert.deepEqual(
            { stdout: result.out, stderr: result.err },
            hookReply(row.hooks, row.hooks?.events[event], {
              decision: "allow",
              warnings: [line],
            }),
          );
        });
      }
    }

    it("allows an agent it does not know, with the warning on standard error", async (t) => {
      const result = await program(
        ["hook", "no-such-agent", "before-shell-command"],
        root,
        () => Promise.resolve("{}"),
        { nodeVersion: "18.20.8" },
      );
      assert.equal(result.code, 0);
      assert.equal(result.out, "");
      assert.equal(result.err.split("\n").length, 2);
      t.assert.snapshot(result.err);
    });
  });
});
