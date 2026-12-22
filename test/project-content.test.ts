// The project's own hooks, checks and MCP entries (ADR 0065):
// `.agents/project/hooks.json`, `checks.json` and `mcp.json`, written into
// each agent's config by sync, run by the runner's `hook` and `checks`,
// and checked by verify.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { installedHookModule } from "../src/formats/install-paths.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import type { HookEntry, McpEntry } from "../src/formats/manifest.ts";
import {
  PROJECT_CHECKS_PATH,
  PROJECT_HOOKS_PATH,
  PROJECT_MCP_PATH,
} from "../src/formats/project-files.ts";
import { runChecks, type ChecksReport } from "../src/runner/checks.ts";
import { runHook } from "../src/runner/hook.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  run,
  setup,
  spawnRunner,
  tempDir,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const HOOK_FIXTURES = join(import.meta.dirname, "fixtures", "hooks");
const NOW = new Date("2026-12-19T10:00:00.000Z");

const SERVER: McpEntry = {
  name: "example-server",
  command: "node",
  args: ["node_modules/example-server/cli.js"],
  env: ["EXAMPLE_HOME"],
};

const EDIT_HOOK: HookEntry = {
  id: "lint-on-edit",
  event: "after-file-edit",
  module: "hooks/lint-on-edit.mjs",
};

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const returns = (value: unknown): string =>
  `export default function run() { return ${JSON.stringify(value)}; }\n`;

function config(agents: readonly string[]): string {
  return json({ schema: 1, agents, sources: {} });
}

/** A lockfile whose packs have the given fields, as add writes them. */
function lockfile(packs: Record<string, Record<string, unknown>>): string {
  const locked = Object.fromEntries(
    Object.entries(packs).map(([name, fields]) => [
      name,
      {
        version: "1.0.0",
        commit: "a".repeat(40),
        hash: "b".repeat(64),
        ...fields,
        files: {},
      },
    ]),
  );
  return json({
    schema: 1,
    writtenBy: "keelson 0.0.0",
    agentTable: "2026-12-16",
    packs: locked,
  });
}

async function sync(repo: string): Promise<void> {
  const result = await run(repo, ["sync", "--yes"]);
  assert.equal(result.code, 0, result.err);
}

async function verify(repo: string): Promise<VerifyReport> {
  return JSON.parse(
    (await run(repo, ["verify", "--json"])).out,
  ) as VerifyReport;
}

function lock(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

function fixture(agent: string, name: string): string {
  return readFileSync(join(HOOK_FIXTURES, agent, name), "utf8");
}

describe("sync writes the project's own MCP entries (ADR 0065)", () => {
  it("into every agent's MCP file, records them, and takes them out when they go", async () => {
    const repo = setup({
      [CONFIG_PATH]: config(["claude-code", "codex"]),
      [PROJECT_MCP_PATH]: json([SERVER]),
    });
    await sync(repo);
    const claude = JSON.parse(text(repo, ".mcp.json")) as {
      mcpServers: Record<string, unknown>;
    };
    assert.deepEqual(Object.keys(claude.mcpServers), ["example-server"]);
    assert.match(
      text(repo, ".codex/config.toml"),
      /^\[mcp_servers\.example-server\]$/m,
    );
    assert.deepEqual(
      Object.keys(lock(repo).adapters ?? {}).filter((key) =>
        key.includes("#mcp/"),
      ),
      [
        ".codex/config.toml#mcp/mcp_servers/example-server",
        ".mcp.json#mcp/mcpServers/example-server",
      ],
    );
    assert.deepEqual((await verify(repo)).findings, []);

    write(repo, PROJECT_MCP_PATH, json([]));
    await sync(repo);
    assert.equal(existsSync(join(repo, ".mcp.json")), false);
    assert.equal(existsSync(join(repo, ".codex/config.toml")), false);
    assert.deepEqual((await verify(repo)).findings, []);
  });

  it("writes the project's server in place of a pack's of the same name, with a note, and the pack's once the project's goes (ADR 0106)", async (t) => {
    const own: McpEntry = { name: SERVER.name, command: "own-server" };
    const repo = setup({
      [CONFIG_PATH]: config(["claude-code", "codex"]),
      [LOCKFILE_PATH]: lockfile({ "acme/example-pack": { mcp: [SERVER] } }),
      [PROJECT_MCP_PATH]: json([own]),
    });
    const servers = (): Record<string, { command: string }> =>
      (
        JSON.parse(text(repo, ".mcp.json")) as {
          mcpServers: Record<string, { command: string }>;
        }
      ).mcpServers;

    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(
      result.out.split("\n").filter((line) => line.includes("MCP server")),
    );
    assert.deepEqual(servers(), {
      "example-server": { command: "own-server" },
    });
    assert.match(text(repo, ".codex/config.toml"), /^command = "own-server"$/m);
    assert.deepEqual(lock(repo).packs["acme/example-pack"]?.mcp, [SERVER]);
    // The fixture's keelson file names no source, which verify also reports.
    const findings = async (): Promise<string[]> =>
      (await verify(repo)).findings
        .map((finding) => finding.rule)
        .filter((rule) => rule !== "source-not-named");
    assert.deepEqual(await findings(), []);

    write(repo, PROJECT_MCP_PATH, json([]));
    await sync(repo);
    assert.equal(servers()["example-server"]?.command, "node");
    assert.match(text(repo, ".codex/config.toml"), /^command = "node"$/m);
    assert.deepEqual(await findings(), []);
  });
});

describe("sync writes hook lines for the project's own hooks (ADR 0065)", () => {
  it("for an event only a project hook is on, and takes them out when it goes", async () => {
    const repo = setup({
      [CONFIG_PATH]: config(["claude-code", "codex"]),
      [PROJECT_HOOKS_PATH]: json([EDIT_HOOK]),
    });
    await sync(repo);
    const claude = JSON.parse(text(repo, ".claude/settings.json")) as {
      hooks: Record<string, unknown>;
    };
    assert.deepEqual(Object.keys(claude.hooks), ["PostToolUse"]);
    const codex = JSON.parse(text(repo, ".codex/hooks.json")) as {
      hooks: Record<string, unknown>;
    };
    assert.deepEqual(Object.keys(codex.hooks), ["PostToolUse"]);
    assert.deepEqual((await verify(repo)).findings, []);

    write(repo, PROJECT_HOOKS_PATH, json([]));
    await sync(repo);
    assert.equal(existsSync(join(repo, ".claude/settings.json")), false);
    assert.equal(existsSync(join(repo, ".codex/hooks.json")), false);
    assert.deepEqual(
      Object.keys(lock(repo).adapters ?? {}).filter((key) =>
        key.includes("#hooks/"),
      ),
      [],
    );
  });

  it("counts them in the agent report and notInstalled", async () => {
    const repo = setup({
      [CONFIG_PATH]: config(["claude-code", "kimi-code"]),
      [PROJECT_HOOKS_PATH]: json([EDIT_HOOK]),
    });
    await sync(repo);
    assert.deepEqual(lock(repo).notInstalled, { "kimi-code": ["hooks"] });
  });
});

describe("a project file that is not valid (ADR 0065)", () => {
  const cases: [label: string, path: string, content: string][] = [
    ["hooks.json that is not JSON", PROJECT_HOOKS_PATH, "[{"],
    ["hooks.json that is not a list", PROJECT_HOOKS_PATH, json(EDIT_HOOK)],
    [
      "hooks.json with an id twice",
      PROJECT_HOOKS_PATH,
      json([EDIT_HOOK, EDIT_HOOK]),
    ],
    [
      "mcp.json with an entry the manifest does not allow",
      PROJECT_MCP_PATH,
      json([{ name: "example-server" }]),
    ],
  ];

  it("stops sync, naming the file and each problem, and writes nothing", async (t) => {
    const errors: string[] = [];
    for (const [, path, content] of cases) {
      const repo = setup({
        [CONFIG_PATH]: config(["claude-code"]),
        [path]: content,
      });
      const before = tree(repo);
      const result = await run(repo, ["sync", "--yes"]);
      assert.equal(result.code, 1);
      assert.deepEqual(tree(repo), before);
      errors.push(result.err);
    }
    t.assert.snapshot(errors);
  });

  it("stops keelson agents, which counts the project's content too", async () => {
    const repo = setup({
      [CONFIG_PATH]: config(["claude-code"]),
      [PROJECT_MCP_PATH]: "[{",
    });
    const result = await run(repo, ["agents"]);
    assert.equal(result.code, 1);
    assert.match(result.err, /\.agents\/project\/mcp\.json/);
  });

  it("fails verify in keelson and the runner, as project-file-invalid", async (t) => {
    const repo = setup({ [CONFIG_PATH]: config(["claude-code"]) });
    await sync(repo);
    write(repo, PROJECT_HOOKS_PATH, "[{");
    write(repo, PROJECT_CHECKS_PATH, json([{ id: "tests-exist" }]));
    write(repo, PROJECT_MCP_PATH, json([SERVER, SERVER]));
    const report = await verify(repo);
    assert.deepEqual(
      report.findings.map((finding) => [
        finding.rule,
        finding.severity,
        finding.file,
      ]),
      [
        ["project-file-invalid", "error", PROJECT_HOOKS_PATH],
        ["project-file-invalid", "error", PROJECT_CHECKS_PATH],
        ["project-file-invalid", "error", PROJECT_CHECKS_PATH],
        ["project-file-invalid", "error", PROJECT_MCP_PATH],
      ],
    );
    t.assert.snapshot(report.findings);
    const runner = spawnRunner(repo, ["verify"]);
    assert.equal(runner.status, 1);
  });
});

/** A hook as hooks.json declares it, without its module's source. */
const declared = ({ id, event, module }: HookEntry): HookEntry => ({
  id,
  event,
  module,
});

/**
 * A repository with a lockfile whose pack `acme/example-guard` has a hook
 * `guard` that blocks and a hook `lint` that gives feedback, and the
 * project's own hooks `project` with their modules.
 */
function hookRepository(
  project: readonly (HookEntry & { source: string })[] | string,
): string {
  const root = tempDir("keelson-project-hook-");
  write(root, ".git/.keep", "");
  const pack = "acme/example-guard";
  const packHooks: HookEntry[] = [
    { id: "guard", event: "before-shell-command", module: "hooks/guard.mjs" },
    { id: "lint", event: "after-file-edit", module: "hooks/lint.mjs" },
  ];
  write(
    root,
    installedHookModule(pack, "hooks/guard.mjs"),
    returns({ decision: "block", reason: "Pack says no." }),
  );
  write(
    root,
    installedHookModule(pack, "hooks/lint.mjs"),
    returns({ decision: "feedback", message: "Pack says look." }),
  );
  write(root, LOCKFILE_PATH, lockfile({ [pack]: { hooks: packHooks } }));
  if (typeof project === "string") {
    write(root, PROJECT_HOOKS_PATH, project);
  } else {
    write(root, PROJECT_HOOKS_PATH, json(project.map(declared)));
    for (const hook of project)
      write(root, `.agents/project/${hook.module}`, hook.source);
  }
  return root;
}

const PROJECT_HOOKS = [
  {
    // The same id as the pack's hook: ids are unique within one file only.
    id: "guard",
    event: "before-shell-command" as const,
    module: "hooks/guard.mjs",
    source: returns({ decision: "block", reason: "Project says no." }),
  },
  {
    id: "lint",
    event: "after-file-edit" as const,
    module: "hooks/lint.mjs",
    source: returns({ decision: "feedback", message: "Project says look." }),
  },
];

async function hook(
  root: string,
  agent: string,
  event: string,
): Promise<{ stdout: string; stderr: string }> {
  return runHook(agent, event, {
    root,
    cwd: root,
    stdin: fixture(agent, `${event}.json`),
    now: () => NOW,
  });
}

describe("the runner's hook runs the project's own hooks (ADR 0065)", () => {
  for (const agent of ["claude-code", "codex"]) {
    it(`blocks and gives feedback on ${agent}, after the packs' hooks`, async () => {
      const root = hookRepository(PROJECT_HOOKS);
      const blocked = JSON.parse(
        (await hook(root, agent, "before-shell-command")).stdout,
      ) as {
        hookSpecificOutput: {
          permissionDecision: string;
          permissionDecisionReason: string;
        };
      };
      assert.equal(blocked.hookSpecificOutput.permissionDecision, "deny");
      assert.equal(
        blocked.hookSpecificOutput.permissionDecisionReason,
        "Pack says no.\nProject says no.",
      );
      const edited = JSON.parse(
        (await hook(root, agent, "after-file-edit")).stdout,
      ) as { hookSpecificOutput: { additionalContext: string } };
      assert.equal(
        edited.hookSpecificOutput.additionalContext,
        "Pack says look.\nProject says look.",
      );
    });
  }

  it("names a failed project hook project/<id> in its warning", async () => {
    const root = hookRepository([
      {
        id: "boom",
        event: "before-shell-command",
        module: "hooks/boom.mjs",
        source: "export default function boom() { throw new Error('boom'); }\n",
      },
    ]);
    const reply = JSON.parse(
      (await hook(root, "claude-code", "before-shell-command")).stdout,
    ) as { systemMessage: string };
    assert.match(reply.systemMessage, /project\/boom on claude-code/);
  });

  it("runs the packs' hooks with one warning when hooks.json is not valid", async (t) => {
    const root = hookRepository("[{");
    const reply = JSON.parse(
      (await hook(root, "claude-code", "before-shell-command")).stdout,
    ) as {
      hookSpecificOutput: { permissionDecisionReason: string };
      systemMessage: string;
    };
    assert.equal(
      reply.hookSpecificOutput.permissionDecisionReason,
      "Pack says no.",
    );
    assert.equal(reply.systemMessage.split("\n").length, 1);
    t.assert.snapshot(reply.systemMessage);
  });

  it("runs from the line sync wrote, through the committed runner", async () => {
    const repo = setup({
      [CONFIG_PATH]: config(["claude-code"]),
      [PROJECT_HOOKS_PATH]: json(PROJECT_HOOKS.slice(0, 1).map(declared)),
      ".agents/project/hooks/guard.mjs": PROJECT_HOOKS[0]?.source as string,
    });
    await sync(repo);
    const result = spawnSync(
      process.execPath,
      [join(repo, RUNNER_PATH), "hook", "claude-code", "before-shell-command"],
      {
        cwd: tmpdir(),
        encoding: "utf8",
        input: fixture("claude-code", "before-shell-command.json"),
      },
    );
    assert.equal(result.status, 0);
    const reply = JSON.parse(result.stdout) as {
      hookSpecificOutput: { permissionDecisionReason: string };
    };
    assert.equal(
      reply.hookSpecificOutput.permissionDecisionReason,
      "Project says no.",
    );
  });
});

/** A repository with a pack check and the project's own `checks.json`. */
function checksRepository(project: string): string {
  const root = tempDir("keelson-project-checks-");
  const pack = "acme/example-pack";
  write(
    root,
    ".agents/keelson/checks/example-pack/tests-exist.mjs",
    returns([{ file: "src/a.ts", message: "The pack found this." }]),
  );
  write(
    root,
    LOCKFILE_PATH,
    lockfile({
      [pack]: {
        checks: [
          {
            id: "tests-exist",
            script: "checks/tests-exist.mjs",
            description: "Every module has tests.",
          },
        ],
      },
    }),
  );
  write(root, PROJECT_CHECKS_PATH, project);
  write(
    root,
    ".agents/project/checks/tests-exist.mjs",
    returns([
      { file: "src/b.ts", line: 3, message: "The project found this." },
    ]),
  );
  return root;
}

const PROJECT_CHECKS = json([
  {
    // The same id as the pack's check: ids are unique within one file only.
    id: "tests-exist",
    script: "checks/tests-exist.mjs",
    description: "Every service has a test file.",
  },
  {
    id: "gone",
    script: "checks/gone.mjs",
    description: "A check whose script is missing.",
  },
]);

describe("the runner's checks run the project's own checks (ADR 0065)", () => {
  it("reports their findings after the packs', under project", async (t) => {
    const root = checksRepository(PROJECT_CHECKS);
    const result = await runChecks({ root, staged: false, env: process.env });
    assert.equal(result.kind, "report");
    const report = (result as { report: ChecksReport }).report;
    assert.equal(report.checks, 3);
    assert.deepEqual(
      report.findings.map((finding) => [
        finding.pack,
        finding.check,
        finding.file,
        finding.failure,
      ]),
      [
        ["acme/example-pack", "tests-exist", "src/a.ts", undefined],
        ["project", "tests-exist", "src/b.ts", undefined],
        ["project", "gone", ".agents/project/checks/gone.mjs", "missing"],
      ],
    );
    const keelson = await run(root, ["checks"]);
    assert.equal(keelson.code, 1);
    const runner = spawnRunner(root, ["checks"]);
    t.assert.snapshot(keelson.out);
    assert.equal(runner.status, 1);
  });

  it("runs no check and exits 1 with one line when checks.json is not valid", async (t) => {
    const root = checksRepository(json([{ id: "tests-exist" }]));
    const keelson = await run(root, ["checks"]);
    assert.equal(keelson.code, 1);
    assert.equal(keelson.out, "");
    assert.equal(keelson.err.split("\n").length, 2);
    t.assert.snapshot(keelson.err);
  });

  it("runs the project's checks with no pack installed", async () => {
    const root = checksRepository(PROJECT_CHECKS);
    write(root, LOCKFILE_PATH, lockfile({}));
    unlinkSync(
      join(root, ".agents/keelson/checks/example-pack/tests-exist.mjs"),
    );
    const result = await runChecks({ root, staged: false, env: process.env });
    assert.equal(
      result.kind === "report" ? result.report.checks : undefined,
      2,
    );
  });
});

describe("a project file that cannot be read (ADR 0065)", () => {
  it("counts as not valid in the hook, checks and verify", async () => {
    const root = hookRepository(PROJECT_HOOKS);
    rmSync(join(root, PROJECT_HOOKS_PATH));
    mkdirSync(join(root, PROJECT_HOOKS_PATH));
    mkdirSync(join(root, PROJECT_CHECKS_PATH), { recursive: true });
    const reply = JSON.parse(
      (await hook(root, "claude-code", "before-shell-command")).stdout,
    ) as {
      hookSpecificOutput: { permissionDecisionReason: string };
      systemMessage: string;
    };
    assert.equal(
      reply.hookSpecificOutput.permissionDecisionReason,
      "Pack says no.",
    );
    assert.match(reply.systemMessage, /hooks\.json is not valid/);
    const checked = await runChecks({ root, staged: false, env: process.env });
    assert.equal(checked.kind, "error");
    const findings = (await verify(root)).findings.filter(
      (finding) => finding.rule === "project-file-invalid",
    );
    assert.deepEqual(
      findings.map((finding) => finding.file),
      [PROJECT_HOOKS_PATH, PROJECT_CHECKS_PATH],
    );
  });
});
