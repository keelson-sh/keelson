// The init command: `keelson init` (docs/spec/cli.md#init, ADR 0077). It
// sets up keelson in a new folder: it refuses a folder keelson already set
// up and one that holds more than a new repository does, asks for the
// agents, the recommended set or core only (ADR 0091), and offers a git
// repository in a terminal, installs the chosen bundles from the official
// catalog, writes the facts skeleton, the keelson file and everything sync
// writes in one plan, all or nothing, and prints how to start kickoff. It
// follows adopt's pattern (src/cli/adopt.ts).

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { KeelsonConfig } from "../formats/config.ts";
import { FACTS_PATH } from "../formats/facts.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  renderConfig,
} from "../formats/keelson-files.ts";
import type { LockedPack } from "../formats/lockfile.ts";
import { askAgents, OFFICIAL_URL, own } from "./adopt.ts";
import { readMembers, settleMembers } from "./adopt-packs.ts";
import { formatReport, listed, reportData } from "./agent-report.ts";
import {
  CommandError,
  runMode,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { withBundle } from "./config-edits.ts";
import { withFactsCheck, withOneFactsChange } from "./facts-check.ts";
import { generatedFiles, type Generated } from "./generated.ts";
import { runGit } from "./git.ts";
import {
  dateOf,
  memberNotes,
  questionOf,
  type Member,
} from "./install-members.ts";
import type { InstallPlan } from "./install-plan.ts";
import { packReader } from "./pack-reader.ts";
import { runPlan, type Plan } from "./plan.ts";
import type { FileChange } from "./writer.ts";

/** The bundle init always installs. */
const CORE = "official/core";

/** The recommended set: core and the everyday engineering packs (ADR 0091). */
const RECOMMENDED = [CORE, "official/software-engineering"];

/** The question that picks the recommended set or core only. */
const SET_QUESTION =
  "Install the recommended set (core + software-engineering) or core only? 1 for the recommended set, 2 for core only, Enter for 1.";

/** The facts skeleton: a facts file with only its format number. */
const FACTS_SKELETON = `${JSON.stringify({ schema: 1 }, null, 2)}\n`;

/** How many of a folder's other paths the refusal names. */
const NAMED = 5;

/** Whether `name`, at the folder's top level, is what a new repository may hold. */
function isNewRepositoryFile(name: string): boolean {
  return (
    name === ".git" ||
    name.startsWith("README") ||
    name.startsWith("LICENSE") ||
    name.startsWith("COPYING") ||
    [".gitignore", ".gitattributes", ".editorconfig", ".DS_Store"].includes(
      name,
    )
  );
}

/**
 * Refuses a folder keelson already set up, then one that holds anything a
 * new repository does not, naming the first few of those paths.
 */
function refuseFolder(root: string): void {
  if (
    existsSync(join(root, CONFIG_PATH)) ||
    existsSync(join(root, LOCKFILE_PATH))
  )
    throw new CommandError(
      "This folder already has keelson's files, so it is already set up.",
      "Use keelson add to install packs, or keelson sync to write the agents' files again.",
    );
  const other = readdirSync(root, { withFileTypes: true })
    .filter((entry) => !isNewRepositoryFile(entry.name))
    .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
    .sort();
  if (other.length === 0) return;
  throw new CommandError(
    "This folder already holds files a new repository does not, so init stops.",
    "Run keelson adopt to bring an existing repository under keelson.",
    [
      ...other.slice(0, NAMED).map((path) => `  ${path}`),
      ...(other.length > NAMED ? [`  and ${other.length - NAMED} more`] : []),
    ],
  );
}

/** Whether `root` is inside a git work tree; false when git cannot tell. */
async function inGitRepository(root: string, io: CommandIo): Promise<boolean> {
  try {
    await runGit(["rev-parse", "--is-inside-work-tree"], {
      env: io.env,
      cwd: root,
      failure: { message: "", fix: "" },
    });
    return true;
  } catch {
    return false;
  }
}

/** The line that says how to start kickoff with the agents `agents`. */
export function kickoffLine(agents: readonly string[]): string {
  if (agents.length === 0)
    return "To start kickoff, add the agent you use with keelson agents add <id>, then open it in this folder and ask it to run the kickoff skill.";
  return `To start kickoff, open ${listed(agents, "or")} in this folder and ask it to run the kickoff skill.`;
}

/**
 * The bundles to install: core only with `--core-only`; otherwise, in a
 * terminal, the person's answer to the set question, asked again until it
 * is 1, 2 or Enter; otherwise the recommended set, the default (ADR 0091).
 */
async function pickBundles(
  coreOnly: boolean,
  interactive: boolean,
  io: CommandIo,
): Promise<string[]> {
  if (coreOnly) return [CORE];
  if (!interactive) return RECOMMENDED;
  for (;;) {
    const answer = (await io.prompt(SET_QUESTION)).trim();
    if (answer === "" || answer === "1") return RECOMMENDED;
    if (answer === "2") return [CORE];
    io.err(`There is no choice numbered ${answer}; answer 1 or 2.\n`);
  }
}

/**
 * Plans setting up keelson in the folder `io.cwd` and applies it through
 * runPlan; then, when the person asked for one, creates the git
 * repository.
 */
async function init(
  globals: GlobalOptions,
  coreOnly: boolean,
  io: CommandIo,
): Promise<number> {
  const root = io.cwd;
  refuseFolder(root);
  const interactive = runMode(globals, io) === "interactive";
  const say = (lines: readonly string[]): void => {
    if (lines.length === 0) return;
    if (!globals.json) io.out(`${lines.join("\n")}\n`);
    else if (interactive) io.err(`${lines.join("\n")}\n`);
  };

  const agents = interactive ? await askAgents(io) : [];
  const bundles = await pickBundles(coreOnly, interactive, io);
  const hasGit = await inGitRepository(root, io);
  const createGit =
    !hasGit &&
    interactive &&
    (await io.ask("Create a git repository in this folder?"));

  const config: KeelsonConfig = {
    schema: 1,
    agents,
    sources: { official: OFFICIAL_URL },
  };
  // init writes no keelson file before its plan, so a read failure's fix
  // names the official catalog rather than the keelson file.
  const read = await readMembers(
    config,
    { packs: [], bundles },
    packReader(config, undefined, io),
  ).catch((error: unknown) => {
    if (!(error instanceof CommandError)) throw error;
    throw new CommandError(
      error.message,
      `Check that your git can read the official catalog, ${OFFICIAL_URL}, then run keelson init again.`,
      error.details,
    );
  });
  const build = (
    members: Member[],
    installs: InstallPlan[],
  ): { changes: FileChange[]; generated: Generated } => {
    const packs: Record<string, LockedPack> = {};
    members.forEach((member, i) => {
      const { entry } = installs[i] as InstallPlan;
      packs[member.name] =
        member.reason?.kind === "bundle"
          ? { ...entry, via: member.reason.by }
          : entry;
    });
    const next = bundles.reduce(withBundle, config);
    const ownChanges: FileChange[] = [
      ...own(root, FACTS_PATH, FACTS_SKELETON),
      ...own(root, CONFIG_PATH, renderConfig(next)),
      ...installs.flatMap((install) => install.changes),
    ];
    const generated = generatedFiles({
      root,
      lockfile: undefined,
      config: next,
      packs,
      bundles: read.bundles,
      changes: ownChanges,
    });
    return { changes: [...ownChanges, ...generated.changes], generated };
  };
  const result = await settleMembers(
    [...read.members.values()],
    {
      root,
      date: dateOf(io.clock?.() ?? new Date()),
      moved: [],
      skillsLock: [],
      interactive,
      json: globals.json,
      io,
      say,
    },
    build,
  );
  const { generated } = result.built;

  const notes: string[] = [];
  if (agents.length === 0)
    notes.push(
      "The keelson file lists no agents; add each agent the project uses with keelson agents add <id>.",
    );
  if (!hasGit && !createGit)
    notes.push(
      "This folder is not in a git repository, and init creates none; create one with git init.",
    );
  const base: Plan = {
    changes: result.built.changes,
    ...(createGit
      ? {
          steps: ["Create a git repository: git init"],
          apply: async (): Promise<void> => {
            await runGit(["init", "--quiet"], {
              env: io.env,
              cwd: root,
              failure: {
                message:
                  "git init failed, so this folder has no git repository.",
                fix: "Run git init in this folder yourself.",
              },
            });
          },
        }
      : {}),
    report: formatReport(generated.report),
    notes: [
      ...notes,
      ...result.notes,
      ...result.members.flatMap((member, i) =>
        memberNotes(member, result.installs[i] as InstallPlan),
      ),
      ...generated.notes,
      ...generated.report.notes,
    ],
    warnings: [
      ...result.installs.flatMap((install) => install.warnings),
      ...generated.warnings,
    ],
    questions: result.members.flatMap((member, i) =>
      (result.installs[i] as InstallPlan).prompts.map((prompt) =>
        questionOf(member.name, prompt),
      ),
    ),
    done: ["Done. Review the files, then commit them.", kickoffLine(agents)],
    data: {
      agents,
      git: hasGit ? "existing" : createGit ? "created" : "none",
      installed: result.members.map((member) => member.name),
      skillFolders: generated.adapters.skillFolders,
      duplicateSkills: generated.adapters.duplicates,
      ...reportData(generated.report),
    },
  };
  const checked = await withFactsCheck(
    base,
    result.members.map((member, i) => [
      member.name,
      (result.installs[i] as InstallPlan).entry,
    ]),
    { interactive, io, facts: { schema: 1 } },
  );
  return (await runPlan(withOneFactsChange(checked), globals, io)).exitCode;
}

export const initCommand: Command = {
  name: "init",
  args: "",
  summary:
    "Set up keelson in a new folder: install the recommended set or core only, write the agents' files and say how to start kickoff.",
  options: {
    "core-only": "Install the core bundle only, without asking.",
  },
  run({ args, options, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson init: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return init(globals, options["core-only"] === true, io);
  },
};
