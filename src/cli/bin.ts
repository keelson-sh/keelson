#!/usr/bin/env node
// The `keelson` executable: wires the command io to the real process.

import { createInterface } from "node:readline/promises";
import { main } from "./main.ts";

/** Reads one line on the terminal after `text`; Ctrl-C or Ctrl-D gives "". */
async function readLine(text: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  rl.on("SIGINT", () => {
    rl.close();
  });
  try {
    return await new Promise<string>((resolve) => {
      rl.once("close", () => {
        resolve("");
      });
      rl.question(text).then(resolve, () => {
        resolve("");
      });
    });
  } finally {
    rl.close();
  }
}

/** Asks on the terminal; only "y" or "yes" is yes. Ctrl-C or Ctrl-D is no. */
async function ask(question: string): Promise<boolean> {
  return /^y(?:es)?$/i.test((await readLine(`${question} [y/N] `)).trim());
}

/** Asks for a line of text on the terminal; Ctrl-C or Ctrl-D gives "". */
function prompt(question: string): Promise<string> {
  return readLine(`${question} `);
}

process.exitCode = await main(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  terminal: process.stdin.isTTY && process.stdout.isTTY,
  env: process.env,
  cwd: process.cwd(),
  ask,
  prompt,
});
