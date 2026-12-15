import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { FACTS_PATH } from "../src/formats/facts.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../src/formats/keelson-files.ts";
import type { RunnerIo } from "../src/runner/program.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import { root, run, setup, text, write } from "./repo-helpers.ts";

/** A released source's URL, standing in for one until git sources exist. */
const GIT_SOURCE = "https://git.example.com/acme/packs.git";
const SKILL = ".agents/skills/example-skill/SKILL.md";
const RULE = ".agents/rules/example-rule.md";
const END = "# keelson:end";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/** A copy of `repo` in a new temporary folder. */
function copy(repo: string): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-verify-"));
  temps.push(dir);
  cpSync(repo, join(dir, "repo"), { recursive: true });
  return join(dir, "repo");
}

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
 * A repository with the fixture source added as `dev` by `source add`, and
 * example-pack added from it with `add --yes`: installed from a local folder.
 */
async function installFromLocalFolder(): Promise<string> {
  const repo = setup();
  for (const args of [
    ["source", "add", "--yes", "dev", "../catalog"],
    ["add", "--yes", "dev/example-pack"],
  ]) {
    const result = await run(repo, args);
    assert.equal(result.code, 0, result.err);
  }
  return repo;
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
    released = copy(local);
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
      "an adapters key verify cannot check",
      (repo) => {
        editJson(repo, LOCKFILE_PATH, (lock) => {
          lock.adapters = {
            ...(lock.adapters as object),
            "AGENTS.md#keelson": "e".repeat(64),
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
      const repo = copy(released);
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

  it("warns on a secret-looking value in the facts file and still passes", async (t) => {
    const repo = copy(released);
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

  it("passes with keelson's text files checked out with CRLF", async () => {
    const repo = copy(released);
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

    const runner = spawnSync(
      process.execPath,
      [join(repo, RUNNER_PATH), "verify"],
      { cwd: tmpdir(), encoding: "utf8" },
    );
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
    edited = copy(repo);
    write(edited, SKILL, "# Changed\n");
  });

  it("checks the repository that holds it, from another folder, as keelson verify does", async () => {
    for (const repo of [released, edited]) {
      for (const args of [["verify"], ["verify", "--json"]]) {
        const cli = await run(repo, args);
        const env = { ...process.env };
        delete env.CI;
        const runner = spawnSync(
          process.execPath,
          [join(repo, RUNNER_PATH), ...args],
          { cwd: tmpdir(), encoding: "utf8", env },
        );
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
      });
      assert.equal(out, cli.out);
      assert.equal(code, cli.code);
    }
  });
});
