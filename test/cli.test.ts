import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CommandError,
  runMode,
  type Command,
  type CommandInput,
  type CommandIo,
} from "../src/cli/command.ts";
import { main } from "../src/cli/main.ts";
import { CLI_VERSION } from "../src/cli/version.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (path: string): string => join(root, "test/fixtures", path);

interface Run {
  code: number;
  out: string;
  err: string;
}

/** An io that records output; it has no terminal unless one is asked for. */
function testIo(
  overrides: Partial<CommandIo> = {},
): CommandIo & { readonly printed: { out: string; err: string } } {
  const printed = { out: "", err: "" };
  return {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    terminal: false,
    env: {},
    cwd: root,
    ask: () => Promise.reject(new Error("a test asked without an answer")),
    prompt: () =>
      Promise.reject(new Error("a test prompted without an answer")),
    select: () => Promise.reject(new Error("a test listed without an answer")),
    multiselect: () =>
      Promise.reject(new Error("a test listed without an answer")),
    ...overrides,
    printed,
  };
}

async function run(
  args: string[],
  nodeVersion?: string,
  commands?: readonly Command[],
): Promise<Run> {
  const io = testIo();
  const code = await main(args, io, nodeVersion, commands);
  return { code, ...io.printed };
}

describe("keelson validate", () => {
  it("exits 0 on a clean source and prints the summary", async (t) => {
    const result = await run(["validate", fixture("source")]);
    assert.equal(result.code, 0);
    assert.equal(result.err, "");
    t.assert.snapshot(result.out);
  });

  it("exits 1 on an error and prints each finding with its fix", async (t) => {
    const result = await run(["validate", fixture("invalid/stated-command")]);
    assert.equal(result.code, 1);
    t.assert.snapshot(result.out);
  });

  it("exits 0 on warnings only", async () => {
    const result = await run(["validate", fixture("invalid/stack-name")]);
    assert.equal(result.code, 0);
  });

  it("prints data with --json", async () => {
    const result = await run([
      "validate",
      "--json",
      fixture("invalid/fact-unused"),
    ]);
    assert.equal(result.code, 1);
    const data = JSON.parse(result.out) as {
      kind: string;
      errors: number;
      findings: { rule: string; file: string; line: number; fix: string }[];
      packs: { name: string; passiveTokens: number }[];
    };
    assert.equal(data.kind, "pack");
    assert.equal(data.errors, 1);
    assert.deepEqual(
      data.findings.map((f) => [f.rule, f.file, f.line]),
      [["fact-unused", "pack.json", 15]],
    );
    assert.equal(data.packs[0]?.name, "fact-unused");
  });

  it("applies --strict", async () => {
    const overlap = fixture("invalid/trigger-overlap");
    assert.equal((await run(["validate", overlap])).code, 0);
    assert.equal((await run(["validate", "--strict", overlap])).code, 1);
  });

  it("exits 2 for a path that is neither a pack nor a source", async () => {
    const result = await run(["validate", fixture("files")]);
    assert.equal(result.code, 2);
    assert.match(result.err, /neither a pack/);
  });
});

describe("command line", () => {
  it("prints usage with --help", async (t) => {
    const result = await run(["--help"]);
    assert.equal(result.code, 0);
    t.assert.snapshot(result.out);
  });

  it("prints the package's version with --version and exits 0", async () => {
    for (const args of [["--version"], ["validate", "--version"]]) {
      const result = await run(args);
      assert.equal(result.code, 0);
      assert.equal(result.out, `${CLI_VERSION}\n`);
      assert.equal(result.err, "");
    }
  });

  for (const [args, message] of [
    [[], /Usage: keelson/],
    [["-v"], /Unknown option '-v'/],
    [["install"], /unknown command "install"/],
    [["source"], /unknown command "source"/],
    [["source", "rename"], /unknown command "source rename"/],
    [["validate"], /give exactly one path/],
    [["validate", "a", "b"], /give exactly one path/],
    [["validate", ".", "--colour"], /Unknown option '--colour'/],
  ] as const) {
    it(`exits 2 for: keelson ${args.join(" ")}`, async () => {
      const result = await run([...args]);
      assert.equal(result.code, 2);
      assert.match(result.err, message);
    });
  }

  it("refuses a Node older than the CLI's floor", async () => {
    const result = await run(["validate", "."], "22.12.0");
    assert.equal(result.code, 2);
    assert.match(result.err, /needs Node 24 or later; this is Node 22\.12\.0/);
  });
});

describe("command table", () => {
  /** Two commands that record what they were given. */
  function table(): { commands: Command[]; calls: [string, CommandInput][] } {
    const calls: [string, CommandInput][] = [];
    const command = (
      name: string,
      options?: Record<string, string>,
    ): Command => ({
      name,
      args: "<thing>",
      summary: `The ${name} command.`,
      ...(options === undefined ? {} : { options }),
      run: (input) => {
        calls.push([name, input]);
        return 0;
      },
    });
    return {
      commands: [command("first", { force: "Force it." }), command("second")],
      calls,
    };
  }

  it("dispatches to the named command with its arguments", async () => {
    const { commands, calls } = table();
    assert.equal(
      (await run(["second", "a", "b"], undefined, commands)).code,
      0,
    );
    assert.deepEqual(
      calls.map(([name, input]) => [name, input.args]),
      [["second", ["a", "b"]]],
    );
  });

  it("parses --yes and --json for every command, before or after its name", async () => {
    const { commands, calls } = table();
    await run(["--yes", "first", "x", "--json"], undefined, commands);
    await run(["second", "x", "--json"], undefined, commands);
    await run(["first", "x"], undefined, commands);
    assert.deepEqual(
      calls.map(([name, input]) => [name, input.globals]),
      [
        ["first", { yes: true, json: true }],
        ["second", { yes: false, json: true }],
        ["first", { yes: false, json: false }],
      ],
    );
  });

  it("accepts a command's own option only for that command", async () => {
    const { commands, calls } = table();
    assert.equal(
      (await run(["first", "--force"], undefined, commands)).code,
      0,
    );
    assert.deepEqual(calls[0]?.[1].options, { force: true });
    const other = await run(["second", "--force"], undefined, commands);
    assert.equal(other.code, 2);
    assert.match(other.err, /Unknown option '--force'/);
  });

  it("lists only the commands in the table in its usage", async () => {
    const { commands } = table();
    const { out } = await run(["--help"], undefined, commands);
    assert.match(out, /^ {2}first <thing> /m);
    assert.match(out, /^ {2}second <thing> /m);
    assert.doesNotMatch(out, /validate/);
  });

  it("prints a command error with its fix and exits 1", async () => {
    const failing: Command = {
      name: "fail",
      args: "",
      summary: "Fails.",
      run: () => {
        throw new CommandError("The thing is broken.", "Fix the thing.", [
          "  detail",
        ]);
      },
    };
    const result = await run(["fail"], undefined, [failing]);
    assert.equal(result.code, 1);
    assert.equal(
      result.err,
      "keelson fail: The thing is broken.\n  detail\nFix the thing.\n",
    );
  });
});

describe("run mode", () => {
  const no = { yes: false, json: false };
  const yes = { yes: true, json: false };
  const terminal = testIo({ terminal: true });

  it("is interactive with a terminal, outside CI and without --yes", () => {
    assert.equal(runMode(no, terminal), "interactive");
  });

  it("accepts the plan with --yes, with or without a terminal", () => {
    assert.equal(runMode(yes, terminal), "yes");
    assert.equal(runMode(yes, testIo({ terminal: false })), "yes");
  });

  it("has no terminal when stdin or stdout is not a terminal", () => {
    assert.equal(runMode(no, testIo({ terminal: false })), "no-terminal");
  });

  it("counts CI as having no terminal", () => {
    const ci = testIo({ terminal: true, env: { CI: "true" } });
    assert.equal(runMode(no, ci), "no-terminal");
  });
});
