// The CLI's command table. A command exists when it is listed here; the usage
// text is generated from this list.

import type { Command } from "./command.ts";
import { validateCommand } from "./validate.ts";

export const COMMANDS: readonly Command[] = [validateCommand];
