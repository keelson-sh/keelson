// The init command: `keelson init` (docs/spec/cli.md#init, ADR 0077). It
// sets up keelson in a new folder: it refuses a folder keelson already set
// up and one that holds more than a new repository does, asks for the
// agents and the bundles besides core (ADR 0096), and offers a git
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
import { catalogBundles, pickBundles } from "./init-bundles.ts";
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
 * Rethrows a failure to read the official catalog with a fix that names
 * the catalog: init writes no keelson file before its plan.
 */
function catalogFailure(error: unknown): never {
  if (!(error instanceof CommandError)) throw error;
  throw new CommandError(
    error.message,
    `Check that your git can read the official catalog, ${OFFICIAL_URL}, then run keelson init again.`,
    error.details,
  );
}

/**
 * Plans setting up keelson in the folder `io.cwd` and applies it through
 * runPlan; then, when the person asked for one, creates the git
 * repository.
 */
async function init(
  globals: GlobalOptions,
  options: { readonly coreOnly: boolean; readonly bundles?: string },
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
  // The catalog's bundles are read only when the person or --bundles
  // chooses from them: each costs a fetch.
  const choosing =
    !options.coreOnly && (options.bundles !== undefined || interactive);
  if (choosing && interactive)
    io.err("Reading the official catalog's bundles…\n");
  const catalog = choosing
    ? await catalogBundles(
        { name: "official", location: OFFICIAL_URL },
        io,
      ).catch(catalogFailure)
    : [];
  const bundles = await pickBundles(
    { coreOnly: options.coreOnly, named: options.bundles, interactive },
    catalog,
    io,
  );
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
  const read = await readMembers(
    config,
    { packs: [], bundles },
    packReader(config, undefined, io),
  ).catch(catalogFailure);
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
    "Set up keelson in a new folder: install core and the bundles you pick, write the agents' files and say how to start kickoff.",
  options: {
    "core-only": "Install the core bundle only, without asking.",
  },
  valueOptions: {
    bundles: {
      value: "<names>",
      description:
        "Install core and these bundles of the official catalog, separated by commas, without asking.",
    },
  },
  run({ args, options, values, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson init: takes no arguments.\n\n${usage}`);
      return 2;
    }
    const coreOnly = options["core-only"] === true;
    const bundles = values?.bundles;
    if (coreOnly && bundles !== undefined) {
      io.err(
        `keelson init: give --core-only or --bundles, not both.\n\n${usage}`,
      );
      return 2;
    }
    return init(
      globals,
      { coreOnly, ...(bundles === undefined ? {} : { bundles }) },
      io,
    );
  },
};
