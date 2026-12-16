// Hook config end to end (docs/spec/adapters.md#hook-config; ADR 0059): a
// pack with a shell hook and one with an edit hook, installed from the
// official catalog (a local bare repository that the catalog's URL is
// rewritten to), written into each agent's hook config by add, remove and
// sync alike, recorded in the lockfile, and checked by verify.

import assert from "node:assert/strict";
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { hookConfig, hookTimeout } from "../src/cli/hook-config.ts";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import {
  hookKey,
  hookPlaceOf,
  readHookEntry,
} from "../src/formats/hook-entries.ts";
import type { HookRow } from "../src/formats/hook-lines.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import { released, rulePack, servedEnv } from "./git-helpers.ts";
import {
  editJson,
  run,
  setup,
  spawnRunner,
  text,
  write,
} from "./repo-helpers.ts";

const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";
const GUARD = "official/guard-pack";
const NOTES = "official/notes-pack";

const MODULE = 'export default () => ({ decision: "allow" });\n';

/** A pack whose only content is one hook on `event`. */
function hookPack(name: string, event: string): Record<string, string> {
  const pack = {
    schema: 1,
    name,
    version: "1.0.0",
    description: `A hook for ${name}.`,
    license: "MIT",
    hooks: [{ id: name, event, module: `hooks/${name}.mjs` }],
  };
  return {
    [`packs/${name}/pack.json`]: `${JSON.stringify(pack, null, 2)}\n`,
    [`packs/${name}/hooks/${name}.mjs`]: MODULE,
  };
}

/** Claude Code settings of the project's own, with a hook group of its own. */
const OWN_SETTINGS = `${JSON.stringify(
  {
    permissions: { allow: ["Bash(npm test)"] },
    hooks: {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: "./scripts/own-check.sh" }],
        },
      ],
    },
    model: "example-model",
  },
  null,
  2,
)}\n`;

let env: Record<string, string>;

before(() => {
  const official = released({
    ...hookPack("guard-pack", "before-shell-command"),
    ...hookPack("notes-pack", "after-file-edit"),
    ...rulePack("plain-pack"),
  });
  env = servedEnv({ [OFFICIAL_URL]: official });
});

function consumer(
  agents: readonly string[],
  files: Record<string, string> = {},
): string {
  const config = { schema: 1, agents, sources: { official: OFFICIAL_URL } };
  return setup({
    [CONFIG_PATH]: `${JSON.stringify(config, null, 2)}\n`,
    ...files,
  });
}

async function keelson(
  repo: string,
  args: readonly string[],
): Promise<{ code: number; out: string; err: string }> {
  return run(repo, args, { io: { env } });
}

async function ok(repo: string, args: readonly string[]): Promise<string> {
  const result = await keelson(repo, args);
  assert.equal(result.code, 0, result.err);
  return result.out;
}

async function findings(repo: string): Promise<VerifyReport["findings"]> {
  const result = await keelson(repo, ["verify", "--json"]);
  return (JSON.parse(result.out) as VerifyReport).findings;
}

async function passes(repo: string): Promise<void> {
  assert.deepEqual(await findings(repo), []);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

function hookKeys(repo: string): string[] {
  const lockfile = JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
  return Object.keys(lockfile.adapters ?? {}).filter((key) =>
    key.includes("#hooks/"),
  );
}

function json(repo: string, path: string): Record<string, unknown> {
  return JSON.parse(text(repo, path)) as Record<string, unknown>;
}

describe("hook config", () => {
  it("is not written while no installed pack has hooks", async () => {
    const repo = consumer(["claude-code", "codex", "cursor", "copilot"]);
    await ok(repo, ["add", "--yes", "official/plain-pack"]);
    for (const path of [
      ".claude/settings.json",
      ".codex/hooks.json",
      ".cursor/hooks.json",
      ".github/hooks/keelson.json",
    ])
      assert.equal(existsSync(join(repo, path)), false, path);
    assert.deepEqual(hookKeys(repo), []);
  });

  it("gets a line only for each event an installed hook is on (D7), and loses it with the event's last hook", async () => {
    const repo = consumer(["claude-code", "copilot"]);
    await ok(repo, ["add", "--yes", GUARD]);
    assert.deepEqual(hookKeys(repo), [
      ".claude/settings.json#hooks/PreToolUse/claude-code/before-shell-command",
    ]);
    assert.ok(existsSync(join(repo, ".github/hooks/keelson.json")));
    await passes(repo);

    await ok(repo, ["add", "--yes", NOTES]);
    assert.deepEqual(hookKeys(repo), [
      ".claude/settings.json#hooks/PostToolUse/claude-code/after-file-edit",
      ".claude/settings.json#hooks/PreToolUse/claude-code/before-shell-command",
    ]);
    await passes(repo);

    await ok(repo, ["remove", "--yes", GUARD]);
    assert.deepEqual(hookKeys(repo), [
      ".claude/settings.json#hooks/PostToolUse/claude-code/after-file-edit",
    ]);
    assert.deepEqual(
      Object.keys(json(repo, ".claude/settings.json").hooks as object),
      ["PostToolUse"],
    );
    // Copilot maps no edit hook, so its own file goes with the shell hook.
    assert.equal(existsSync(join(repo, ".github/hooks")), false);
    await passes(repo);

    await ok(repo, ["remove", "--yes", NOTES]);
    assert.equal(existsSync(join(repo, ".claude/settings.json")), false);
    assert.deepEqual(hookKeys(repo), []);
    await passes(repo);
  });

  it("keeps the project's own settings and hooks, and appends keelson's group", async () => {
    const repo = consumer(["claude-code"], {
      ".claude/settings.json": OWN_SETTINGS,
    });
    await ok(repo, ["add", "--yes", GUARD]);
    const settings = json(repo, ".claude/settings.json");
    assert.deepEqual(Object.keys(settings), ["permissions", "hooks", "model"]);
    const groups = (settings.hooks as Record<string, unknown[] | undefined>)
      .PreToolUse;
    const own = JSON.parse(OWN_SETTINGS) as {
      hooks: { PreToolUse: unknown[] };
    };
    assert.equal(groups?.length, 2);
    assert.deepEqual(groups[0], own.hooks.PreToolUse[0]);
    await passes(repo);

    const again = await keelson(repo, ["sync", "--yes", "--json"]);
    assert.equal(
      (JSON.parse(again.out) as { changes?: unknown[] }).changes?.length ?? 0,
      0,
    );

    await ok(repo, ["remove", "--yes", GUARD]);
    assert.equal(text(repo, ".claude/settings.json"), OWN_SETTINGS);
  });

  it("writes Cursor's version only where the file has none, a time limit where the default is unknown, and deletes a file left with only its version", async () => {
    const repo = consumer(["cursor"]);
    await ok(repo, ["add", "--yes", GUARD]);
    const written = json(repo, ".cursor/hooks.json");
    assert.deepEqual(Object.keys(written), ["version", "hooks"]);
    assert.deepEqual(written.hooks, {
      beforeShellExecution: [
        {
          command:
            "node .agents/keelson/runner.mjs hook cursor before-shell-command",
          timeout: 15,
        },
      ],
    });
    await ok(repo, ["remove", "--yes", GUARD]);
    assert.equal(existsSync(join(repo, ".cursor")), false);

    const own = consumer(["cursor"], {
      ".cursor/hooks.json": `${JSON.stringify({ version: 2, hooks: { stop: [{ command: "./own.sh" }] } }, null, 2)}\n`,
    });
    await ok(own, ["add", "--yes", GUARD]);
    assert.equal(json(own, ".cursor/hooks.json").version, 2);
    await ok(own, ["remove", "--yes", GUARD]);
    assert.deepEqual(json(own, ".cursor/hooks.json"), {
      version: 2,
      hooks: { stop: [{ command: "./own.sh" }] },
    });
  });

  it("fails verify for an edited or missing entry, and sync writes it again", async () => {
    const repo = consumer(["claude-code", "codex"]);
    await ok(repo, ["add", "--yes", GUARD]);
    editJson(repo, ".claude/settings.json", (settings) => {
      const groups = (
        settings.hooks as Record<string, Record<string, unknown>[]>
      ).PreToolUse as Record<string, unknown>[];
      (groups[0]?.hooks as unknown[]).push({
        type: "command",
        command: "./own.sh",
      });
    });
    write(repo, ".codex/hooks.json", "{}\n");
    assert.deepEqual(
      (await findings(repo)).map((finding) => [finding.rule, finding.file]),
      [
        ["hook-entry-edited", ".claude/settings.json"],
        ["hook-entry-missing", ".codex/hooks.json"],
      ],
    );
    unlinkSync(join(repo, ".codex/hooks.json"));
    assert.equal((await findings(repo))[1]?.rule, "hook-entry-missing");
    write(repo, ".codex/hooks.json", "{");
    assert.equal((await findings(repo))[1]?.rule, "hook-entry-missing");
    unlinkSync(join(repo, ".codex/hooks.json"));

    await ok(repo, ["sync", "--yes"]);
    await passes(repo);
    assert.doesNotMatch(text(repo, ".claude/settings.json"), /own\.sh/);
  });

  it("refuses a file that holds keelson's line it did not write, a file that is not plain JSON, and a taken path", async () => {
    const line =
      "node .agents/keelson/runner.mjs hook codex before-shell-command";
    const cases: [string[], Record<string, string>, RegExp][] = [
      [
        ["codex"],
        {
          ".codex/hooks.json": `${JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ type: "command", command: line }] }] } })}\n`,
        },
        /not written by keelson: \.codex\/hooks\.json/,
      ],
      [["codex"], { ".codex/hooks.json": "{ // own\n}\n" }, /not plain JSON/],
      [["codex"], { ".codex/hooks.json": "[]\n" }, /not hold a JSON object/],
      [
        ["codex"],
        { ".codex/hooks.json": '{ "hooks": [] }\n' },
        /hooks is not a JSON object/,
      ],
      [
        ["codex"],
        { ".codex/hooks.json": '{ "hooks": { "PreToolUse": {} } }\n' },
        /hooks\.PreToolUse is not a JSON list/,
      ],
      [
        ["copilot"],
        { ".github/hooks/keelson.json": "{}\n" },
        /not written by keelson: \.github\/hooks\/keelson\.json/,
      ],
    ];
    for (const [agents, files, message] of cases) {
      const repo = consumer(agents, files);
      const result = await keelson(repo, ["add", "--yes", GUARD]);
      assert.equal(result.code, 1, JSON.stringify(files));
      assert.match(result.err, message);
      assert.equal(existsSync(join(repo, LOCKFILE_PATH)), false);
    }
  });
});

describe("hook entries", () => {
  it("have keys that name the file, the event's list, the agent and the event", () => {
    const place = {
      path: ".claude/settings.json",
      name: "Pre/Tool~Use",
      agent: "claude-code",
      event: "before-shell-command",
    };
    const key = hookKey(place);
    assert.equal(
      key,
      ".claude/settings.json#hooks/Pre~1Tool~0Use/claude-code/before-shell-command",
    );
    assert.deepEqual(hookPlaceOf(key), place);
    for (const other of [
      "#hooks/a/b/c",
      ".claude/settings.json#hooks/a/b",
      ".claude/settings.json#hooks/a//c",
      ".mcp.json#mcp/mcpServers/x",
    ])
      assert.equal(hookPlaceOf(other), undefined, other);
  });

  it("are found by keelson's line in a handler, an item or a shell key, and not by a longer id", () => {
    const place = {
      path: "hooks.json",
      name: "E",
      agent: "a",
      event: "before-shell-command",
    };
    const line = "node .agents/keelson/runner.mjs hook a before-shell-command";
    const file = (items: unknown[]): string =>
      JSON.stringify({ hooks: { E: items } });
    for (const item of [
      { hooks: [{ command: line }] },
      { command: line },
      { bash: `${line} || exit 0` },
    ])
      assert.equal(readHookEntry(place, file([item])).state, "found");
    for (const item of [
      { command: `${line}-two` },
      { command: "hook a before-shell-command" },
      { command: 1 },
      { hooks: [1] },
      "text",
    ])
      assert.equal(readHookEntry(place, file([item])).state, "absent");
    assert.equal(readHookEntry(place, "[]").state, "absent");
    assert.equal(readHookEntry(place, "{").state, "unreadable");
  });
});

describe("hook time limits", () => {
  const row = (id: string): HookRow =>
    SHIPPED_TABLE.agents.find((agent) => agent.id === id)?.hooks as HookRow;

  it("are written where the agent's default is below 15 seconds or unknown (D20)", () => {
    assert.equal(
      hookTimeout(row("claude-code"), "before-shell-command"),
      undefined,
    );
    assert.equal(
      hookTimeout(row("copilot"), "before-shell-command"),
      undefined,
    );
    assert.equal(hookTimeout(row("cursor"), "after-file-edit"), 15);
    assert.equal(
      hookTimeout(row("cursor-terminal-ui"), "before-shell-command"),
      15,
    );
    assert.equal(
      hookTimeout(row("cursor-terminal-ui"), "after-file-edit"),
      undefined,
    );
    assert.equal(
      hookTimeout(row("opencode"), "before-shell-command"),
      undefined,
    );
  });
});

describe("the hook config editor", () => {
  it("leaves a missing file alone when it only has entries to remove", () => {
    const result = hookConfig({
      files: [],
      earlier: {
        ".codex/hooks.json#hooks/PreToolUse/codex/before-shell-command": "x",
      },
      read: () => undefined,
    });
    assert.deepEqual([...result.texts], []);
  });
});
