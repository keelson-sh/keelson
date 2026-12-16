import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { isProgram, runnerRoot } from "../src/runner/main.ts";
import { runRunner, type RunnerIo } from "../src/runner/program.ts";
import { installed, run } from "./repo-helpers.ts";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/** Runs the runner with an empty repository root unless one is given. */
function runner(
  argv: readonly string[],
  io: Partial<RunnerIo> = {},
): { code: number; out: string; err: string } {
  const printed = { out: "", err: "" };
  const code = runRunner(argv, {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    env: {},
    nodeVersion: "22.12.0",
    root: join(tmpdir(), "keelson-no-such-repository"),
    cwd: tmpdir(),
    stdin: () => Promise.resolve(""),
    now: () => new Date(),
    ...io,
  });
  assert.equal(typeof code, "number");
  return { code: code as number, ...printed };
}

describe("the runner program", () => {
  describe("verify below the Node floor (ADR 0044)", () => {
    for (const [label, env, code] of [
      ["fails in CI", { CI: "true" }, 1],
      ["fails in CI when CI is set to an empty value", { CI: "" }, 1],
      ["passes outside CI, so a commit is never blocked", {}, 0],
    ] as const) {
      it(`${label}, printing one line`, (t) => {
        const result = runner(["verify"], { env, nodeVersion: "20.18.1" });
        assert.equal(result.code, code);
        assert.equal(result.out, "");
        assert.equal(result.err.split("\n").length, 2);
        assert.ok(result.err.endsWith("\n"));
        t.assert.snapshot(result.err);
      });
    }

    it("runs verify on the floor itself", () => {
      const result = runner(["verify"], { nodeVersion: "22.0.0" });
      assert.equal(result.code, 1);
      assert.match(result.out, /lockfile-missing/);
    });
  });

  describe("checks below the Node floor (ADR 0061)", () => {
    for (const [label, env, code] of [
      ["fails in CI", { CI: "true" }, 1],
      ["fails in CI when CI is set to an empty value", { CI: "" }, 1],
      ["passes outside CI without running a check", {}, 0],
    ] as const) {
      it(`${label}, printing one line`, (t) => {
        for (const argv of [["checks"], ["checks", "--staged", "--json"]]) {
          const result = runner(argv, { env, nodeVersion: "20.18.1" });
          assert.equal(result.code, code);
          assert.equal(result.out, "");
          assert.equal(result.err.split("\n").length, 2);
          t.assert.snapshot(result.err);
        }
      });
    }

    it("runs checks on the floor itself", async () => {
      const printed = { out: "", err: "" };
      const code = await runRunner(["checks"], {
        out: (text) => (printed.out += text),
        err: (text) => (printed.err += text),
        env: {},
        nodeVersion: "22.0.0",
        root: join(tmpdir(), "keelson-no-such-repository"),
        cwd: tmpdir(),
        stdin: () => Promise.resolve(""),
        now: () => new Date(),
      });
      assert.equal(code, 1);
      assert.match(printed.err, /lockfile/);
    });
  });

  for (const [label, argv] of [
    ["no command", []],
    ["an unknown command", ["frobnicate"]],
    ["sync, which this version does not have", ["sync"]],
    ["verify with an argument", ["verify", "extra"]],
    ["verify with an argument besides --json", ["verify", "--json", "extra"]],
    ["--json alone", ["--json"]],
  ] as const) {
    it(`exits 2 for ${label}`, (t) => {
      const result = runner(argv);
      assert.equal(result.code, 2);
      assert.equal(result.out, "");
      t.assert.snapshot(result.err);
    });
  }

  it("prints with --json the same data and exit code as keelson verify --json", async () => {
    // Installed from a local folder, so verify has one finding and fails.
    const repo = await installed(["dev/example-pack"]);
    const cli = await run(repo, ["verify", "--json"]);
    assert.equal(cli.code, 1);
    for (const argv of [
      ["verify", "--json"],
      ["--json", "verify"],
    ]) {
      const result = runner(argv, { root: repo });
      assert.equal(result.err, "");
      assert.equal(result.out, cli.out);
      assert.equal(result.code, cli.code);
    }
  });
});

describe("the runner bundle's entry", () => {
  it("is the program only when Node started it", () => {
    const dir = mkdtempSync(join(tmpdir(), "keelson-entry-"));
    temps.push(dir);
    const file = join(dir, "runner.mjs");
    writeFileSync(file, "");
    const url = pathToFileURL(file).href;
    assert.equal(isProgram(url, true, undefined), true);
    assert.equal(isProgram(url, false, file), false);
    assert.equal(isProgram(url, undefined, file), true);
    assert.equal(isProgram(url, undefined, join(dir, "other.mjs")), false);
    assert.equal(isProgram(url, undefined, undefined), false);
  });

  it("finds the repository two folders above the runner file", () => {
    const repo = resolve(tmpdir(), "repo");
    const url = pathToFileURL(join(repo, ".agents/keelson/runner.mjs")).href;
    assert.equal(runnerRoot(url), repo);
  });
});
