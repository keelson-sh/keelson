import assert from "node:assert/strict";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { MARKDOWN_MARKERS } from "../src/formats/entry-block.ts";
import { FACTS_PATH } from "../src/formats/facts.ts";
import { hashBlock } from "../src/formats/keelson-block.ts";
import {
  mcpKey,
  readMcpEntry,
  type McpPlace,
} from "../src/formats/mcp-entries.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../src/formats/keelson-files.ts";
import type { RunnerIo } from "../src/runner/program.ts";
import {
  HOOK_WARNINGS_FILE,
  recordHookMismatch,
} from "../src/runner/hook-warnings.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  installFromLocalFolder,
  root,
  run,
  spawnRunner,
  text,
  write,
} from "./repo-helpers.ts";

/** A released source's URL, standing in for one until git sources exist. */
const GIT_SOURCE = "https://git.example.com/acme/packs.git";
const SKILL = ".agents/skills/example-skill/SKILL.md";
const RULE = ".agents/rules/example-rule.md";
const END = "# keelson:end";

function editJson(
  repo: string,
  path: string,
  change: (value: Record<string, unknown>) => void,
): void {
  const value = JSON.parse(text(repo, path)) as Record<string, unknown>;
  change(value);
  writeFileSync(join(repo, path), `${JSON.stringify(value, null, 2)}\n`);
}

/** Names the `dev` source by a git URL, as if the pack came from a release. */
function release(repo: string): void {
  editJson(repo, CONFIG_PATH, (config) => {
    config.sources = { dev: GIT_SOURCE };
  });
}

/**
 * Writes AGENTS.md with project text around a keelson block, records the
 * block's hash in the lockfile, then writes the file as `edit` changes it.
 */
function withAgentsBlock(repo: string, edit: (text: string) => string): void {
  const agents = `# Shop\n\n${MARKDOWN_MARKERS.begin}\nOurs.\n${MARKDOWN_MARKERS.end}\n\nMore.\n`;
  editJson(repo, LOCKFILE_PATH, (lock) => {
    lock.adapters = {
      ...(lock.adapters as object),
      "AGENTS.md#keelson": hashBlock("AGENTS.md", agents, MARKDOWN_MARKERS),
    };
  });
  write(repo, "AGENTS.md", edit(agents));
}

const JSON_ENTRY: McpPlace = {
  path: ".mcp.json",
  keys: ["mcpServers"],
  name: "example-server",
};
const TOML_ENTRY: McpPlace = {
  path: ".codex/config.toml",
  keys: ["mcp_servers"],
  name: "example-server",
};
const MCP_JSON = `${JSON.stringify(
  {
    mcpServers: {
      own: { command: "own-server" },
      "example-server": {
        command: "node",
        args: ["cli.js"],
        env: { HOME_DIR: "${HOME_DIR}" },
      },
    },
    other: true,
  },
  null,
  2,
)}\n`;
const CODEX_TOML = [
  'model = "example"',
  "",
  "[mcp_servers.example-server]",
  'command = "node"',
  'args = ["cli.js"]',
  'env_vars = ["HOME_DIR"]',
  "",
  "[mcp_servers.own]",
  'command = "own-server"',
  "",
].join("\n");

/**
 * Writes `.mcp.json` and `.codex/config.toml`, each with an MCP entry
 * keelson wrote and settings of the project's own, records the entries'
 * hashes in the lockfile, then lets `edit` change the files.
 */
function withMcpEntries(repo: string, edit: (repo: string) => void): void {
  write(repo, JSON_ENTRY.path, MCP_JSON);
  write(repo, TOML_ENTRY.path, CODEX_TOML);
  editJson(repo, LOCKFILE_PATH, (lock) => {
    const hashes: Record<string, string> = {};
    for (const [place, content] of [
      [JSON_ENTRY, MCP_JSON],
      [TOML_ENTRY, CODEX_TOML],
    ] as const) {
      const read = readMcpEntry(place, content);
      assert.equal(read.state, "found");
      hashes[mcpKey(place)] = (read as { hash: string }).hash;
    }
    lock.adapters = { ...(lock.adapters as object), ...hashes };
  });
  edit(repo);
}

function report(out: string): VerifyReport {
  return JSON.parse(out) as VerifyReport;
}

async function verify(
  repo: string,
): Promise<{ code: number; out: string; report: VerifyReport }> {
  const textRun = await run(repo, ["verify"]);
  const jsonRun = await run(repo, ["verify", "--json"]);
  assert.equal(textRun.err, "");
  assert.equal(jsonRun.code, textRun.code);
  return { code: textRun.code, out: textRun.out, report: report(jsonRun.out) };
}

/** Every text file keelson wrote under `repo`, with CRLF line endings. */
function toCrlf(repo: string, paths: readonly string[]): void {
  for (const path of paths) {
    const lf = text(repo, path).replace(/\r\n/g, "\n");
    writeFileSync(join(repo, path), lf.replace(/\n/g, "\r\n"));
  }
}

describe("keelson verify", () => {
  /** Installed with `source add` and `add` from a local folder. */
  let local = "";
  /** The same repository, its source named by a git URL. */
  let released = "";
  before(async () => {
    local = await installFromLocalFolder();
    released = copyRepo(local);
    release(released);
  });

  it("fails a repository installed from a local folder with that finding only", async (t) => {
    const result = await verify(local);
    assert.equal(result.code, 1);
    assert.deepEqual(
      result.report.findings.map((f) => [f.rule, f.pack, f.file]),
      [["source-local-folder", "dev/example-pack", LOCKFILE_PATH]],
    );
    t.assert.snapshot(result.out);
  });

  it("passes once the source is a released one", async (t) => {
    const result = await verify(released);
    assert.equal(result.code, 0, result.out);
    assert.deepEqual(result.report.findings, []);
    t.assert.snapshot(result.out);
  });

  const failures: [
    label: string,
    change: (repo: string) => void,
    rule: string,
    file: string,
  ][] = [
    [
      "an edited pack file",
      (repo) => {
        write(repo, SKILL, `${text(repo, SKILL)}One more line.\n`);
      },
      "pack-file-edited",
      SKILL,
    ],
    [
      "a missing pack file",
      (repo) => {
        unlinkSync(join(repo, RULE));
      },
      "pack-file-missing",
      RULE,
    ],
    [
      "a file added in a pack's skill folder",
      (repo) => {
        write(repo, ".agents/skills/example-skill/notes.md", "Ours.\n");
      },
      "pack-file-added",
      ".agents/skills/example-skill/notes.md",
    ],
    [
      "an edited runner",
      (repo) => {
        write(repo, RUNNER_PATH, `${text(repo, RUNNER_PATH)}// edited\n`);
      },
      "generated-file-edited",
      RUNNER_PATH,
    ],
    [
      "a missing runner",
      (repo) => {
        unlinkSync(join(repo, RUNNER_PATH));
      },
      "generated-file-missing",
      RUNNER_PATH,
    ],
    [
      "an edited .gitattributes block",
      (repo) => {
        const edited = text(repo, ".gitattributes").replace(
          `${RULE} text eol=lf`,
          `${RULE} -text`,
        );
        write(repo, ".gitattributes", edited);
      },
      "block-edited",
      ".gitattributes",
    ],
    [
      "a deleted block marker",
      (repo) => {
        write(
          repo,
          ".gitattributes",
          text(repo, ".gitattributes").replace(`${END}\n`, ""),
        );
      },
      "block-missing",
      ".gitattributes",
    ],
    [
      "a missing .gitattributes",
      (repo) => {
        unlinkSync(join(repo, ".gitattributes"));
      },
      "block-missing",
      ".gitattributes",
    ],
    [
      "a hand edit inside the AGENTS.md block",
      (repo) => {
        withAgentsBlock(repo, (agents) => agents.replace("Ours.", "Mine."));
      },
      "block-edited",
      "AGENTS.md",
    ],
    [
      "a removed AGENTS.md block marker",
      (repo) => {
        withAgentsBlock(repo, (agents) =>
          agents.replace(MARKDOWN_MARKERS.end, ""),
        );
      },
      "block-missing",
      "AGENTS.md",
    ],
    [
      "a hand-edited MCP entry in a JSON config",
      (repo) => {
        withMcpEntries(repo, () => {
          editJson(repo, JSON_ENTRY.path, (config) => {
            const servers = config.mcpServers as Record<string, object>;
            servers["example-server"] = {
              ...servers["example-server"],
              args: ["other.js"],
            };
          });
        });
      },
      "mcp-entry-edited",
      JSON_ENTRY.path,
    ],
    [
      "a deleted MCP entry in a JSON config",
      (repo) => {
        withMcpEntries(repo, () => {
          editJson(repo, JSON_ENTRY.path, (config) => {
            delete (config.mcpServers as Record<string, object>)[
              "example-server"
            ];
          });
        });
      },
      "mcp-entry-missing",
      JSON_ENTRY.path,
    ],
    [
      "a JSON config that is no longer plain JSON",
      (repo) => {
        withMcpEntries(repo, () => {
          write(repo, JSON_ENTRY.path, `// ours\n${MCP_JSON}`);
        });
      },
      "mcp-entry-missing",
      JSON_ENTRY.path,
    ],
    [
      "a missing JSON config",
      (repo) => {
        withMcpEntries(repo, () => {
          unlinkSync(join(repo, JSON_ENTRY.path));
        });
      },
      "mcp-entry-missing",
      JSON_ENTRY.path,
    ],
    [
      "a hand-edited MCP table in a TOML config",
      (repo) => {
        withMcpEntries(repo, () => {
          write(
            repo,
            TOML_ENTRY.path,
            CODEX_TOML.replace('env_vars = ["HOME_DIR"]', "env_vars = []"),
          );
        });
      },
      "mcp-entry-edited",
      TOML_ENTRY.path,
    ],
    [
      "a deleted MCP table in a TOML config",
      (repo) => {
        withMcpEntries(repo, () => {
          write(
            repo,
            TOML_ENTRY.path,
            CODEX_TOML.replace(/\[mcp_servers\.example-server\][^[]*/, ""),
          );
        });
      },
      "mcp-entry-missing",
      TOML_ENTRY.path,
    ],
    [
      "a TOML config the reader cannot read",
      (repo) => {
        withMcpEntries(repo, () => {
          write(repo, TOML_ENTRY.path, `${CODEX_TOML}[broken\n`);
        });
      },
      "mcp-entry-missing",
      TOML_ENTRY.path,
    ],
    [
      "an adapters key verify cannot check",
      (repo) => {
        editJson(repo, LOCKFILE_PATH, (lock) => {
          lock.adapters = {
            ...(lock.adapters as object),
            ".mcp.json#mcpServers.example": "e".repeat(64),
          };
        });
      },
      "adapter-unknown",
      LOCKFILE_PATH,
    ],
    [
      "a source namespace missing from sources",
      (repo) => {
        editJson(repo, CONFIG_PATH, (config) => {
          config.sources = { other: GIT_SOURCE };
          delete config.packs;
        });
      },
      "source-not-named",
      CONFIG_PATH,
    ],
    [
      "a locked bundle from a local folder",
      (repo) => {
        editJson(repo, CONFIG_PATH, (config) => {
          config.sources = { dev: GIT_SOURCE, local: "../catalog" };
        });
        editJson(repo, LOCKFILE_PATH, (lock) => {
          lock.bundles = {
            "local/starter": { version: "1.0.0", commit: "0".repeat(40) },
          };
        });
      },
      "source-local-folder",
      LOCKFILE_PATH,
    ],
    [
      "a missing lockfile",
      (repo) => {
        unlinkSync(join(repo, LOCKFILE_PATH));
      },
      "lockfile-missing",
      LOCKFILE_PATH,
    ],
    [
      "a lockfile that is not valid",
      (repo) => {
        editJson(repo, LOCKFILE_PATH, (lock) => {
          delete lock.agentTable;
        });
      },
      "lockfile-invalid",
      LOCKFILE_PATH,
    ],
    [
      "a keelson file that is not JSON",
      (repo) => {
        write(repo, CONFIG_PATH, "{\n");
      },
      "keelson-file-invalid",
      CONFIG_PATH,
    ],
  ];
  for (const [label, change, rule, file] of failures) {
    it(`fails on ${label} and names the file`, async (t) => {
      const repo = copyRepo(released);
      change(repo);
      const result = await verify(repo);
      assert.equal(result.code, 1);
      assert.deepEqual(
        result.report.findings.map((f) => [f.rule, f.severity, f.file]),
        [[rule, "error", file]],
      );
      t.assert.snapshot(result.out);
    });
  }

  it("passes MCP entries as keelson wrote them, whatever else the files hold", async () => {
    const repo = copyRepo(released);
    withMcpEntries(repo, () => {
      editJson(repo, JSON_ENTRY.path, (config) => {
        config.more = { nested: [1, 2] };
      });
      write(
        repo,
        TOML_ENTRY.path,
        `# ours\n${CODEX_TOML}\n[profiles.fast]\neffort = 1\n`,
      );
    });
    const result = await verify(repo);
    assert.equal(result.code, 0, result.out);
  });

  it("warns on a secret-looking value in the facts file and still passes", async (t) => {
    const repo = copyRepo(released);
    const token = `ghp_${"a1".repeat(18)}`;
    write(
      repo,
      FACTS_PATH,
      `${JSON.stringify({ schema: 1, commands: { test: `GH_TOKEN=${token} npm test` } }, null, 2)}\n`,
    );
    const result = await verify(repo);
    assert.equal(result.code, 0);
    assert.deepEqual(
      result.report.findings.map((f) => [f.rule, f.severity, f.line]),
      [["facts-secret", "warning", 4]],
    );
    t.assert.snapshot(result.out);
  });

  it("lists the hook payload mismatches recorded in the git folder as warnings, and still passes (ADR 0058)", async (t) => {
    const repo = copyRepo(released);
    mkdirSync(join(repo, ".git"));
    for (const agent of ["codex", "claude-code"]) {
      recordHookMismatch(repo, {
        agent,
        event: "before-shell-command",
        missing: "the command at tool_input.command",
        time: "2026-12-16T10:00:00.000Z",
      });
    }
    const result = await verify(repo);
    assert.equal(result.code, 0);
    assert.deepEqual(
      result.report.findings.map((f) => [f.rule, f.severity, f.file]),
      [
        ["hook-payload-mismatch", "warning", `.git/${HOOK_WARNINGS_FILE}`],
        ["hook-payload-mismatch", "warning", `.git/${HOOK_WARNINGS_FILE}`],
      ],
    );
    assert.equal(result.report.warnings, 2);
    t.assert.snapshot(result.out);

    write(repo, `.git/${HOOK_WARNINGS_FILE}`, "not json");
    const unreadable = await verify(repo);
    assert.equal(unreadable.code, 0);
    assert.deepEqual(
      unreadable.report.findings.map((f) => [f.rule, f.severity]),
      [["hook-warnings-unreadable", "warning"]],
    );
    t.assert.snapshot(unreadable.out);
  });

  it("passes with keelson's text files checked out with CRLF", async () => {
    const repo = copyRepo(released);
    const lock = JSON.parse(text(repo, LOCKFILE_PATH)) as {
      packs: Record<string, { files: Record<string, string> }>;
    };
    const packFiles = Object.values(lock.packs).flatMap((pack) =>
      Object.keys(pack.files),
    );
    toCrlf(repo, [
      ...packFiles,
      RUNNER_PATH,
      ".gitattributes",
      LOCKFILE_PATH,
      CONFIG_PATH,
    ]);
    assert.match(text(repo, SKILL), /\r\n/);
    const result = await verify(repo);
    assert.equal(result.code, 0, result.out);

    const runner = spawnRunner(repo, ["verify"]);
    assert.equal(runner.status, 0, runner.stdout + runner.stderr);
  });

  it("exits 2 when given arguments", async () => {
    const result = await run(released, ["verify", "extra"]);
    assert.equal(result.code, 2);
    assert.match(result.err, /^keelson verify: /);
  });
});

describe("the runner's verify", () => {
  let released = "";
  let edited = "";
  before(async () => {
    const repo = await installFromLocalFolder();
    release(repo);
    released = repo;
    edited = copyRepo(repo);
    write(edited, SKILL, "# Changed\n");
  });

  it("checks the repository that holds it, from another folder, as keelson verify does", async () => {
    for (const repo of [released, edited]) {
      for (const args of [["verify"], ["verify", "--json"]]) {
        const cli = await run(repo, args);
        const runner = spawnRunner(repo, args);
        assert.equal(runner.stderr, "");
        assert.equal(runner.stdout, cli.out);
        assert.equal(runner.status, cli.code);
      }
    }
  });

  it("is the built bundle, and the imported bundle verifies the same way", async () => {
    const bundle = join(root, "dist/runner/runner.mjs");
    assert.deepEqual(
      readFileSync(join(released, RUNNER_PATH)),
      readFileSync(bundle),
    );
    const { runRunner } = (await import(pathToFileURL(bundle).href)) as {
      runRunner: (argv: readonly string[], io: RunnerIo) => number;
    };
    for (const repo of [released, edited]) {
      const cli = await run(repo, ["verify"]);
      let out = "";
      const code = runRunner(["verify"], {
        out: (printed) => (out += printed),
        err: (printed) => assert.fail(printed),
        env: {},
        nodeVersion: process.versions.node,
        root: repo,
        cwd: repo,
        stdin: () => Promise.resolve(""),
        now: () => new Date(),
      });
      assert.equal(out, cli.out);
      assert.equal(code, cli.code);
    }
  });
});
