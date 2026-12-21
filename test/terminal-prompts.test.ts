import assert from "node:assert/strict";
import { PassThrough, Writable } from "node:stream";
import { describe, it } from "node:test";
import { CommandError } from "../src/cli/command.ts";
import { terminalPrompts } from "../src/cli/terminal-prompts.ts";

const DOWN = "\u001b[B";
const ENTER = "\r";
const SPACE = " ";
const CTRL_C = "\u0003";
const TAB = "\t";

/**
 * The prompts on a fake terminal, and a function that answers the next
 * question by typing `keys` once it is drawn, and what was drawn.
 */
function fakeTerminal(): {
  prompts: ReturnType<typeof terminalPrompts>;
  type: (keys: readonly string[]) => void;
  drawn: () => string;
} {
  const input = new PassThrough();
  let drawn = "";
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      drawn += chunk.toString();
      done();
    },
  });
  return {
    prompts: terminalPrompts(input, output),
    type: (keys) => {
      setImmediate(() => {
        for (const key of keys) input.write(key);
      });
    },
    drawn: () => drawn,
  };
}

const choices = [
  { value: "a", label: "Alpha", hint: "first" },
  { value: "b" },
  { value: "c", label: "Gamma" },
];

describe("terminal prompts", () => {
  it("picks the entry the arrow keys move to, and draws labels and hints on the given stream", async () => {
    const { prompts, type, drawn } = fakeTerminal();
    type([DOWN, ENTER]);
    assert.equal(await prompts.select("Which?", choices), "b");
    assert.match(drawn(), /Which\?/);
    assert.match(drawn(), /Alpha/);
    assert.match(drawn(), /first/);
  });

  it("returns the ticked entries in list order", async () => {
    const { prompts, type } = fakeTerminal();
    type([DOWN, DOWN, SPACE, DOWN, SPACE, ENTER]);
    assert.deepEqual(await prompts.multiselect("Which?", choices), ["a", "c"]);
  });

  it("goes on with nothing ticked", async () => {
    const { prompts, type } = fakeTerminal();
    type([ENTER]);
    assert.deepEqual(await prompts.multiselect("Which?", choices), []);
  });

  it("filters the list by what is typed when asked to search", async () => {
    const { prompts, type } = fakeTerminal();
    type(["g", "a", "m", TAB, ENTER]);
    const picked = await prompts.multiselect("Which?", choices, {
      search: true,
    });
    assert.deepEqual(picked, ["c"]);
  });

  it("answers a yes/no question with its initial answer on Enter", async () => {
    const yes = fakeTerminal();
    yes.type([ENTER]);
    assert.equal(await yes.prompts.ask("Go on?", true), true);
    const no = fakeTerminal();
    no.type([ENTER]);
    assert.equal(await no.prompts.ask("Go on?"), false);
  });

  it("reads a line of text", async () => {
    const { prompts, type } = fakeTerminal();
    type(["g", "i", "t", "l", "a", "b", ENTER]);
    assert.equal(await prompts.prompt("Which tracker?"), "gitlab");
  });

  it("stops the command on Ctrl-C, whatever the question", async () => {
    const terminal = fakeTerminal();
    const questions = [
      () => terminal.prompts.ask("Go on?", true),
      () => terminal.prompts.prompt("Name?"),
      () => terminal.prompts.select("Which?", choices),
      () => terminal.prompts.multiselect("Which?", choices),
      () => terminal.prompts.multiselect("Which?", choices, { search: true }),
    ];
    for (const question of questions) {
      terminal.type([CTRL_C]);
      await assert.rejects(question(), CommandError);
    }
  });
});
