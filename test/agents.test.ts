import assert from "node:assert/strict";
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { SHIPPED_TABLE } from "../src/cli/generated.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  editJson,
  installed,
  run,
  spawnRunner,
  tempDir,
  text,
  tree,
} from "./repo-helpers.ts";

/** A released source's URL, so verify passes on what the tests install. */
const GIT_SOURCE = "https://git.example.com/acme/packs.git";

interface Report {
  readonly outcome?: string;
  readonly changes?: readonly { action: string; path: string }[];
  readonly agents: readonly Record<string, string>[];
  readonly notInstalled: Readonly<Record<string, readonly string[]>>;
  readonly notes: readonly string[];
}

const agentsOf = (repo: string): unknown =>
  (JSON.parse(text(repo, CONFIG_PATH)) as { agents: unknown }).agents;

const notInstalledOf = (repo: string): unknown =>
  (JSON.parse(text(repo, LOCKFILE_PATH)) as { notInstalled?: unknown })
    .notInstalled;

async function verified(repo: string): Promise<void> {
  const result = await run(repo, ["verify", "--json"]);
  assert.deepEqual((JSON.parse(result.out) as VerifyReport).findings, []);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

describe("keelson agents", () => {
  let prepared = "";
  before(async () => {
    // helper-pack has a hook and an MCP entry; claude-code is listed.
    prepared = await installed(["dev/example-pack", "dev/helper-pack"]);
    editJson(prepared, CONFIG_PATH, (config) => {
      config.sources = { dev: GIT_SOURCE };
      config.agents = ["claude-code"];
    });
    const result = await run(prepared, ["sync", "--yes"]);
    assert.equal(result.code, 0, result.err);
  });

  it("lists the agents with each row's state and name and the agent report", async (t) => {
    const result = await run(prepared, ["agents"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);

    const json = await run(prepared, ["agents", "--json"]);
    assert.equal(json.code, 0);
    const report = JSON.parse(json.out) as Report;
    assert.deepEqual(report.agents, [
      {
        id: "claude-code",
        state: "verified",
        name: "Claude Code",
        skills: "ok",
        rules: "ok",
        mcp: "ok",
        hooks: "ok",
      },
    ]);
    assert.deepEqual(report.notInstalled, {});
    assert.deepEqual(report.notes, []);
  });

  it("says when the repository lists no agents", async (t) => {
    const repo = copyRepo(prepared);
    unlinkSync(join(repo, CONFIG_PATH));
    const result = await run(repo, ["agents"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
  });

  it("records what each agent does not get in the lockfile, and verify passes", async () => {
    assert.equal(notInstalledOf(prepared), undefined);
    await verified(prepared);
    // Copilot's row does not map helper-pack's edit hook.
    const repo = copyRepo(prepared);
    const result = await run(repo, ["agents", "add", "--yes", "copilot"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(notInstalledOf(repo), { copilot: ["hooks"] });
    await verified(repo);
  });

  it("add writes the keelson file and the agent's adapter files in one plan", async (t) => {
    const repo = copyRepo(prepared);
    const result = await run(repo, ["agents", "add", "--yes", "codex"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(agentsOf(repo), ["claude-code", "codex"]);
    assert.ok(existsSync(join(repo, ".codex/config.toml")));
    assert.ok(existsSync(join(repo, ".codex/hooks.json")));
    assert.equal(notInstalledOf(repo), undefined);
    await verified(repo);
  });

  it("add takes several ids in one plan, with a note for one already listed", async (t) => {
    const repo = copyRepo(prepared);
    const result = await run(repo, [
      "agents",
      "add",
      "--yes",
      "codex",
      "claude-code",
      "kimi-code",
      "codex",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(agentsOf(repo), ["claude-code", "codex", "kimi-code"]);
    assert.match(
      result.out,
      /claude-code is already one of the project's agents/,
    );
    t.assert.snapshot(result.out);
    await verified(repo);
  });

  it("remove writes the keelson file and deletes what only that agent needed, in one plan", async () => {
    const repo = copyRepo(prepared);
    const result = await run(repo, [
      "agents",
      "remove",
      "--yes",
      "--json",
      "claude-code",
    ]);
    assert.equal(result.code, 0, result.err);
    const report = JSON.parse(result.out) as Report;
    assert.equal(report.outcome, "applied");
    const changed = (report.changes ?? []).map((change) => change.path);
    assert.equal(changed[0], CONFIG_PATH);
    assert.ok(changed.includes(".claude/skills/example-skill/SKILL.md"));
    assert.ok(changed.includes("CLAUDE.md"));
    assert.deepEqual(report.agents, []);
    assert.deepEqual(agentsOf(repo), []);
    assert.equal(existsSync(join(repo, ".claude")), false);
    assert.equal(existsSync(join(repo, "CLAUDE.md")), false);
    assert.equal(notInstalledOf(repo), undefined);
    await verified(repo);
  });

  it("without a terminal and without --yes shows the plan and writes nothing", async (t) => {
    const repo = copyRepo(prepared);
    const before = tree(repo);
    const result = await run(repo, ["agents", "add", "opencode"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot({ out: result.out, err: result.err });
  });

  const nothing: [label: string, args: string[]][] = [
    ["adding an agent that is listed", ["agents", "add", "claude-code"]],
    ["removing an agent that is not listed", ["agents", "remove", "codex"]],
  ];
  for (const [label, args] of nothing) {
    it(`changes nothing when ${label}, and says so`, async (t) => {
      const repo = copyRepo(prepared);
      const before = tree(repo);
      const result = await run(repo, args);
      assert.equal(result.code, 0);
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(result.out);
    });
  }

  it("removes a listed agent the agent table does not know", async () => {
    const repo = copyRepo(prepared);
    editJson(repo, CONFIG_PATH, (config) => {
      config.agents = ["claude-code", "example-agent"];
    });
    const result = await run(repo, [
      "agents",
      "remove",
      "--yes",
      "example-agent",
    ]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(agentsOf(repo), ["claude-code"]);
  });

  it("known lists every id in the agent table with its state and name, without a keelson file", async (t) => {
    const empty = tempDir("keelson-known-");
    const result = await run(empty, ["agents", "known"]);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual([...tree(empty)], []);
    t.assert.snapshot(result.out);

    const json = await run(empty, ["agents", "known", "--json"]);
    assert.equal(json.code, 0, json.err);
    assert.deepEqual(
      (JSON.parse(json.out) as { agents: unknown }).agents,
      SHIPPED_TABLE.agents.map(({ id, state, name }) => ({ id, state, name })),
    );
  });

  const refusals: [
    label: string,
    args: string[],
    change?: (repo: string) => void,
  ][] = [
    [
      "adding an id the agent table does not have",
      ["agents", "add", "--yes", "example-agent"],
    ],
    [
      "adding an id close to a known one, naming the closest",
      ["agents", "add", "--yes", "claude-cod"],
    ],
    [
      "several ids of which two are unknown, naming each, and adding none",
      ["agents", "add", "--yes", "codex", "example-agent", "claude-cod"],
    ],
    [
      "removing an id the agent table does not have",
      ["agents", "remove", "--yes", "example-agent"],
    ],
    [
      "a repository without a keelson file",
      ["agents", "add", "--yes", "codex"],
      (repo) => {
        unlinkSync(join(repo, CONFIG_PATH));
      },
    ],
  ];
  for (const [label, args, change] of refusals) {
    it(`refuses ${label}, and writes nothing`, async (t) => {
      const repo = copyRepo(prepared);
      change?.(repo);
      const before = tree(repo);
      const result = await run(repo, args);
      assert.equal(result.code, 1);
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(result.err);
    });
  }

  const usage: [args: string[], command: string][] = [
    [["agents", "extra"], "agents"],
    [["agents", "add"], "agents add"],
    [["agents", "known", "codex"], "agents known"],
    [["agents", "remove"], "agents remove"],
  ];
  for (const [args, command] of usage) {
    it(`exits 2 for ${args.join(" ")}`, async () => {
      const result = await run(prepared, args);
      assert.equal(result.code, 2);
      assert.ok(result.err.startsWith(`keelson ${command}: `), result.err);
    });
  }
});
