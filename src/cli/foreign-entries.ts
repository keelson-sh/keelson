// Entries keelson did not write under the names it writes
// (docs/spec/adapters.md#mcp-config, docs/spec/adapters.md#hook-config): the
// MCP and hook writers refuse them with this error, which names each one and
// says whether it already holds what keelson would write. `adopt` settles
// them (ADR 0068); every other command shows the refusal.

import { CommandError } from "./command.ts";

/** An entry a file holds, under a name keelson writes, that keelson did not write. */
export interface ForeignEntry {
  readonly kind: "mcp" | "hook";
  /** The entry's `adapters` key, such as `.mcp.json#mcp/mcpServers/example`. */
  readonly key: string;
  /** The file that holds it. */
  readonly path: string;
  /** The MCP server's name, or the agent's event name for a hook entry. */
  readonly name: string;
  /** True when it holds exactly what keelson would write there. */
  readonly same: boolean;
}

/** The refusal of entries keelson did not write, with each one as data. */
export class ForeignEntriesError extends CommandError {
  readonly entries: readonly ForeignEntry[];
  constructor(
    message: string,
    fix: string,
    details: readonly string[],
    entries: readonly ForeignEntry[],
  ) {
    super(message, fix, details);
    this.entries = entries;
  }
}
