import assert from "node:assert/strict";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { CommandIo } from "../src/cli/command.ts";
import { main } from "../src/cli/main.ts";
import { CLI_WRITTEN_BY } from "../src/cli/version.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/**
 * A temporary folder holding `repo/`, the repository the command runs in,
 * with the given files, and `catalog/`, a copy of the fixture source, so the
 * source's path from the repository is `../catalog`.
 */
function setup(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-source-"));
  temps.push(dir);
  cpSync(join(root, "test/fixtures/source"), join(dir, "catalog"), {
    recursive: true,
  });
  const repo = join(dir, "repo");
  mkdirSync(repo);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  return repo;
}

interface Run {
  code: number;
  out: string;
  err: string;
}

async function run(
  repo: string,
  args: string[],
  overrides: Partial<CommandIo> = {},
): Promise<Run> {
  const printed = { out: "", err: "" };
  const code = await main(args, {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    terminal: false,
    env: {},
    cwd: repo,
    ask: () => Promise.reject(new Error("a test asked without an answer")),
    prompt: () =>
      Promise.reject(new Error("a test prompted without an answer")),
    select: () => Promise.reject(new Error("a test listed without an answer")),
    multiselect: () =>
      Promise.reject(new Error("a test listed without an answer")),
    ...overrides,
  });
  return { code, ...printed };
}

function configText(repo: string): string | undefined {
  const path = join(repo, CONFIG_PATH);
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

const existingConfig = `${JSON.stringify(
  {
    schema: 1,
    agents: ["claude-code"],
    sources: { official: "https://github.com/keelson-sh/keelson-catalog" },
    packs: ["official/git-guard"],
  },
  null,
  2,
)}\n`;

describe("keelson source add", () => {
  it("creates the keelson file with no agents and only that source", async (t) => {
    const repo = setup();
    const result = await run(repo, ["source", "add", "dev", "../catalog"], {
      terminal: true,
      ask: () => Promise.resolve(true),
    });
    assert.equal(result.code, 0);
    assert.equal(
      configText(repo),
      '{\n  "schema": 1,\n  "agents": [],\n  "sources": {\n    "dev": "../catalog"\n  }\n}\n',
    );
    t.assert.snapshot(result.out);
  });

  it("adds the source to an existing keelson file and keeps the rest", async () => {
    const repo = setup({ [CONFIG_PATH]: existingConfig });
    const result = await run(repo, [
      "source",
      "add",
      "--yes",
      "dev",
      "../catalog",
    ]);
    assert.equal(result.code, 0);
    assert.deepEqual(JSON.parse(configText(repo) ?? ""), {
      schema: 1,
      agents: ["claude-code"],
      sources: {
        dev: "../catalog",
        official: "https://github.com/keelson-sh/keelson-catalog",
      },
      packs: ["official/git-guard"],
    });
  });

  it("finds packs under the root keelson-source.json names", async () => {
    const repo = setup();
    const catalog = join(repo, "../nested");
    cpSync(
      join(root, "test/fixtures/source/packs"),
      join(catalog, "agents/packs"),
      {
        recursive: true,
      },
    );
    writeFileSync(
      join(catalog, "keelson-source.json"),
      '{ "schema": 1, "root": "agents" }\n',
    );
    const result = await run(repo, [
      "source",
      "add",
      "--yes",
      "dev",
      "../nested",
    ]);
    assert.equal(result.code, 0);
  });

  it("adds git URLs, official only for the official catalog's, without running git, and lists their kinds", async () => {
    const repo = setup();
    // git cannot be found here, so a command that ran it would fail.
    const env = { PATH: join(repo, "no-git") };
    for (const [name, url] of [
      ["acme", "git@git.example.com:acme/agent-packs.git"],
      ["myteam", "https://git.example.com/team/agent-packs.git"],
      ["official", "git@github.com:keelson-sh/keelson-catalog.git"],
    ] as const) {
      const result = await run(repo, ["source", "add", "--yes", name, url], {
        env,
      });
      assert.equal(result.code, 0, result.err);
    }
    const listed = await run(repo, ["source", "list", "--json"]);
    assert.deepEqual(
      (
        JSON.parse(listed.out) as { sources: { name: string; kind: string }[] }
      ).sources.map(({ name, kind }) => [name, kind]),
      [
        ["acme", "git"],
        ["myteam", "git"],
        ["official", "official"],
      ],
    );
  });

  it("changes nothing when the name already has that location", async () => {
    const repo = setup();
    await run(repo, ["source", "add", "--yes", "dev", "../catalog"]);
    const before = configText(repo);
    const result = await run(repo, ["source", "add", "dev", "../catalog/"]);
    assert.equal(result.code, 0);
    assert.equal(result.out, "Nothing to change.\n");
    assert.equal(configText(repo), before);
  });

  it("changes nothing when the name already has that URL, in another form", async () => {
    const repo = setup({ [CONFIG_PATH]: existingConfig });
    const result = await run(repo, [
      "source",
      "add",
      "official",
      "git@github.com:keelson-sh/keelson-catalog.git",
    ]);
    assert.equal(result.code, 0);
    assert.equal(result.out, "Nothing to change.\n");
    assert.equal(configText(repo), existingConfig);
  });

  it("shows the plan and writes nothing without a terminal and without --yes", async () => {
    const repo = setup();
    const result = await run(repo, ["source", "add", "dev", "../catalog"]);
    assert.equal(result.code, 1);
    assert.match(result.out, /create {2}\.agents\/keelson\/config\.json/);
    assert.match(result.err, /--yes/);
    assert.equal(configText(repo), undefined);
  });

  describe("refuses, exits 1 and writes nothing for", () => {
    const cases: [string, string[], Record<string, string>?][] = [
      ["official with a path", ["official", "../catalog"]],
      [
        "official with another URL",
        ["official", "https://github.com/acme/keelson-catalog"],
      ],
      ["a name that breaks the naming rule", ["Dev_Packs", "../catalog"]],
      ["a missing folder", ["dev", "../missing"]],
      ["a folder that is not a source", ["dev", "."]],
      ["a pack folder", ["dev", "../catalog/packs/example-pack"]],
      [
        "a source whose keelson-source.json is not valid",
        ["dev", "src"],
        { "src/keelson-source.json": '{ "schema": 1, "extra": true }\n' },
      ],
      [
        "a source with no packs/ or bundles/ where keelson-source.json says",
        ["dev", "src"],
        { "src/keelson-source.json": '{ "schema": 1, "root": "agents" }\n' },
      ],
      [
        "a name already used for another location",
        ["dev", "../catalog"],
        {
          [CONFIG_PATH]:
            '{ "schema": 1, "agents": [], "sources": { "dev": "../other" } }\n',
        },
      ],
    ];
    for (const [label, args, files] of cases) {
      it(label, async (t) => {
        const repo = setup({ "README.md": "# repo\n", ...files });
        const before = configText(repo);
        const result = await run(repo, ["source", "add", "--yes", ...args]);
        assert.equal(result.code, 1);
        assert.equal(result.out, "");
        assert.equal(configText(repo), before);
        t.assert.snapshot(result.err);
      });
    }
  });

  it("exits 2 without a name and a path", async () => {
    const result = await run(setup(), ["source", "add", "dev"]);
    assert.equal(result.code, 2);
  });
});

describe("keelson source remove", () => {
  const twoSources = `${JSON.stringify({
    schema: 1,
    agents: [],
    sources: {
      dev: "../catalog",
      official: "https://github.com/keelson-sh/keelson-catalog",
    },
  })}\n`;

  it("removes a source that nothing uses", async () => {
    const repo = setup({ [CONFIG_PATH]: twoSources });
    const result = await run(repo, ["source", "remove", "--yes", "dev"]);
    assert.equal(result.code, 0);
    assert.deepEqual(
      (JSON.parse(configText(repo) ?? "") as { sources: unknown }).sources,
      {
        official: "https://github.com/keelson-sh/keelson-catalog",
      },
    );
  });

  it("refuses a source in use and names every user", async (t) => {
    const config = {
      schema: 1,
      agents: [],
      sources: {
        dev: "../catalog",
        official: "https://github.com/keelson-sh/keelson-catalog",
      },
      bundles: { "dev/starter": { declined: ["dev/helper-pack"] } },
      packs: ["dev/example-pack", "official/git-guard"],
      pinned: { "dev/example-pack": "1.0.0" },
    };
    const lock = {
      schema: 1,
      writtenBy: CLI_WRITTEN_BY,
      agentTable: "2026-12-15",
      packs: {
        "dev/adapted-pack": {
          version: "0.3.0",
          commit: "0".repeat(40),
          hash: "5".repeat(64),
          files: {},
        },
      },
      bundles: { "dev/starter": { version: "1.0.0", commit: "0".repeat(40) } },
    };
    const repo = setup({
      [CONFIG_PATH]: JSON.stringify(config),
      [LOCKFILE_PATH]: JSON.stringify(lock),
    });
    const before = configText(repo);
    const result = await run(repo, ["source", "remove", "--yes", "dev"]);
    assert.equal(result.code, 1);
    assert.equal(configText(repo), before);
    t.assert.snapshot(result.err);
  });

  it("refuses a name that is not a source", async () => {
    const repo = setup({ [CONFIG_PATH]: twoSources });
    const result = await run(repo, ["source", "remove", "--yes", "acme"]);
    assert.equal(result.code, 1);
    assert.equal(configText(repo), twoSources);
  });

  it("exits 2 without one name", async () => {
    const result = await run(setup(), ["source", "remove"]);
    assert.equal(result.code, 2);
  });
});

describe("keelson source list", () => {
  const config = `${JSON.stringify({
    schema: 1,
    agents: [],
    sources: {
      official: "https://github.com/keelson-sh/keelson-catalog",
      acme: "git@git.example.com:acme/agent-packs.git",
      dev: "../catalog",
    },
  })}\n`;

  it("prints each source's name, location and kind", async (t) => {
    const result = await run(setup({ [CONFIG_PATH]: config }), [
      "source",
      "list",
    ]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
  });

  it("prints the sources as data with --json", async (t) => {
    const result = await run(setup({ [CONFIG_PATH]: config }), [
      "source",
      "list",
      "--json",
    ]);
    assert.equal(result.code, 0);
    const data = JSON.parse(result.out) as {
      sources: { name: string; kind: string }[];
    };
    assert.deepEqual(
      data.sources.map((s) => [s.name, s.kind]),
      [
        ["acme", "git"],
        ["dev", "local"],
        ["official", "official"],
      ],
    );
    t.assert.snapshot(result.out);
  });

  it("says there are none without a keelson file", async () => {
    const result = await run(setup(), ["source", "list"]);
    assert.equal(result.code, 0);
    assert.equal(result.out, "No sources.\n");
  });

  it("exits 2 with an argument", async () => {
    const result = await run(setup(), ["source", "list", "extra"]);
    assert.equal(result.code, 2);
  });
});
