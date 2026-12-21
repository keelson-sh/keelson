#!/usr/bin/env node
// The `keelson` executable: wires the command io to the real process.

import { main } from "./main.ts";
import { terminalPrompts } from "./terminal-prompts.ts";

process.exitCode = await main(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  terminal: process.stdin.isTTY && process.stdout.isTTY,
  env: process.env,
  cwd: process.cwd(),
  ...terminalPrompts(process.stdin, process.stderr),
});
