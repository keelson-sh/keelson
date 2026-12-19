// Tests the built runner bundle, dist/runner/runner.mjs.
//
// This file is plain JavaScript so it runs unchanged on the runner's Node
// floor (Node 22, ADR 0031): CI runs it there with KEELSON_RUNNER_NODE=22,
// which makes the test fail if it ran on any other major version. Build first
// with `npm run build`.
//
// Hash vectors: see test/fixtures/hash-vectors.json, copied from the skills
// CLI README ("Lock File Content Hash"), vercel-labs/skills commit
// 589a5553fa12fdb489a2b551c3a289f4db7ad4c4.

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import {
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

const bundleUrl = new URL("../dist/runner/runner.mjs", import.meta.url);
const scannerUrl = new URL("../dist/validator/js-imports.js", import.meta.url);

if (!existsSync(bundleUrl) || !existsSync(scannerUrl)) {
  throw new Error("dist/ is missing: run `npm run build` before this test");
}

const bundlePath = fileURLToPath(bundleUrl);

const temps = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "keelson-runner-"));
  temps.push(dir);
  return dir;
}

function write(root, path, content) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

/** Runs the bundle at `path` with `args`, from a folder outside any repository, without CI. */
function spawnRunner(path, args) {
  const env = { ...process.env };
  delete env.CI;
  return spawnSync(process.execPath, [path, ...args], {
    cwd: tempDir(),
    encoding: "utf8",
    env,
  });
}

const SKILL = ".agents/skills/demo/SKILL.md";
const RUNNER = ".agents/keelson/runner.mjs";

/**
 * A repository built by hand with the bundle's own hash functions: one
 * pack, acme/demo, from a git URL source, with one skill file, the runner
 * and the .gitattributes block. Returns its root.
 */
async function demoRepository() {
  const {
    GITATTRIBUTES_KEY,
    GITATTRIBUTES_MARKERS,
    GITATTRIBUTES_PATH,
    gitattributesBlock,
    hashBlock,
    hashFile,
    hashFiles,
  } = await import(bundleUrl.href);
  const root = tempDir();
  const skill = "# Demo\n";
  const runner = readFileSync(bundleUrl);
  const attributes = `${gitattributesBlock(
    new Map([
      [RUNNER, runner],
      [SKILL, Buffer.from(skill)],
    ]),
  )}\n`;
  write(root, SKILL, skill);
  write(root, RUNNER, runner);
  write(root, GITATTRIBUTES_PATH, attributes);
  write(
    root,
    ".agents/keelson/config.json",
    JSON.stringify({
      schema: 1,
      agents: [],
      sources: { acme: "https://git.example.com/acme/packs.git" },
      packs: ["acme/demo"],
    }),
  );
  write(
    root,
    ".agents/keelson/lock.json",
    JSON.stringify({
      schema: 1,
      writtenBy: "keelson 0.0.0",
      agentTable: "2026-12-15",
      packs: {
        "acme/demo": {
          version: "1.0.0",
          commit: "a".repeat(40),
          hash: hashFiles([{ path: "skills/demo/SKILL.md", content: skill }]),
          files: { [SKILL]: hashFile(SKILL, skill) },
        },
      },
      adapters: {
        [RUNNER]: hashFile(RUNNER, runner),
        [GITATTRIBUTES_KEY]: hashBlock(
          GITATTRIBUTES_PATH,
          attributes,
          GITATTRIBUTES_MARKERS,
        ),
      },
    }),
  );
  return root;
}

const vectors = JSON.parse(
  readFileSync(new URL("fixtures/hash-vectors.json", import.meta.url), "utf8"),
).vectors;

describe("runner bundle", () => {
  it("runs on the expected Node major", () => {
    const expected = process.env.KEELSON_RUNNER_NODE;
    if (expected === undefined) return;
    assert.equal(process.versions.node.split(".")[0], expected);
  });

  it("imports only node:* modules", async () => {
    const { findImports } = await import(scannerUrl.href);
    const imports = findImports(readFileSync(bundleUrl, "utf8"));
    assert.ok(imports.length > 0, "expected the bundle to import node:crypto");
    for (const ref of imports) {
      assert.ok(
        ref.specifier !== null && ref.specifier.startsWith("node:"),
        `line ${ref.line}: imports ${String(ref.specifier)}`,
      );
    }
  });

  it("reproduces the published hash vectors", async () => {
    const { hashFiles } = await import(bundleUrl.href);
    assert.equal(vectors.length, 3);
    for (const vector of vectors) {
      assert.equal(hashFiles(vector.files), vector.hash, vector.name);
    }
  });

  it("hashes one file the way the lockfile records it", async () => {
    const { hashFile } = await import(bundleUrl.href);
    assert.equal(
      hashFile(".agents/skills/x/SKILL.md", "# hi\r\n"),
      vectors[1].hash,
    );
  });

  it("normalises CRLF the same way", async () => {
    const { hashFiles } = await import(bundleUrl.href);
    assert.equal(
      hashFiles([{ path: "SKILL.md", content: "# hi\r\n" }]),
      vectors[1].hash,
    );
  });

  it("finds and hashes the .gitattributes block in a CRLF checkout", async () => {
    const { GITATTRIBUTES_MARKERS, GITATTRIBUTES_PATH, hashBlock, hashFiles } =
      await import(bundleUrl.href);
    const block = [
      GITATTRIBUTES_MARKERS.begin,
      ".agents/keelson/runner.mjs text eol=lf",
      GITATTRIBUTES_MARKERS.end,
    ];
    const text = ["*.png binary", ...block, ""].join("\r\n");
    assert.equal(
      hashBlock(GITATTRIBUTES_PATH, text, GITATTRIBUTES_MARKERS),
      hashFiles([{ path: ".gitattributes", content: block.join("\n") }]),
    );
  });

  it("runs nothing when imported", () => {
    const dir = tempDir();
    write(
      dir,
      "importer.mjs",
      `await import(${JSON.stringify(bundleUrl.href)});\nconsole.log("imported");\n`,
    );
    const result = spawnRunner(join(dir, "importer.mjs"), []);
    assert.equal(result.stderr, "");
    assert.equal(result.stdout, "imported\n");
    assert.equal(result.status, 0);
  });

  it("verifies the repository that holds it, from another folder", async () => {
    const root = await demoRepository();
    const passed = spawnRunner(join(root, RUNNER), ["verify"]);
    assert.equal(passed.stderr, "");
    assert.equal(
      passed.stdout,
      "verify: 1 pack checked: 0 errors, 0 warnings.\n",
    );
    assert.equal(passed.status, 0);

    write(root, SKILL, "# Changed\n");
    const failed = spawnRunner(join(root, RUNNER), ["verify"]);
    assert.match(
      failed.stdout,
      /^\.agents\/skills\/demo\/SKILL\.md {2}error {2}pack-file-edited$/m,
    );
    assert.equal(failed.status, 1);

    const data = spawnRunner(join(root, RUNNER), ["verify", "--json"]);
    assert.deepEqual(
      JSON.parse(data.stdout).findings.map((f) => [f.rule, f.file]),
      [["pack-file-edited", SKILL]],
    );
    assert.equal(data.status, 1);
  });

  it("answers an agent's hook call with a pack hook's block and feedback", () => {
    const root = tempDir();
    write(root, RUNNER, readFileSync(bundleUrl));
    mkdirSync(join(root, ".git"));
    write(
      root,
      ".agents/keelson/hooks/demo/guard.mjs",
      'export default function guard(input) {\n  return input.command.includes("--force")\n    ? { decision: "block", reason: "No force pushes." }\n    : { decision: "allow" };\n}\n',
    );
    write(
      root,
      ".agents/keelson/hooks/demo/lint.mjs",
      'export default function lint(input) {\n  return { decision: "feedback", message: `Edited ${input.files.length} file.` };\n}\n',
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
              {
                id: "lint",
                event: "after-file-edit",
                module: "hooks/lint.mjs",
                match: ["src/**/*.ts"],
              },
            ],
            files: {},
          },
        },
      }),
    );
    const hook = (event, payload) => {
      const env = { ...process.env };
      delete env.CI;
      return spawnSync(
        process.execPath,
        [join(root, RUNNER), "hook", "claude-code", event],
        {
          cwd: tempDir(),
          encoding: "utf8",
          env,
          input: JSON.stringify(payload),
        },
      );
    };

    const blocked = hook("before-shell-command", {
      cwd: root,
      tool_input: { command: "git push --force" },
    });
    assert.equal(blocked.status, 0);
    assert.equal(blocked.stderr, "");
    assert.deepEqual(JSON.parse(blocked.stdout), {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "No force pushes.",
      },
    });

    const allowed = hook("before-shell-command", {
      cwd: root,
      tool_input: { command: "git status" },
    });
    assert.deepEqual(
      [allowed.status, allowed.stdout, allowed.stderr],
      [0, "", ""],
    );

    const edited = hook("after-file-edit", {
      cwd: root,
      tool_input: { file_path: join(root, "src", "app.ts") },
    });
    assert.equal(edited.status, 0);
    assert.deepEqual(JSON.parse(edited.stdout), {
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: "Edited 1 file.",
      },
    });

    const mismatch = hook("before-shell-command", { tool_input: {} });
    assert.equal(mismatch.status, 0);
    assert.ok(JSON.parse(mismatch.stdout).systemMessage.length > 0);
    assert.ok(existsSync(join(root, ".git", "keelson", "hook-warnings.json")));
  });

  it("runs the installed checks, and with --staged on the staged files", () => {
    const root = tempDir();
    write(root, RUNNER, readFileSync(bundleUrl));
    write(
      root,
      ".agents/keelson/checks/demo/no-todo.mjs",
      [
        'import { readFileSync } from "node:fs";',
        'import { join } from "node:path";',
        "export default function noTodo(input) {",
        '  const files = input.files ?? ["src/a.ts", "src/b.ts"];',
        "  return files",
        '    .filter((file) => readFileSync(join(input.root, file), "utf8").includes("TODO"))',
        "    .map((file) => ({ file, line: 1, message: `${file} has a TODO.` }));",
        "}",
        "",
      ].join("\n"),
    );
    write(root, "src/a.ts", "// TODO\n");
    write(root, "src/b.ts", "export {};\n");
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
            checks: [
              {
                id: "no-todo",
                script: "checks/no-todo.mjs",
                description: "No TODO is committed.",
              },
            ],
            files: {},
          },
        },
      }),
    );

    const whole = spawnRunner(join(root, RUNNER), ["checks"]);
    assert.equal(whole.status, 1);
    assert.equal(whole.stderr, "");
    assert.match(whole.stdout, /^src\/a\.ts:1 {2}acme\/demo\/no-todo\n/);

    const env = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (!key.toUpperCase().startsWith("GIT_") && key !== "CI")
        env[key] = value;
    }
    const git = (...args) => {
      const result = spawnSync("git", args, {
        cwd: root,
        encoding: "utf8",
        env,
      });
      assert.equal(result.status, 0, result.stderr);
    };
    git("init", "-q");
    git("add", "src/b.ts");
    const staged = spawnSync(
      process.execPath,
      [join(root, RUNNER), "checks", "--staged", "--json"],
      { cwd: tempDir(), encoding: "utf8", env },
    );
    assert.equal(staged.status, 0, staged.stderr);
    assert.deepEqual(JSON.parse(staged.stdout), { checks: 1, findings: [] });
  });

  it("exits 2 for an unknown command", () => {
    const result = spawnRunner(bundlePath, ["frobnicate"]);
    assert.equal(result.stdout, "");
    assert.equal(result.status, 2);
  });

  it("copies a project skill with sync, and verify then passes (ADR 0066)", async () => {
    const root = await demoRepository();
    const config = JSON.parse(
      readFileSync(join(root, ".agents/keelson/config.json"), "utf8"),
    );
    write(
      root,
      ".agents/keelson/config.json",
      JSON.stringify({ ...config, agents: ["claude-code"] }),
    );
    write(root, ".agents/skills/notes/SKILL.md", "# Notes\n");
    const before = spawnRunner(join(root, RUNNER), ["verify"]);
    assert.match(
      before.stdout,
      /^\.claude\/skills\/notes\/SKILL\.md {2}error {2}skill-copy-stale$/m,
    );
    assert.equal(before.status, 1);

    const synced = spawnRunner(join(root, RUNNER), ["sync"]);
    assert.equal(synced.stderr, "");
    assert.match(
      synced.stdout,
      /^create {2}\.claude\/skills\/notes\/SKILL\.md$/m,
    );
    assert.equal(synced.status, 0);
    assert.equal(
      readFileSync(join(root, ".claude/skills/notes/SKILL.md"), "utf8"),
      "# Notes\n",
    );
    const after = spawnRunner(join(root, RUNNER), ["verify"]);
    assert.equal(
      after.stdout,
      "verify: 1 pack checked: 0 errors, 0 warnings.\n",
    );
    assert.equal(after.status, 0);
    assert.equal(
      spawnRunner(join(root, RUNNER), ["sync"]).stdout,
      "Nothing to change.\n",
    );
  });

  it("prints one line below the Node floor for verify and checks, and fails only in CI", async () => {
    const { runRunner } = await import(bundleUrl.href);
    for (const [command, env, code] of [
      ["verify", { CI: "1" }, 1],
      ["verify", {}, 0],
      ["checks", { CI: "1" }, 1],
      ["checks", {}, 0],
    ]) {
      let out = "";
      let err = "";
      const result = runRunner([command], {
        out: (text) => (out += text),
        err: (text) => (err += text),
        env,
        nodeVersion: "20.18.1",
        root: tempDir(),
      });
      assert.equal(result, code);
      assert.equal(out, "");
      assert.match(err, /^[^\n]*Node 22 or later[^\n]*\n$/);
    }
  });
});
