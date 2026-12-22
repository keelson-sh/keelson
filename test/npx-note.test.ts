// The closing note of a run through npx without an install
// (docs/spec/cli.md, "Common behavior"; ADR 0104).

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CommandError,
  type Command,
  type CommandIo,
} from "../src/cli/command.ts";
import { main } from "../src/cli/main.ts";
import { NPX_NOTE, runsFromNpxCache } from "../src/cli/npx-note.ts";
import { root, run as runIn, setup } from "./repo-helpers.ts";

/** A command that prints `out` and `err`, or throws `error`, and exits 0. */
function command(
  name: string,
  does: { out?: string; err?: string; error?: CommandError },
): Command {
  return {
    name,
    args: "",
    summary: `The ${name} command.`,
    run: (_input, io) => {
      if (does.out !== undefined) io.out(does.out);
      if (does.err !== undefined) io.err(does.err);
      if (does.error !== undefined) throw does.error;
      return 0;
    },
  };
}

const COMMANDS: readonly Command[] = [
  command("hint", { out: "Next, run keelson quiet.\n" }),
  command("quiet", { out: "Done.\n" }),
  command("warn", { err: "Run keelson hint, then keelson quiet.\n" }),
  command("fail", {
    error: new CommandError("The thing is broken.", "Run keelson hint."),
  }),
  command("stop", {
    error: new CommandError("The thing is broken.", "Fix the thing."),
  }),
  command("scoped", { out: "Run npx @keelson-sh/keelson quiet.\n" }),
  command("prose", { out: "The keelson file lists no agents.\n" }),
];

async function run(
  args: string[],
  fromNpxCache: boolean | undefined,
): Promise<{ code: number; out: string; err: string }> {
  const printed = { out: "", err: "" };
  const io: CommandIo = {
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
    ...(fromNpxCache === undefined ? {} : { fromNpxCache }),
  };
  const code = await main(args, io, undefined, COMMANDS);
  return { code, ...printed };
}

describe("runsFromNpxCache", () => {
  it("is true for a file in npm's npx cache, with either path separator", () => {
    for (const entry of [
      "/home/user/.npm/_npx/2654b22c5cb8c616/node_modules/@keelson-sh/keelson/dist/cli/bin.js",
      "C:\\Users\\user\\AppData\\Local\\npm-cache\\_npx\\2654b22c5cb8c616\\node_modules\\@keelson-sh\\keelson\\dist\\cli\\bin.js",
    ])
      assert.equal(runsFromNpxCache(entry), true, entry);
  });

  it("is false for an install in a project, a global install and a checkout", () => {
    for (const entry of [
      "/work/shop/node_modules/@keelson-sh/keelson/dist/cli/bin.js",
      "/usr/local/lib/node_modules/@keelson-sh/keelson/dist/cli/bin.js",
      "/work/keelson/dist/cli/bin.js",
      "/work/my_npx/node_modules/@keelson-sh/keelson/dist/cli/bin.js",
    ])
      assert.equal(runsFromNpxCache(entry), false, entry);
  });
});

describe("a run from the npx cache", () => {
  it("ends with the note on standard error when its output names a command", async (t) => {
    const result = await run(["hint"], true);
    assert.equal(result.code, 0);
    assert.equal(result.out, "Next, run keelson quiet.\n");
    assert.equal(result.err, NPX_NOTE);
    t.assert.snapshot(result.err);
  });

  it("prints the note once, after everything else, however many commands are named", async () => {
    const result = await run(["warn"], true);
    assert.equal(
      result.err,
      `Run keelson hint, then keelson quiet.\n${NPX_NOTE}`,
    );
  });

  it("adds nothing when the output names no command", async () => {
    for (const name of ["quiet", "prose", "scoped"]) {
      const result = await run([name], true);
      assert.equal(result.err, "", name);
    }
  });

  it("adds nothing with --json", async () => {
    const result = await run(["hint", "--json"], true);
    assert.equal(result.err, "");
  });

  it("ends an error whose fix names a command with the note, and keeps exit 1", async () => {
    const result = await run(["fail"], true);
    assert.equal(result.code, 1);
    assert.equal(
      result.err,
      `keelson fail: The thing is broken.\nRun keelson hint.\n${NPX_NOTE}`,
    );
  });

  it("does not take the command name that starts an error line for a command to run", async () => {
    const result = await run(["stop"], true);
    assert.equal(
      result.err,
      "keelson stop: The thing is broken.\nFix the thing.\n",
    );
  });

  it("ends init's refusal of a folder with code, which names adopt, with the note", async () => {
    const repo = setup({ "index.js": "" });
    const result = await runIn(repo, ["init"], { io: { fromNpxCache: true } });
    assert.equal(result.code, 1);
    assert.ok(result.err.endsWith(NPX_NOTE));
  });
});

describe("a run from an install", () => {
  it("prints no note, whatever its output names", async () => {
    for (const fromNpxCache of [false, undefined]) {
      for (const name of ["hint", "warn", "fail"]) {
        const result = await run([name], fromNpxCache);
        assert.doesNotMatch(result.err, /npx/, name);
      }
    }
  });
});
