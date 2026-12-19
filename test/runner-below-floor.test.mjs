// Tests the built runner bundle, dist/runner/runner.mjs, on a real Node
// older than the runner's floor, Node 22 (ADR 0031), down to the oldest line
// it starts on, Node 12.20 (ADR 0062). CI runs this file with
// `node test/runner-below-floor.test.mjs` on those lines, with
// KEELSON_RUNNER_NODE set to the major it expects. On Node 22 or later every
// test here is skipped; the floor's logic is tested there with an injected
// version (runner-program.test.ts, runner-hook.test.ts,
// runner-bundle.test.mjs). Build first with `npm run build`.
//
// Plain JavaScript that Node 12.20 parses and links: no `??` or `?.`, and
// only built-in exports Node 12.20 has. Where Node has no `node:test`, a
// minimal harness of its own runs the same tests.

import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * `node:test` where Node has it (16.17 and later). Elsewhere a harness with
 * the same `describe`, `it` and `after`: it runs each test when it is
 * declared, prints a TAP line for it, and sets exit code 1 on a failure;
 * `after` runs when the process exits.
 */
function harness() {
  try {
    return createRequire(import.meta.url)("node:test");
  } catch {
    // No node:test on this Node: use the harness below.
  }
  const print = (text) => process.stdout.write(`${text}\n`);
  const cleanups = [];
  let count = 0;
  process.on("exit", () => {
    for (const cleanup of cleanups) cleanup();
    print(`1..${count}`);
  });
  return {
    describe: (name, body) => {
      print(`# ${name}`);
      body();
    },
    it: (name, options, body) => {
      const test = typeof options === "function" ? options : body;
      const skip = typeof options === "object" && options.skip;
      count += 1;
      if (skip) {
        print(`ok ${count} - ${name} # SKIP ${skip}`);
        return;
      }
      try {
        test();
        print(`ok ${count} - ${name}`);
      } catch (error) {
        process.exitCode = 1;
        print(`not ok ${count} - ${name}`);
        for (const line of String(error && error.stack).split("\n"))
          print(`# ${line}`);
      }
    },
    after: (cleanup) => {
      cleanups.push(cleanup);
    },
  };
}

const { after, describe, it } = harness();

/** Removes a folder and what it holds; Node 12 has no `rmSync`. */
function remove(dir) {
  if (fs.rmSync !== undefined) fs.rmSync(dir, { recursive: true, force: true });
  else fs.rmdirSync(dir, { recursive: true });
}

const FLOOR = 22;
const major = Number(process.versions.node.split(".")[0]);
const skip =
  major >= FLOOR ? `this is Node ${major}, not below the floor` : false;

const bundleUrl = new URL("../dist/runner/runner.mjs", import.meta.url);
if (!existsSync(bundleUrl)) {
  throw new Error("dist/ is missing: run `npm run build` before this test");
}
const table = JSON.parse(
  readFileSync(
    new URL("../src/formats/agent-table.json", import.meta.url),
    "utf8",
  ),
);
const FIXTURES = new URL("fixtures/hooks/", import.meta.url);
const EVENTS = ["before-shell-command", "after-file-edit"];
const RUNNER = ".agents/keelson/runner.mjs";
const LINE = /^[^\n]*Node 22 or later[^\n]*$/;

const temps = [];
after(() => {
  for (const dir of temps) remove(dir);
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "keelson-below-floor-"));
  temps.push(dir);
  return dir;
}

function write(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

/**
 * A repository with the runner, a pack whose hook blocks every command
 * and comments on every edit, and whose check finds something in every
 * run. On the floor each of them would show; below it none may run.
 */
function repository() {
  const root = tempDir();
  mkdirSync(join(root, ".git"));
  write(root, RUNNER, readFileSync(bundleUrl));
  write(
    root,
    ".agents/keelson/hooks/demo/guard.mjs",
    'export default function guard() {\n  return { decision: "block", reason: "Blocked by the demo guard." };\n}\n',
  );
  write(
    root,
    ".agents/keelson/hooks/demo/lint.mjs",
    'export default function lint() {\n  return { decision: "feedback", message: "Edited." };\n}\n',
  );
  write(
    root,
    ".agents/keelson/checks/demo/always.mjs",
    'export default function always() {\n  return [{ file: "a.txt", line: 1, message: "Always a finding." }];\n}\n',
  );
  write(
    root,
    ".agents/keelson/lock.json",
    JSON.stringify({
      schema: 1,
      writtenBy: "keelson 0.0.0",
      agentTable: "2026-12-16",
      packs: {
        "acme/demo": {
          version: "1.0.0",
          commit: "a".repeat(40),
          hash: "b".repeat(64),
          hooks: [
            {
              id: "guard",
              event: "before-shell-command",
              module: "hooks/guard.mjs",
            },
            { id: "lint", event: "after-file-edit", module: "hooks/lint.mjs" },
          ],
          checks: [
            {
              id: "always",
              script: "checks/always.mjs",
              description: "Finds something every time.",
            },
          ],
          files: {},
        },
      },
    }),
  );
  return root;
}

/** Runs the runner in `root` with `args`, with CI set to `ci` or unset. */
function runner(root, args, ci, input) {
  const env = Object.assign({}, process.env);
  delete env.CI;
  if (ci !== undefined) env.CI = ci;
  return spawnSync(process.execPath, [join(root, RUNNER)].concat(args), {
    cwd: tempDir(),
    encoding: "utf8",
    env,
    input: input === undefined ? "" : input,
  });
}

function payload(agent, event) {
  const url = new URL(`${agent}/${event}.json`, FIXTURES);
  return existsSync(url) ? readFileSync(url, "utf8") : "{}";
}

describe("the runner bundle below the Node floor", () => {
  it("runs on the expected Node major", () => {
    const expected = process.env.KEELSON_RUNNER_NODE;
    if (expected === undefined) return;
    assert.equal(String(major), expected);
  });

  for (const command of [["verify"], ["checks"], ["checks", "--staged"]]) {
    const name = command.join(" ");
    it(
      `${name} prints one line, runs nothing, and fails only in CI (ADR 0044, ADR 0061)`,
      {
        skip,
      },
      () => {
        const root = repository();
        for (const [ci, code] of [
          ["true", 1],
          ["", 1],
          [undefined, 0],
        ]) {
          const result = runner(root, command, ci);
          assert.equal(result.status, code, `CI=${String(ci)}`);
          assert.equal(result.stdout, "");
          assert.match(result.stderr.slice(0, -1), LINE);
          assert.ok(result.stderr.endsWith("\n"));
        }
      },
    );
  }

  it(
    "sync prints one line, writes nothing, and passes in CI too (ADR 0066)",
    {
      skip,
    },
    () => {
      const root = repository();
      write(root, ".agents/skills/notes/SKILL.md", "# Notes\n");
      for (const ci of ["true", undefined]) {
        const result = runner(root, ["sync"], ci);
        assert.equal(result.status, 0, `CI=${String(ci)}`);
        assert.equal(result.stdout, "");
        assert.match(result.stderr.slice(0, -1), LINE);
        assert.ok(result.stderr.endsWith("\n"));
      }
      assert.ok(!existsSync(join(root, ".gitattributes")));
    },
  );

  const rows = table.agents.filter((row) => row.hooks !== undefined);
  for (const row of rows) {
    for (const event of EVENTS) {
      it(
        `hook allows ${row.id}'s ${event} with one warning where ${row.id} shows warnings (ADR 0031)`,
        {
          skip,
        },
        () => {
          const root = repository();
          for (const ci of ["true", undefined]) {
            const result = runner(
              root,
              ["hook", row.id, event],
              ci,
              payload(row.id, event),
            );
            assert.equal(result.status, 0);
            const key = row.hooks.warningKey;
            if (key !== undefined) {
              const reply = JSON.parse(result.stdout);
              assert.deepEqual(Object.keys(reply), [key]);
              assert.match(reply[key], LINE);
              assert.equal(result.stdout, `${JSON.stringify(reply)}\n`);
              assert.equal(result.stderr, "");
            } else {
              assert.equal(
                result.stdout,
                row.hooks.alwaysJson === true ? "{}\n" : "",
              );
              assert.match(result.stderr.slice(0, -1), LINE);
              assert.ok(result.stderr.endsWith("\n"));
            }
          }
        },
      );
    }
  }

  it(
    "hook allows an agent it does not know, with the line on standard error",
    {
      skip,
    },
    () => {
      const result = runner(
        repository(),
        ["hook", "no-such-agent", "before-shell-command"],
        undefined,
        "{}",
      );
      assert.equal(result.status, 0);
      assert.equal(result.stdout, "");
      assert.match(result.stderr.slice(0, -1), LINE);
    },
  );
});
