import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { installedCheckScript } from "../src/formats/install-paths.ts";
import {
  checksOutput,
  runChecks,
  type ChecksIo,
  type ChecksReport,
  type ChecksRun,
} from "../src/runner/checks.ts";
import { runRunner } from "../src/runner/program.ts";
import { git, gitEnv, globalConfig } from "./git-helpers.ts";
import { installed, run, tempDir } from "./repo-helpers.ts";

// The runner's `checks` and `keelson checks` (ADR 0060) against
// repositories built in a temp folder.

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** One installed check: its lockfile entry and its script's source. */
interface Installed {
  readonly id: string;
  readonly script: string;
  readonly description: string;
  /** Absent: the check is listed but its script is not installed. */
  readonly source?: string;
}

/** A lockfile whose packs have the given checks, as `add` writes it. */
function lockfile(packs: Record<string, readonly Installed[]>): string {
  const locked: Record<string, unknown> = {};
  for (const [pack, checks] of Object.entries(packs)) {
    locked[pack] = {
      version: "1.0.0",
      commit: "a".repeat(40),
      hash: "b".repeat(64),
      ...(checks.length === 0
        ? {}
        : {
            checks: checks.map(({ id, script, description }) => ({
              id,
              script,
              description,
            })),
          }),
      files: {},
    };
  }
  return `${JSON.stringify({ schema: 1, writtenBy: "keelson 0.0.0", agentTable: "2026-12-16", packs: locked }, null, 2)}\n`;
}

/**
 * Writes into `root` a lockfile whose packs have the given checks, each
 * script where install puts it, and returns `root`.
 */
function withChecks(
  root: string,
  packs: Record<string, readonly Installed[]>,
): string {
  for (const [pack, checks] of Object.entries(packs)) {
    for (const check of checks) {
      if (check.source !== undefined)
        write(root, installedCheckScript(pack, check.script), check.source);
    }
  }
  write(root, ".agents/keelson/lock.json", lockfile(packs));
  return root;
}

/** A new repository folder with the given checks installed. */
function repository(packs: Record<string, readonly Installed[]>): string {
  return withChecks(tempDir("keelson-checks-"), packs);
}

/** A check script that returns `value`. */
const returns = (value: unknown): string =>
  `export default function check() { return ${JSON.stringify(value)}; }\n`;

/** A check that returns its input as one finding's message. */
const ECHO = `export default function echo(input) {
  return [{ file: "input.json", message: JSON.stringify(input) }];
}
`;

function check(id: string, source?: string): Installed {
  return {
    id,
    script: `checks/${id}.mjs`,
    description: `The ${id} rule holds.`,
    ...(source === undefined ? {} : { source }),
  };
}

async function checks(
  root: string,
  io: Partial<ChecksIo> = {},
): Promise<ChecksRun> {
  return runChecks({ root, staged: false, env: process.env, ...io });
}

async function report(
  root: string,
  io: Partial<ChecksIo> = {},
): Promise<ChecksReport> {
  const result = await checks(root, io);
  assert.equal(result.kind, "report", JSON.stringify(result));
  return (result as { report: ChecksReport }).report;
}

/** The input the echo check got. */
async function echoed(
  root: string,
  io: Partial<ChecksIo> = {},
): Promise<{ root: string; files: string[] | null; facts: unknown }> {
  const result = await report(root, io);
  return JSON.parse(result.findings[0]?.message ?? "") as {
    root: string;
    files: string[] | null;
    facts: unknown;
  };
}

describe("the runner's checks", () => {
  it("passes when every check returns an empty list", async () => {
    const root = repository({ "acme/one": [check("ok", returns([]))] });
    const result = await checks(root);
    assert.deepEqual(result, {
      kind: "report",
      report: { checks: 1, findings: [] },
    });
    const output = checksOutput(result, false);
    assert.equal(output.code, 0);
    assert.equal(output.stderr, "");
  });

  it("reports findings by pack name, manifest order, then returned order", async (t) => {
    const root = repository({
      "acme/zeta": [
        check(
          "second-pack",
          returns([{ file: "z.ts", line: 3, message: "Zeta finding." }]),
        ),
      ],
      "acme/alpha": [
        check(
          "listed-first",
          returns([
            { file: "b.ts", line: 9, message: "First returned." },
            { file: "a.ts", message: "Second returned, about a whole file." },
          ]),
        ),
        check(
          "listed-second",
          returns([{ file: "c.ts", line: 1, message: "Alpha's second." }]),
        ),
      ],
    });
    const result = await checks(root);
    assert.equal(result.kind, "report");
    const { findings } = (result as { report: ChecksReport }).report;
    assert.deepEqual(
      findings.map(({ pack, check: id, file, line }) => [pack, id, file, line]),
      [
        ["acme/alpha", "listed-first", "b.ts", 9],
        ["acme/alpha", "listed-first", "a.ts", undefined],
        ["acme/alpha", "listed-second", "c.ts", 1],
        ["acme/zeta", "second-pack", "z.ts", 3],
      ],
    );
    assert.equal(findings[0]?.description, "The listed-first rule holds.");
    const output = checksOutput(result, false);
    assert.equal(output.code, 1);
    t.assert.snapshot(output.stdout);
  });

  it("prints an absolute finding path inside the root relative, with /", async () => {
    const root = tempDir("keelson-checks-");
    withChecks(root, {
      "acme/one": [
        check(
          "paths",
          returns([
            { file: join(root, "src", "app.ts"), message: "Inside." },
            { file: "/elsewhere/app.ts", message: "Outside." },
            { file: "src/lib.ts", message: "Relative." },
          ]),
        ),
      ],
    });
    const { findings } = await report(root);
    assert.deepEqual(
      findings.map((finding) => finding.file),
      ["src/app.ts", "/elsewhere/app.ts", "src/lib.ts"],
    );
  });

  it("runs every check at once, each in its own worker", async () => {
    // Each check waits for the other's mark, so one after another the
    // first would run over its limit.
    const waiter = (mine: string, theirs: string): string =>
      `import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export default async function wait(input) {
  writeFileSync(join(input.root, "${mine}"), "");
  while (!existsSync(join(input.root, "${theirs}")))
    await new Promise((resolve) => setTimeout(resolve, 10));
  return [];
}
`;
    const root = repository({
      "acme/one": [check("first", waiter("first.mark", "second.mark"))],
      "acme/two": [check("second", waiter("second.mark", "first.mark"))],
    });
    assert.deepEqual(await report(root, { limitMs: 5000 }), {
      checks: 2,
      findings: [],
    });
  });

  describe("input", () => {
    it("gets the root, files null for the whole repository, and the facts file", async () => {
      const facts = {
        schema: 1,
        commands: { test: "npm test" },
        workspaces: { "services/api": { commands: { test: "pytest" } } },
      };
      const root = repository({ "acme/one": [check("echo", ECHO)] });
      write(root, ".agents/project/facts.json", JSON.stringify(facts));
      assert.deepEqual(await echoed(root), { root, files: null, facts });
    });

    it("gets {} as facts when the facts file is missing", async () => {
      const root = repository({ "acme/one": [check("echo", ECHO)] });
      assert.deepEqual((await echoed(root)).facts, {});
    });

    it("gets a facts file that breaks the schema as it is", async () => {
      const root = repository({ "acme/one": [check("echo", ECHO)] });
      write(root, ".agents/project/facts.json", '{ "schema": "one" }');
      assert.deepEqual((await echoed(root)).facts, { schema: "one" });
    });
  });

  describe("a check that cannot run is a finding (ADR 0060)", () => {
    for (const [label, source, failure] of [
      ["is missing from the repository", undefined, "missing"],
      [
        "throws",
        'export default function check() { throw new Error("Broken."); }\n',
        "threw",
      ],
      [
        "exports no single function",
        "export const a = 1;\nexport const b = 2;\n",
        "no-function",
      ],
      ["returns something other than a list", returns({}), "invalid-return"],
      [
        "returns a finding without a file",
        returns([{ line: 1, message: "No file." }]),
        "invalid-return",
      ],
      [
        "returns a finding with a blank message",
        returns([{ file: "a.ts", message: " " }]),
        "invalid-return",
      ],
      [
        "returns a finding with line 0",
        returns([{ file: "a.ts", line: 0, message: "Zero." }]),
        "invalid-return",
      ],
      [
        "returns a finding with a fractional line",
        returns([{ file: "a.ts", line: 1.5, message: "Half." }]),
        "invalid-return",
      ],
      [
        "returns a finding with a line as text",
        returns([{ file: "a.ts", line: "3", message: "Text." }]),
        "invalid-return",
      ],
      [
        "returns a finding with another key",
        returns([{ file: "a.ts", message: "Extra.", severity: "error" }]),
        "invalid-return",
      ],
      [
        "returns one invalid finding among valid ones",
        returns([
          { file: "a.ts", message: "Valid." },
          { file: "b.ts", line: -1, message: "Invalid." },
        ]),
        "invalid-return",
      ],
      [
        "runs over its time limit",
        "export default function check() { for (;;) {} }\n",
        "timeout",
      ],
    ] as const) {
      it(`when it ${label}`, async (t) => {
        const root = repository({
          "acme/one": [
            check("broken", source),
            check("ok", returns([{ file: "a.ts", message: "Still runs." }])),
          ],
        });
        const result = await checks(root, { limitMs: 300 });
        const { findings } = (result as { report: ChecksReport }).report;
        assert.deepEqual(
          findings.map(({ check: id, file, line, failure: kind }) => [
            id,
            file,
            line,
            kind,
          ]),
          [
            [
              "broken",
              ".agents/keelson/checks/one/broken.mjs",
              undefined,
              failure,
            ],
            ["ok", "a.ts", undefined, undefined],
          ],
        );
        const output = checksOutput(result, false);
        assert.equal(output.code, 1);
        t.assert.snapshot(findings[0]?.message);
      });
    }
  });

  describe("no check runs", () => {
    for (const [label, build] of [
      ["without a lockfile", () => tempDir("keelson-checks-")],
      [
        "with a lockfile that is not valid",
        () => {
          const root = tempDir("keelson-checks-");
          write(root, ".agents/keelson/lock.json", "{");
          return root;
        },
      ],
      [
        "with a facts file that is not valid JSON",
        () => {
          const root = repository({ "acme/one": [check("ok", returns([]))] });
          write(root, ".agents/project/facts.json", "{ schema: 1 }");
          return root;
        },
      ],
      [
        "with a facts file that cannot be read",
        () => {
          const root = repository({ "acme/one": [check("ok", returns([]))] });
          mkdirSync(join(root, ".agents/project/facts.json"), {
            recursive: true,
          });
          return root;
        },
      ],
    ] as const) {
      it(`${label}: one line, exit 1`, async (t) => {
        const output = checksOutput(await checks(build()), true);
        assert.equal(output.code, 1);
        assert.equal(output.stdout, "");
        assert.equal(output.stderr.split("\n").length, 2);
        t.assert.snapshot(output.stderr);
      });
    }
  });

  it("passes with one line when no installed pack has checks", async (t) => {
    const root = repository({ "acme/one": [] });
    const result = await checks(root);
    assert.deepEqual(result, {
      kind: "report",
      report: { checks: 0, findings: [] },
    });
    const output = checksOutput(result, false);
    assert.equal(output.code, 0);
    assert.equal(output.stdout.split("\n").length, 2);
    t.assert.snapshot(output.stdout);
  });
});

describe("the runner's checks --staged (ADR 0060)", () => {
  const env = gitEnv(globalConfig());

  /** A git repository with three committed files. */
  function gitRepository(): string {
    const top = tempDir("keelson-staged-");
    git(top, ["init", "-q"]);
    for (const path of ["kept.ts", "removed.ts", "old-name.ts", "web/a.ts"])
      write(top, path, "export {};\n");
    git(top, ["add", "."]);
    git(top, ["commit", "-q", "-m", "start"]);
    return top;
  }

  it("passes the staged files, relative with /, without deleted files and submodules", async () => {
    const root = gitRepository();
    withChecks(root, { "acme/one": [check("echo", ECHO)] });
    write(root, "kept.ts", "export const changed = 1;\n");
    write(root, "src/new file.ts", "export {};\n");
    write(root, "unstaged.ts", "export {};\n");
    git(root, ["add", "kept.ts", "src/new file.ts"]);
    git(root, ["rm", "-q", "removed.ts"]);
    git(root, ["mv", "old-name.ts", "new-name.ts"]);
    const commit = git(root, ["rev-parse", "HEAD"]);
    git(root, [
      "update-index",
      "--add",
      "--cacheinfo",
      `160000,${commit},vendor/module`,
    ]);
    const input = await echoed(root, { staged: true, env });
    assert.deepEqual([...(input.files ?? [])].sort(), [
      "kept.ts",
      "new-name.ts",
      "src/new file.ts",
    ]);
  });

  it("passes only the staged files under a root below git's top folder", async () => {
    const top = gitRepository();
    const root = join(top, "web");
    withChecks(root, { "acme/one": [check("echo", ECHO)] });
    write(top, "web/a.ts", "export const changed = 1;\n");
    write(top, "kept.ts", "export const changed = 1;\n");
    git(top, ["add", "web/a.ts", "kept.ts"]);
    assert.deepEqual((await echoed(root, { staged: true, env })).files, [
      "a.ts",
    ]);
  });

  it("runs the checks with no files when nothing is staged", async () => {
    const root = gitRepository();
    withChecks(root, { "acme/one": [check("echo", ECHO)] });
    assert.deepEqual((await echoed(root, { staged: true, env })).files, []);
  });

  for (const [label, build, gitEnvironment] of [
    [
      "outside a git repository",
      () => repository({ "acme/one": [check("ok", returns([]))] }),
      env,
    ],
    [
      "when git is missing",
      () => repository({ "acme/one": [check("ok", returns([]))] }),
      { PATH: "" },
    ],
  ] as const) {
    it(`fails with one line ${label}`, async (t) => {
      const output = checksOutput(
        await checks(build(), { staged: true, env: gitEnvironment }),
        false,
      );
      assert.equal(output.code, 1);
      assert.equal(output.stdout, "");
      assert.equal(output.stderr.split("\n").length, 2);
      t.assert.snapshot(output.stderr);
    });
  }
});

/** Runs the runner program in `root` and waits for its exit code. */
async function runner(
  root: string,
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {},
): Promise<{ code: number; out: string; err: string }> {
  const printed = { out: "", err: "" };
  const code = await runRunner(argv, {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    env,
    nodeVersion: "22.12.0",
    root,
    cwd: root,
    stdin: () => Promise.resolve(""),
    now: () => new Date(),
  });
  return { code, ...printed };
}

describe("checks in the runner program and keelson", () => {
  it("print the same text, data and exit code", async () => {
    // helper-pack's check finds no README.md.
    const repo = await installed(["dev/helper-pack"]);
    for (const args of [[], ["--json"]]) {
      const cli = await run(repo, ["checks", ...args]);
      assert.equal(cli.code, 1);
      assert.match(cli.out, /has-readme/);
      const result = await runner(repo, ["checks", ...args]);
      assert.deepEqual(result, { code: cli.code, out: cli.out, err: cli.err });
    }
    write(repo, "README.md", "# Repository\n");
    const passed = await run(repo, ["checks"]);
    assert.equal(passed.code, 0);
    assert.deepEqual(await runner(repo, ["checks"]), {
      code: 0,
      out: passed.out,
      err: "",
    });
  });

  it("take --staged in both", async () => {
    const repo = await installed(["dev/helper-pack"]);
    const env = gitEnv(globalConfig());
    git(repo, ["init", "-q"]);
    const cli = await run(repo, ["checks", "--staged", "--json"], {
      io: { env },
    });
    const result = await runner(repo, ["checks", "--staged", "--json"], env);
    assert.deepEqual(result, { code: cli.code, out: cli.out, err: cli.err });
    assert.equal(
      (JSON.parse(cli.out) as ChecksReport).findings[0]?.check,
      "has-readme",
    );
    const notGit = repository({ "acme/one": [check("ok", returns([]))] });
    const outside = await run(notGit, ["checks", "--staged"], { io: { env } });
    assert.deepEqual(outside, {
      ...(await runner(notGit, ["checks", "--staged"], env)),
      questions: [],
    });
    assert.equal(outside.code, 1);
    assert.match(outside.err, /^keelson checks: --staged[^\n]*\n$/);
  });

  for (const argv of [
    ["checks", "extra"],
    ["checks", "--staged", "--staged"],
    ["checks", "--staged", "extra"],
  ]) {
    it(`the runner exits 2 for ${argv.join(" ")}`, async (t) => {
      const result = await runner(tempDir(), argv);
      assert.equal(result.code, 2);
      assert.equal(result.out, "");
      t.assert.snapshot(result.err.split("\n")[0]);
    });
  }

  it("stop with the same line on a facts file that cannot be read", async () => {
    const repo = repository({ "acme/one": [check("ok", returns([]))] });
    mkdirSync(join(repo, ".agents/project/facts.json"), { recursive: true });
    const cli = await run(repo, ["checks"]);
    assert.equal(cli.code, 1);
    assert.equal(cli.out, "");
    assert.match(cli.err, /^keelson checks: [^\n]*\n$/);
    assert.deepEqual(await runner(repo, ["checks"]), {
      code: cli.code,
      out: cli.out,
      err: cli.err,
    });
  });

  it("keelson checks exits 2 for an argument", async () => {
    const result = await run(tempDir(), ["checks", "extra"]);
    assert.equal(result.code, 2);
    assert.equal(result.out, "");
  });
});
