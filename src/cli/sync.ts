// The sync command: `keelson sync` (docs/spec/cli.md#sync). It regenerates
// every adapter file from the canonical content and the agent table, with
// the runner and the `.gitattributes` block, and rewrites the lockfile's
// `adapters` and `agentTable`, all or nothing. It works from the lockfile,
// the keelson file and what is on disk; it does not rebuild the lockfile's
// pack entries, which needs the packs' sources.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { ENTRY_PATH } from "../formats/entry-block.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { generatedFiles } from "./generated.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";

/**
 * The file Codex reads in place of `AGENTS.md` when it exists
 * (docs/spec/adapters.md#support-matrix). keelson does not write it.
 */
const OVERRIDE_PATH = "AGENTS.override.md";

/** `a`, `a and b`, `a, b and c`. */
function listed(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) as string}`;
}

/**
 * Plans the sync of the repository at `io.cwd` and applies it through
 * runPlan. Refuses a repository without a keelson file, which names no
 * agents. The plan notes when the agent table's date differs from the
 * lockfile's `agentTable`, names the agents that may load a skill twice
 * (docs/spec/adapters.md#no-skill-loaded-twice) and each agent that reads
 * the MCP servers from two files (C46), and says when
 * `AGENTS.override.md` exists, which hides the keelson block from Codex.
 */
async function sync(globals: GlobalOptions, io: CommandIo): Promise<number> {
  const { config, lockfile } = loadForWriting(io.cwd);
  if (config === undefined) {
    throw new CommandError(
      "This repository has no keelson file, so keelson does not know which agents it uses.",
      "Create the keelson file with keelson source add, list the project's agents in its agents field, then run keelson sync again.",
    );
  }
  const generated = generatedFiles({
    root: io.cwd,
    lockfile,
    config,
    packs: lockfile?.packs ?? {},
    changes: [],
  });
  const { skillFolders, duplicates, mcp, mcpDuplicates } = generated.adapters;
  const notes: string[] = [...generated.notes];
  const date = generated.lockfile.agentTable;
  if (lockfile !== undefined && lockfile.agentTable !== date) {
    notes.push(
      `keelson's agent table changed from ${lockfile.agentTable} to ${date}, so the adapter files change because of the agent table, not because of a pack.`,
    );
  }
  if (existsSync(join(io.cwd, OVERRIDE_PATH))) {
    notes.push(
      `${OVERRIDE_PATH} exists, and Codex reads it in place of ${ENTRY_PATH}, so Codex does not see the keelson block; keelson does not write ${OVERRIDE_PATH}.`,
    );
  }
  if (duplicates.length > 0) {
    notes.push(
      `Skills are in ${listed(skillFolders.map((folder) => `${folder}/`))}, and it is not known whether each of these agents loads a skill found in more than one of them once or twice: ${duplicates.join(", ")}.`,
    );
  }
  for (const agent of mcpDuplicates) {
    const files = mcp
      .filter((file) => file.agents.includes(agent))
      .map((file) => file.path);
    notes.push(
      `${agent} reads the MCP servers from both ${listed(files)}, which keelson writes for other agents, so it may start each server twice.`,
    );
  }
  const plan: Plan = {
    changes: generated.changes,
    notes,
    warnings: generated.warnings,
    data: { skillFolders, duplicateSkills: duplicates },
  };
  return (await runPlan(plan, globals, io)).exitCode;
}

export const syncCommand: Command = {
  name: "sync",
  args: "",
  summary:
    "Regenerate the adapter files, the runner and the .gitattributes block from the skills and the agents.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson sync: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return sync(globals, io);
  },
};
