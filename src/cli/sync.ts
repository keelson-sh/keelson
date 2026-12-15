// The sync command: `keelson sync` (docs/spec/cli.md#sync). It regenerates
// every adapter file from the canonical content and the agent table, with
// the runner and the `.gitattributes` block, and rewrites the lockfile's
// `adapters` and `agentTable`, all or nothing. It works from the lockfile,
// the keelson file and what is on disk; it does not rebuild the lockfile's
// pack entries, which needs the packs' sources.

import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { generatedFiles } from "./generated.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting } from "./repository.ts";

/** `a`, `a and b`, `a, b and c`. */
function listed(items: readonly string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) as string}`;
}

/**
 * Plans the sync of the repository at `io.cwd` and applies it through
 * runPlan. Refuses a repository without a keelson file, which names no
 * agents. The plan notes when the agent table's date differs from the
 * lockfile's `agentTable`, and names the agents that may load a skill
 * twice (docs/spec/adapters.md#no-skill-loaded-twice).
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
  const { skillFolders, duplicates } = generated.adapters;
  const notes: string[] = [];
  const date = generated.lockfile.agentTable;
  if (lockfile !== undefined && lockfile.agentTable !== date) {
    notes.push(
      `keelson's agent table changed from ${lockfile.agentTable} to ${date}, so the adapter files change because of the agent table, not because of a pack.`,
    );
  }
  if (duplicates.length > 0) {
    notes.push(
      `Skills are in ${listed(skillFolders.map((folder) => `${folder}/`))}, and it is not known whether each of these agents loads a skill found in more than one of them once or twice: ${duplicates.join(", ")}.`,
    );
  }
  const plan: Plan = {
    changes: generated.changes,
    notes,
    warnings: [],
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
