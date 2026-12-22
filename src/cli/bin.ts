#!/usr/bin/env node
// The `keelson` executable: wires the command io to the real process.

import { fileURLToPath } from "node:url";
import { main } from "./main.ts";
import { runsFromNpxCache } from "./npx-note.ts";
import { terminalPrompts } from "./terminal-prompts.ts";

process.exitCode = await main(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  terminal: process.stdin.isTTY && process.stdout.isTTY,
  env: process.env,
  cwd: process.cwd(),
  fromNpxCache: runsFromNpxCache(fileURLToPath(import.meta.url)),
  ...terminalPrompts(process.stdin, process.stderr),
});
