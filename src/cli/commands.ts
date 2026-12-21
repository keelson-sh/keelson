// The CLI's command table. A command exists when it is listed here; the usage
// text is generated from this list.

import { addCommand } from "./add.ts";
import { adoptCommand } from "./adopt.ts";
import {
  agentsAddCommand,
  agentsCommand,
  agentsKnownCommand,
  agentsRemoveCommand,
} from "./agents.ts";
import { browseCommand } from "./browse.ts";
import { checksCommand } from "./checks.ts";
import type { Command } from "./command.ts";
import { factsCommand, factsSetCommand } from "./facts.ts";
import { initCommand } from "./init.ts";
import { forkCommand } from "./fork.ts";
import { forkDiffCommand, forkUpstreamCommand } from "./fork-diff.ts";
import { listCommand } from "./list.ts";
import { releaseCommand } from "./release.ts";
import { removeCommand } from "./remove.ts";
import { repairCommand } from "./repair.ts";
import { outdatedCommand, updateCommand } from "./update.ts";
import {
  sourceAddCommand,
  sourceListCommand,
  sourceRemoveCommand,
} from "./source.ts";
import { syncCommand } from "./sync.ts";
import { validateCommand } from "./validate.ts";
import { verifyCommand } from "./verify.ts";
import { whyCommand } from "./why.ts";

export const COMMANDS: readonly Command[] = [
  initCommand,
  adoptCommand,
  addCommand,
  removeCommand,
  updateCommand,
  outdatedCommand,
  listCommand,
  whyCommand,
  browseCommand,
  syncCommand,
  verifyCommand,
  repairCommand,
  checksCommand,
  forkCommand,
  forkDiffCommand,
  forkUpstreamCommand,
  sourceAddCommand,
  sourceRemoveCommand,
  sourceListCommand,
  agentsCommand,
  agentsKnownCommand,
  agentsAddCommand,
  agentsRemoveCommand,
  factsCommand,
  factsSetCommand,
  validateCommand,
  releaseCommand,
];
