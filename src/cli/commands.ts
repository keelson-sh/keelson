// The CLI's command table. A command exists when it is listed here; the usage
// text is generated from this list.

import { addCommand } from "./add.ts";
import type { Command } from "./command.ts";
import { removeCommand } from "./remove.ts";
import {
  sourceAddCommand,
  sourceListCommand,
  sourceRemoveCommand,
} from "./source.ts";
import { validateCommand } from "./validate.ts";

export const COMMANDS: readonly Command[] = [
  addCommand,
  removeCommand,
  sourceAddCommand,
  sourceRemoveCommand,
  sourceListCommand,
  validateCommand,
];
