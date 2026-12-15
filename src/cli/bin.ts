#!/usr/bin/env node
// The `keelson` executable: wires the command io to the real process.

import { createInterface } from "node:readline/promises";
import { main } from "./main.ts";

/** Asks on the terminal; only "y" or "yes" is yes. Ctrl-C or Ctrl-D is no. */
async function ask(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  rl.on("SIGINT", () => {
    rl.close();
  });
  try {
    const answer = await new Promise<string>((resolve) => {
      rl.once("close", () => {
        resolve("");
      });
      rl.question(`${question} [y/N] `).then(resolve, () => {
        resolve("");
      });
    });
    return /^y(?:es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

process.exitCode = await main(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  terminal: process.stdin.isTTY && process.stdout.isTTY,
  env: process.env,
  cwd: process.cwd(),
  ask,
});
