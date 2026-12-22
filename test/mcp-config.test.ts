// MCP config end to end (docs/spec/adapters.md#mcp-config): a pack with two
// MCP entries, installed from the official catalog (a local bare repository
// that the catalog's URL is rewritten to), written into each agent's MCP
// file by add, update, remove and sync alike, recorded in the lockfile, and
// checked by verify.

import assert from "node:assert/strict";
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import type { McpEntry } from "../src/formats/manifest.ts";
import { mcpKey, readMcpEntry } from "../src/formats/mcp-entries.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  release,
  released,
  rulePack,
  servedEnv,
  type SourceRepository,
} from "./git-helpers.ts";
import { PROJECT_MCP_PATH } from "../src/formats/project-files.ts";
import {
  copyRepo,
  editJson,
  installed,
  run,
  setup,
  spawnRunner,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";
const PACK = "official/mcp-pack";
const SERVERS: readonly McpEntry[] = [
  {
    name: "docs-server",
    command: "node",
    args: ["node_modules/docs-server/cli.js", "--stdio"],
  },
  {
    name: "search-server",
    command: "node",
    args: ["node_modules/search-server/index.js"],
    env: ["SEARCH_API_KEY", "SEARCH_HOME"],
  },
];

/** A Codex config of the project's own, with a server keelson did not write. */
const CODEX_CONFIG = [
  "# Project settings for Codex.",
  'model = "example-model"',
  "",
  "[profiles.review]",
  'approval_policy = "on-request" # ask first',
  "",
  "[mcp_servers.own-server]",
  'command = "own"',
  'args = ["--port", "4000"]',
  "",
].join("\n");

let official: SourceRepository;
let env: Record<string, string>;

function configFor(agents: readonly string[]): string {
  return `${JSON.stringify({ schema: 1, agents, sources: { official: OFFICIAL_URL } }, null, 2)}\n`;
}

/** A repository using `agents`, with `files` written before anything else. */
function consumer(
  agents: readonly string[],
  files: Record<string, string> = {},
): string {
  return setup({ [CONFIG_PATH]: configFor(agents), ...files });
}

async function keelson(
  repo: string,
  args: readonly string[],
): Promise<{ code: number; out: string; err: string }> {
  return run(repo, args, { io: { env } });
}

async function add(repo: string, pack = PACK): Promise<void> {
  const result = await keelson(repo, ["add", "--yes", pack]);
  assert.equal(result.code, 0, result.err);
}

async function sync(repo: string): Promise<string> {
  const result = await keelson(repo, ["sync", "--yes"]);
  assert.equal(result.code, 0, result.err);
  return result.out;
}

async function verify(repo: string): Promise<VerifyReport> {
  const result = await keelson(repo, ["verify", "--json"]);
  return JSON.parse(result.out) as VerifyReport;
}

/** Asserts that keelson verify and the runner's verify pass. */
async function passes(repo: string): Promise<void> {
  assert.deepEqual((await verify(repo)).findings, []);
  const runner = spawnRunner(repo, ["verify"]);
  assert.equal(runner.status, 0, runner.stdout + runner.stderr);
}

function setAgents(repo: string, agents: readonly string[]): void {
  editJson(repo, CONFIG_PATH, (config) => {
    config.agents = agents;
  });
}

function lockfile(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

/** The MCP files in the repository that `paths` names, with their text. */
function mcpTexts(
  repo: string,
  paths: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    paths
      .filter((path) => existsSync(join(repo, path)))
      .map((path) => [path, text(repo, path)]),
  );
}

const ALL_MCP_FILES = [
  ".mcp.json",
  ".codex/config.toml",
  ".cursor/mcp.json",
  ".grok/config.toml",
  "opencode.json",
  "opencode.jsonc",
];

/** The `adapters` keys of MCP entries in the repository's lockfile. */
function mcpKeys(repo: string): string[] {
  return Object.keys(lockfile(repo).adapters ?? {}).filter((key) =>
    key.includes("#mcp/"),
  );
}

before(() => {
  official = released(rulePack("mcp-pack", { mcp: SERVERS }));
  env = servedEnv({ [OFFICIAL_URL]: official });
});

describe("MCP config for each agent", () => {
  const combinations: [
    agents: string[],
    files: Record<string, string>,
    written: string[],
  ][] = [
    [["claude-code"], {}, [".mcp.json"]],
    [["copilot"], {}, [".mcp.json"]],
    [["claude-code", "copilot"], {}, [".mcp.json"]],
    [["codex"], { ".codex/config.toml": CODEX_CONFIG }, [".codex/config.toml"]],
    [["cursor"], {}, [".cursor/mcp.json"]],
    [["cursor-terminal-ui"], {}, [".grok/config.toml"]],
    [["cursor-terminal-ui", "claude-code"], {}, [".mcp.json"]],
    [["cursor", "cursor-terminal-ui"], {}, [".cursor/mcp.json"]],
    [["opencode"], {}, ["opencode.json"]],
  ];
  for (const [agents, files, written] of combinations) {
    it(`writes ${written.join(", ")} for [${agents.join(", ")}], and verify passes`, async (t) => {
      const repo = consumer(agents, files);
      await add(repo);
      const texts = mcpTexts(repo, ALL_MCP_FILES);
      assert.deepEqual(Object.keys(texts), written);
      t.assert.snapshot(texts);
      assert.deepEqual(
        mcpKeys(repo),
        written.flatMap((path) => {
          const keys = path.endsWith(".toml")
            ? ["mcp_servers"]
            : path === "opencode.json"
              ? ["mcp", "servers"]
              : ["mcpServers"];
          return SERVERS.map((server) =>
            mcpKey({ path, keys, name: server.name }),
          );
        }),
      );
      await passes(repo);
    });
  }

  it("adds Codex's tables after the project's own, keeping every byte of them", async () => {
    const repo = consumer(["codex"], { ".codex/config.toml": CODEX_CONFIG });
    await add(repo);
    const written = text(repo, ".codex/config.toml");
    assert.ok(written.startsWith(`${CODEX_CONFIG}\n[mcp_servers.docs-server]`));
  });

  it("records the pack's entries as they are, and each entry's hash", async () => {
    const repo = consumer(["claude-code"]);
    await add(repo);
    const lock = lockfile(repo);
    assert.deepEqual(lock.packs[PACK]?.mcp, SERVERS);
    const file = text(repo, ".mcp.json");
    for (const server of SERVERS) {
      const place = {
        path: ".mcp.json",
        keys: ["mcpServers"],
        name: server.name,
      };
      const read = readMcpEntry(place, file);
      assert.equal(read.state, "found");
      assert.equal(
        lock.adapters?.[mcpKey(place)],
        (read as { hash: string }).hash,
      );
    }
  });

  it("names Cursor's terminal UI when it must read the servers from two files", async (t) => {
    const repo = consumer([]);
    await add(repo);
    setAgents(repo, ["claude-code", "cursor", "cursor-terminal-ui"]);
    const out = await sync(repo);
    assert.deepEqual(Object.keys(mcpTexts(repo, ALL_MCP_FILES)), [
      ".mcp.json",
      ".cursor/mcp.json",
    ]);
    t.assert.snapshot(
      out.split("\n").filter((line) => line.startsWith("Note:")),
    );
  });

  it("writes entries from a local folder's pack after its yes", async () => {
    const repo = await installed(["dev/helper-pack"]);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    const servers = JSON.parse(text(repo, ".mcp.json")) as {
      mcpServers: Record<string, unknown>;
    };
    assert.deepEqual(Object.keys(servers.mcpServers), ["example-server"]);
  });
});

describe("OpenCode's two file names (C47)", () => {
  const plain = `${JSON.stringify({ theme: "dark" }, null, 2)}\n`;

  it("edits an existing opencode.jsonc that is plain JSON", async () => {
    const repo = consumer(["opencode"], { "opencode.jsonc": plain });
    await add(repo);
    assert.equal(existsSync(join(repo, "opencode.json")), false);
    const value = JSON.parse(text(repo, "opencode.jsonc")) as Record<
      string,
      unknown
    >;
    assert.deepEqual(Object.keys(value), ["theme", "mcp"]);
    await passes(repo);
  });

  it("writes opencode.json when both exist, and leaves opencode.jsonc alone", async () => {
    const commented = '{\n  // ours\n  "theme": "dark",\n}\n';
    const repo = consumer(["opencode"], {
      "opencode.json": plain,
      "opencode.jsonc": commented,
    });
    await add(repo);
    assert.equal(text(repo, "opencode.jsonc"), commented);
    assert.ok(text(repo, "opencode.json").includes('"search-server"'));
  });

  it("refuses an opencode.jsonc with comments, saying how to fix it, and writes nothing", async (t) => {
    const repo = consumer(["opencode"], {
      "opencode.jsonc": '{\n  // ours\n  "theme": "dark"\n}\n',
    });
    const before = tree(repo);
    const result = await keelson(repo, ["add", "--yes", PACK]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.err);
  });
});

describe("keeping the rest of a config file", () => {
  it("keeps every other key of a JSON file in its order, laid out with two spaces (C48)", async () => {
    const own =
      '{"$schema": "https://example.com/s.json", "mcpServers": {"own": {"command": "own"}}, "z": 1}';
    const repo = consumer(["claude-code"], { ".mcp.json": own });
    await add(repo);
    const value = JSON.parse(text(repo, ".mcp.json")) as {
      mcpServers: Record<string, unknown>;
    };
    assert.deepEqual(Object.keys(value), ["$schema", "mcpServers", "z"]);
    assert.deepEqual(Object.keys(value.mcpServers), [
      "own",
      "docs-server",
      "search-server",
    ]);
    await keelson(repo, ["remove", "--yes", PACK]);
    assert.equal(
      text(repo, ".mcp.json"),
      `${JSON.stringify(JSON.parse(own), null, 2)}\n`,
    );
  });

  it("refuses a server of the same name keelson did not write, naming it, and writes nothing", async (t) => {
    const errors: string[] = [];
    for (const [agents, files] of [
      [
        ["codex"],
        {
          ".codex/config.toml": `${CODEX_CONFIG}\n[mcp_servers.search-server]\ncommand = "mine"\n`,
        },
      ],
      [
        ["claude-code"],
        {
          ".mcp.json": '{"mcpServers": {"docs-server": {"command": "mine"}}}\n',
        },
      ],
    ] as const) {
      const repo = consumer(agents, files);
      const before = tree(repo);
      const result = await keelson(repo, ["add", "--yes", PACK]);
      assert.equal(result.code, 1);
      assert.deepEqual(tree(repo), before);
      errors.push(result.err);
    }
    t.assert.snapshot(errors);
  });

  it("refuses a file it cannot read or add to, and writes nothing", async (t) => {
    const cases: [agents: string[], files: Record<string, string>][] = [
      [["claude-code"], { ".mcp.json": "{ not json" }],
      [["claude-code"], { ".mcp.json": "[]\n" }],
      [["claude-code"], { ".mcp.json": '{"mcpServers": []}\n' }],
      [["codex"], { ".codex/config.toml": "[mcp_servers\n" }],
      [["codex"], { ".codex/config.toml": "mcp_servers = {}\n" }],
    ];
    const errors: string[] = [];
    for (const [agents, files] of cases) {
      const repo = consumer(agents, files);
      const before = tree(repo);
      const result = await keelson(repo, ["add", "--yes", PACK]);
      assert.equal(result.code, 1);
      assert.deepEqual(tree(repo), before);
      errors.push(result.err);
    }
    t.assert.snapshot(errors);
  });

  it("refuses two installed packs with a server of the same name", async (t) => {
    release(official, rulePack("other-pack", { mcp: [SERVERS[0]] }));
    const repo = consumer(["claude-code"]);
    await add(repo);
    const before = tree(repo);
    const result = await keelson(repo, ["add", "--yes", "official/other-pack"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.err);
  });
});

describe("verify and sync on keelson's entries", () => {
  let prepared = "";
  before(async () => {
    prepared = consumer(["claude-code", "codex"], {
      ".codex/config.toml": CODEX_CONFIG,
    });
    await add(prepared);
  });

  /** The project's own content of `path`, which every sync must keep. */
  const own = (path: string, content: string): unknown => {
    if (path.endsWith(".toml")) return content.slice(0, CODEX_CONFIG.length);
    const value = JSON.parse(content) as {
      mcpServers: Record<string, unknown>;
    };
    const names = new Set(SERVERS.map((server) => server.name));
    return {
      ...value,
      mcpServers: Object.fromEntries(
        Object.entries(value.mcpServers).filter(([name]) => !names.has(name)),
      ),
    };
  };

  const edits: [
    label: string,
    path: string,
    change: (current: string) => string | undefined,
    findings: string[],
  ][] = [
    [
      "a hand-edited JSON entry",
      ".mcp.json",
      (current) => current.replace("--stdio", "--http"),
      ["mcp-entry-edited"],
    ],
    [
      "a deleted JSON entry",
      ".mcp.json",
      (current) => {
        const value = JSON.parse(current) as {
          mcpServers: Record<string, unknown>;
        };
        delete value.mcpServers["docs-server"];
        return `${JSON.stringify(value, null, 2)}\n`;
      },
      ["mcp-entry-missing"],
    ],
    [
      "a hand-edited TOML table",
      ".codex/config.toml",
      (current) =>
        current.replace('env_vars = ["SEARCH_API_KEY", ', "env_vars = ["),
      ["mcp-entry-edited"],
    ],
    [
      "a deleted TOML table",
      ".codex/config.toml",
      (current) =>
        current.replace(/\n\[mcp_servers\.docs-server\]\n(?:.+\n)+/, ""),
      ["mcp-entry-missing"],
    ],
    [
      "a deleted file",
      ".mcp.json",
      () => undefined,
      ["mcp-entry-missing", "mcp-entry-missing"],
    ],
  ];
  for (const [label, path, change, findings] of edits) {
    it(`fails on ${label}, and sync restores it and keeps the rest`, async () => {
      const repo = copyRepo(prepared);
      const original = text(repo, path);
      const changed = change(original);
      assert.notEqual(changed, original);
      if (changed === undefined) unlinkSync(join(repo, path));
      else write(repo, path, changed);

      assert.deepEqual(
        (await verify(repo)).findings.map((f) => [f.rule, f.file]),
        findings.map((rule) => [rule, path]),
      );
      const runner = spawnRunner(repo, ["verify"]);
      assert.equal(runner.status, 1);
      for (const rule of findings)
        assert.ok(runner.stdout.includes(`${path}  error  ${rule}`));

      await sync(repo);
      await passes(repo);
      const restored = text(repo, path);
      assert.deepEqual(own(path, restored), own(path, original));
      // An entry edited in place is written again in its place.
      if (findings[0] === "mcp-entry-edited") assert.equal(restored, original);
    });
  }

  it("takes out what was added under keelson's TOML entry elsewhere in the file", async () => {
    const repo = copyRepo(prepared);
    const original = text(repo, ".codex/config.toml");
    write(
      repo,
      ".codex/config.toml",
      `${original}\n[mcp_servers.docs-server.env]\nEXTRA = "1"\n`,
    );
    assert.deepEqual(
      (await verify(repo)).findings.map((f) => f.rule),
      ["mcp-entry-edited"],
    );
    await sync(repo);
    assert.equal(text(repo, ".codex/config.toml"), original);
  });

  it("keeps the project's own lines when it rewrites an edited TOML table", async () => {
    const repo = copyRepo(prepared);
    const original = text(repo, ".codex/config.toml");
    write(
      repo,
      ".codex/config.toml",
      `${original.replace('command = "node"', 'command = "deno"')}\n[profiles.fast]\neffort = "low"\n`,
    );
    await sync(repo);
    assert.equal(
      text(repo, ".codex/config.toml"),
      `${original}\n[profiles.fast]\neffort = "low"\n`,
    );
    await passes(repo);
  });
});

describe("add, update, remove and sync write the same MCP config", () => {
  it("add writes what sync writes", async () => {
    const agents = ["claude-code", "codex", "cursor", "opencode"];
    const byAdd = consumer(agents);
    await add(byAdd);
    const bySync = consumer([]);
    await add(bySync);
    setAgents(bySync, agents);
    await sync(bySync);
    assert.deepEqual(
      mcpTexts(bySync, ALL_MCP_FILES),
      mcpTexts(byAdd, ALL_MCP_FILES),
    );
    assert.deepEqual(lockfile(bySync).adapters, lockfile(byAdd).adapters);
  });

  it("update rewrites the entries that changed, and sync then has nothing to change", async () => {
    const source = released(rulePack("mcp-pack", { mcp: SERVERS }));
    const served = servedEnv({ [OFFICIAL_URL]: source });
    const repo = consumer(["claude-code", "codex"], {
      ".codex/config.toml": CODEX_CONFIG,
    });
    assert.equal(
      (await run(repo, ["add", "--yes", PACK], { io: { env: served } })).code,
      0,
    );
    release(
      source,
      rulePack("mcp-pack", {
        version: "1.1.0",
        mcp: [{ ...SERVERS[1], args: ["node_modules/search-server/v2.js"] }],
      }),
    );
    const updated = await run(repo, ["update", "--yes", PACK], {
      io: { env: served },
    });
    assert.equal(updated.code, 0, updated.err);
    assert.deepEqual(lockfile(repo).packs[PACK]?.mcp, [
      { ...SERVERS[1], args: ["node_modules/search-server/v2.js"] },
    ]);
    const json = JSON.parse(text(repo, ".mcp.json")) as {
      mcpServers: Record<string, { args: string[] }>;
    };
    assert.deepEqual(Object.keys(json.mcpServers), ["search-server"]);
    assert.ok(text(repo, ".codex/config.toml").startsWith(CODEX_CONFIG));
    assert.ok(!text(repo, ".codex/config.toml").includes("docs-server"));
    assert.match(await sync(repo), /^Nothing to change\./);
    await passes(repo);
  });

  it("remove takes keelson's entries out, deletes a file it emptied and keeps the rest", async () => {
    const repo = consumer(["claude-code", "codex"], {
      ".codex/config.toml": CODEX_CONFIG,
    });
    await add(repo);
    const result = await keelson(repo, ["remove", "--yes", PACK]);
    assert.equal(result.code, 0, result.err);
    assert.equal(existsSync(join(repo, ".mcp.json")), false);
    assert.equal(text(repo, ".codex/config.toml"), CODEX_CONFIG);
    assert.deepEqual(mcpKeys(repo), []);
    assert.match(await sync(repo), /^Nothing to change\./);
    await passes(repo);
  });

  it("add installs a pack whose server the project's MCP file also names, and remove leaves the project's entry (ADR 0106)", async () => {
    const own: McpEntry = { name: "docs-server", command: "own-docs" };
    const repo = consumer(["claude-code"], {
      [PROJECT_MCP_PATH]: `${JSON.stringify([own])}\n`,
    });
    const command = (): unknown =>
      (
        JSON.parse(text(repo, ".mcp.json")) as {
          mcpServers: Record<string, { command: string }>;
        }
      ).mcpServers["docs-server"]?.command;

    await add(repo);
    assert.equal(command(), "own-docs");
    assert.deepEqual(mcpKeys(repo), [
      ".mcp.json#mcp/mcpServers/docs-server",
      ".mcp.json#mcp/mcpServers/search-server",
    ]);
    await passes(repo);

    const result = await keelson(repo, ["remove", "--yes", PACK]);
    assert.equal(result.code, 0, result.err);
    assert.equal(command(), "own-docs");
    assert.deepEqual(mcpKeys(repo), [".mcp.json#mcp/mcpServers/docs-server"]);
    await passes(repo);
  });

  it("sync takes an agent's entries out when the agent goes, deleting the folder it emptied", async () => {
    const repo = consumer(["cursor"]);
    await add(repo);
    setAgents(repo, []);
    await sync(repo);
    assert.equal(existsSync(join(repo, ".cursor")), false);
    assert.deepEqual(mcpKeys(repo), []);
  });
});
