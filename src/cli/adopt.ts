// The adopt command: `keelson adopt` (docs/spec/cli.md#adopt, ADR 0068).
// It brings an existing repository under keelson: it detects what needs no
// judgment, asks about the symlinks in places keelson writes, shows what
// it found, confirms the agents, settles the facts, and writes the facts
// file, the keelson file, the packs the keelson file lists and the
// suggestions picked (adopt-suggest, adopt-packs) and everything sync
// writes in one plan, all or nothing; then prints the CI step for verify.

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { AgentRow } from "../formats/agent-table.ts";
import type { KeelsonConfig } from "../formats/config.ts";
import { ENTRY_PATH } from "../formats/entry-block.ts";
import { FACTS_PATH, type Facts } from "../formats/facts.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import type { LockedPack, Lockfile } from "../formats/lockfile.ts";
import { OFFICIAL_SOURCE } from "../formats/primitives.ts";
import { secondSkillFolders } from "../runner/skill-copy-plan.ts";
import { detect, type Detection } from "./adopt-detect.ts";
import {
  settleFacts,
  undecidedLine,
  type SettledFacts,
} from "./adopt-facts.ts";
import {
  findLinks,
  isUnder,
  linkReplacements,
  placesFor,
  refuseBadLinks,
  settleSecondFolders,
  type Link,
} from "./adopt-links.ts";
import {
  readMembers,
  settleMembers,
  type MovedSkill,
  type Taken,
} from "./adopt-packs.ts";
import {
  ciLines,
  ciSteps,
  discoverLine,
  findPacksLine,
  pickSuggestions,
  skillsLockNames,
  suggest,
  suggestionLine,
  unreachableLine,
} from "./adopt-suggest.ts";
import { pointerFiles } from "./adapters.ts";
import { formatReport, reportData } from "./agent-report.ts";
import {
  choicesData,
  collisionPolicy,
  collisionsUsage,
  COLLISIONS_OPTION,
  type CollisionPolicy,
} from "./collision-choice.ts";
import { withBundle, withDeclined, withPacks } from "./config-edits.ts";
import { withFactsCheck, withOneFactsChange } from "./facts-check.ts";
import {
  dateOf,
  memberNotes,
  questionOf,
  type Member,
} from "./install-members.ts";
import type { InstallPlan } from "./install-plan.ts";
import { packReader } from "./pack-reader.ts";
import {
  CommandError,
  runMode,
  type Choice,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { factsText } from "./fact-values.ts";
import { generatedFiles, SHIPPED_TABLE, type Generated } from "./generated.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadFacts, loadForWriting } from "./repository.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** The official catalog's URL, written as the source `official` (D5). */
export const OFFICIAL_URL = `https://${OFFICIAL_SOURCE}`;

/** The file Codex reads in place of `AGENTS.md`; keelson does not write it. */
const OVERRIDE_PATH = "AGENTS.override.md";

const table = SHIPPED_TABLE;

/** The links in the places keelson writes for the agents `ids`. */
function linksFor(root: string, ids: readonly string[]): Link[] {
  return findLinks(root, placesFor(ids, table, secondSkillFolders(ids)));
}

/**
 * Asks once about the links of `links` not yet in `asked` (D6): yes, or
 * `--yes`, replaces them; no, or a run without a terminal and without
 * `--yes`, stops adopt with nothing written, naming each.
 */
async function confirmLinks(
  links: readonly Link[],
  asked: Set<string>,
  globals: GlobalOptions,
  io: CommandIo,
  say: (lines: readonly string[]) => void,
): Promise<void> {
  refuseBadLinks(links);
  const fresh = links.filter((link) => !asked.has(link.path));
  if (fresh.length === 0) return;
  for (const link of fresh) asked.add(link.path);
  const named = fresh.map((link) => `symlink: ${link.path}`);
  const mode = runMode(globals, io);
  if (mode === "yes") return;
  if (mode === "interactive") {
    say([
      "These symlinks sit where keelson writes real files, and keelson cannot keep its copies verified beside a symlink:",
      ...named.map((line) => `  ${line}`),
    ]);
    if (await io.ask("Replace these symlinks with real copies?")) return;
  }
  throw new CommandError(
    "Symlinks sit where keelson writes real files, and adopt replaces them only with a yes, so nothing was written.",
    mode === "interactive"
      ? "Run keelson adopt again and answer yes to replace them, or remove them yourself first."
      : "Run keelson adopt again in a terminal, or with --yes to replace them with real copies.",
    named,
  );
}

/** The value of the agents question's entry that opens the full list. */
const OTHER_AGENT = "";

/**
 * A list entry for an agent row: its name, with its id as the hint, and
 * "not tested yet" after the id for a checked row (ADR 0094).
 */
function agentChoice(row: AgentRow): Choice {
  const hint = row.state === "checked" ? `${row.id}, not tested yet` : row.id;
  return row.name === undefined
    ? { value: row.id, ...(row.state === "checked" ? { hint } : {}) }
    : { value: row.id, label: row.name, hint };
}

/**
 * Asks which agents the project uses (ADR 0092): a list to tick from, of
 * the verified rows, then the checked ones, each in table order, and a last
 * entry for another agent. Ticking that one asks again with a list of every
 * other known agent, which typing filters. Nothing ticked is none. init
 * asks it too.
 */
export async function askAgents(io: CommandIo): Promise<string[]> {
  const offered = (["verified", "checked"] as const).flatMap((state) =>
    table.agents.filter((row) => row.state === state),
  );
  const picked = await io.multiselect("Which agents does the project use?", [
    ...offered.map(agentChoice),
    {
      value: OTHER_AGENT,
      label: "Another agent…",
      hint: "every other known agent, none tested yet",
    },
  ]);
  const ids = picked.filter((id) => id !== OTHER_AGENT);
  if (ids.length === picked.length) return ids;
  const others = await io.multiselect(
    "Which other agents does the project use? Type to search.",
    table.agents.filter((row) => !offered.includes(row)).map(agentChoice),
    { search: true },
  );
  return [...ids, ...others];
}

/** What adopt found, one line each, for the person to read before its questions. */
function foundLines(
  detection: Detection,
  config: KeelsonConfig | undefined,
): string[] {
  const lines = ["Found:"];
  if (config !== undefined && config.agents.length > 0)
    lines.push(`  agents, from the keelson file: ${config.agents.join(", ")}`);
  else if (detection.agents.length === 0)
    lines.push("  agents: none the repository is set up for");
  else
    for (const agent of detection.agents)
      lines.push(`  agent ${agent.id}, from ${agent.from.join(", ")}`);
  const managers = detection.root.managers;
  lines.push(
    `  package manager: ${managers.length === 0 ? "none found" : managers.join(" or ")}`,
  );
  if (detection.root.manifests.length > 0)
    lines.push(`  manifests: ${detection.root.manifests.join(", ")}`);
  for (const scope of detection.workspaces)
    lines.push(`  workspace ${scope.path}`);
  const tracker = detection.tracker;
  lines.push(
    `  tracker: ${tracker.state === "known" ? tracker.type : tracker.state === "unknown" ? `the git remote's host ${tracker.host}` : "no git remote"}`,
  );
  if (detection.skills.length > 0)
    lines.push(
      `  skills, kept as the project's own: ${detection.skills.join(", ")}`,
    );
  if (detection.rules.length > 0)
    lines.push(
      `  rules, kept as the project's own: ${detection.rules.join(", ")}`,
    );
  return lines;
}

/** The `detected` part of the `--json` report (ADR 0068). */
function detectedData(
  detection: Detection,
  settled: SettledFacts,
): Record<string, unknown> {
  const root = settled.written.get("") ?? new Map<string, unknown>();
  const commands: Record<string, unknown> = {};
  for (const [key, value] of root)
    if (key.startsWith("commands.")) commands[key.slice(9)] = value;
  const workspaces: Record<string, unknown> = {};
  for (const [path, values] of settled.written)
    if (path !== "") workspaces[path] = Object.fromEntries(values);
  const type = root.get("tracker.type");
  return {
    agents: detection.agents,
    packageManager: root.get("stack.packageManager"),
    manifests: root.get("stack.manifests"),
    commands,
    workspaces,
    tracker:
      type === undefined ? undefined : { type, cli: root.get("tracker.cli") },
    skills: detection.skills,
    rules: detection.rules,
    skillsLock: detection.skillsLock,
  };
}

/** The plan's files for the members that stay, as settling leaves them. */
interface Built {
  readonly changes: FileChange[];
  readonly generated: Generated;
  /** The skills moved into `.agents/skills/`, without those a pack replaces. */
  readonly moved: readonly { from: string; to: string }[];
}

/** A create, change or nothing for `path`, as {@link writeChange} gives. */
export function own(
  root: string,
  path: string,
  content: Uint8Array | string,
): FileChange[] {
  const change = writeChange(root, path, content);
  return change === undefined ? [] : [change];
}

/**
 * Plans adopting the repository at `io.cwd` and applies it through
 * runPlan. Refuses a repository with a lockfile, which keelson already
 * manages.
 */
async function adopt(
  globals: GlobalOptions,
  io: CommandIo,
  policy: CollisionPolicy,
): Promise<number> {
  const root = io.cwd;
  const { config, lockfile } = loadForWriting(root);
  if (lockfile !== undefined) {
    throw new CommandError(
      "This repository already has a keelson lockfile, so keelson already manages it.",
      "Use keelson sync, add, agents or facts set to change its setup.",
    );
  }
  const existingFacts = loadFacts(root);
  const interactive = runMode(globals, io) === "interactive";
  const say = (lines: readonly string[]): void => {
    if (lines.length === 0) return;
    if (!globals.json) io.out(`${lines.join("\n")}\n`);
    else if (interactive) io.err(`${lines.join("\n")}\n`);
  };
  const detection = detect(root, table);
  const keepAgents = config !== undefined && config.agents.length > 0;
  let agents: readonly string[] = keepAgents
    ? config.agents
    : detection.agents.map((agent) => agent.id);

  const asked = new Set<string>();
  await confirmLinks(linksFor(root, agents), asked, globals, io, say);
  say(foundLines(detection, config));
  if (!keepAgents && interactive) {
    const accepted = agents.length > 0 && (await io.ask("Use these agents?"));
    if (!accepted) agents = await askAgents(io);
  }
  const links = linksFor(root, agents);
  await confirmLinks(links, asked, globals, io, say);

  const settled = await settleFacts(detection, existingFacts, io, interactive);
  const next: KeelsonConfig =
    config === undefined
      ? { schema: 1, agents, sources: { official: OFFICIAL_URL } }
      : { ...config, agents };
  const second = secondSkillFolders(agents);
  const pointers = pointerFiles(
    table.agents.filter((row) => agents.includes(row.id)),
  );
  const skills = settleSecondFolders(root, second);
  const moved: MovedSkill[] = skills.moved.map((move) => ({
    ...move,
    files: [...skills.files.keys()]
      .filter((path) => path.startsWith(`${move.to}/`))
      .map((path) => `${move.from}/${path.slice(move.to.length + 1)}`),
  }));

  // Suggestions (D5), then the packs to install: the keelson file's and
  // the suggestions picked in a terminal.
  const suggestions = await suggest(
    next,
    {
      root,
      folders: ["", ...detection.workspaces.map((scope) => scope.path)],
      moved: skills.moved.map((move) =>
        move.to.slice(SKILLS_FOLDER.length + 1),
      ),
      listed: new Set([
        ...(next.packs ?? []),
        ...Object.keys(next.bundles ?? {}),
      ]),
    },
    io,
  );
  say(suggestions.unreachable.map(unreachableLine));
  const picked = interactive
    ? await pickSuggestions(suggestions.suggested, io)
    : [];
  const read = await readMembers(
    next,
    {
      packs: picked.filter((p) => p.kind === "pack").map((p) => p.name),
      bundles: picked.filter((p) => p.kind === "bundle").map((p) => p.name),
    },
    packReader(next, undefined, io),
  );
  const factsFile = factsText(existingFacts, settled.facts);
  const factsChange =
    factsFile === undefined ? [] : own(root, FACTS_PATH, factsFile);

  const linkPaths = links.map((link) => link.path);
  const build = (
    members: Member[],
    installs: InstallPlan[],
    taken: Taken,
  ): Built => {
    const packs: Record<string, LockedPack> = {};
    members.forEach((member, i) => {
      const { entry } = installs[i] as InstallPlan;
      packs[member.name] =
        member.reason?.kind === "bundle"
          ? { ...entry, via: member.reason.by }
          : entry;
    });
    const staying = new Set(members.map((member) => member.name));
    let config = withPacks(
      next,
      members
        .filter((member) => member.reason?.kind !== "bundle")
        .map((member) => member.name),
    );
    for (const bundle of Object.keys(read.bundles)) {
      const declined = [...read.members.values()]
        .filter(
          (m) =>
            m.reason?.kind === "bundle" &&
            m.reason.by === bundle &&
            !staying.has(m.name),
        )
        .map((m) => m.name);
      config = withDeclined(withBundle(config, bundle), bundle, declined);
    }
    const unmoved = (path: string): boolean =>
      [...taken.unmoved].some((folder) => path.startsWith(`${folder}/`));
    const ownChanges: FileChange[] = [
      ...[...linkReplacements(root, links, pointers, second)].map(
        ([path, content]): FileChange => ({ action: "create", path, content }),
      ),
      ...[...skills.files]
        .filter(([path]) => !unmoved(path))
        .map(([path, content]): FileChange => ({
          action: "create",
          path,
          content,
        })),
      ...factsChange,
      ...own(root, CONFIG_PATH, renderConfig(config)),
      ...installs.flatMap((install) => install.changes),
    ];
    // The second folders' files adopt settled count as keelson's copies,
    // and so do the MCP and hook entries it takes or replaces.
    const earlier = {
      schema: 1,
      writtenBy: "",
      agentTable: table.date,
      packs: {},
      adapters: Object.fromEntries(
        [...skills.copies, ...taken.keys].map((key) => [key, ""]),
      ),
    } satisfies Lockfile;
    const generated = generatedFiles({
      root,
      lockfile: earlier,
      config,
      packs,
      bundles: read.bundles,
      changes: ownChanges,
    });

    // A path at or under a replaced link is written as a new file.
    const underLink = (path: string): boolean =>
      linkPaths.some((link) => isUnder(path, link));
    const replaced = new Map<string, Uint8Array | string>();
    const changes: FileChange[] = [];
    for (const change of [...ownChanges, ...generated.changes]) {
      if (!underLink(change.path)) changes.push(change);
      else if (change.action === "create" || change.action === "change")
        replaced.set(change.path, change.content);
    }
    for (const [path, content] of generated.adapters.files)
      if (underLink(path) && !replaced.has(path)) replaced.set(path, content);
    for (const [path, content] of replaced)
      changes.push({ action: "create", path, content });
    return {
      changes,
      generated,
      moved: skills.moved.filter((move) => !taken.unmoved.has(move.to)),
    };
  };
  const result = await settleMembers(
    [...read.members.values()],
    {
      root,
      date: dateOf(io.clock?.() ?? new Date()),
      moved,
      skillsLock: detection.skillsLock ? skillsLockNames(root) : [],
      interactive,
      json: globals.json,
      io,
      policy,
      say,
    },
    build,
  );
  const { generated } = result.built;

  const notes: string[] = [...detection.notes, ...settled.notes];
  for (const move of result.built.moved)
    notes.push(
      `${move.from} moves to ${move.to}, as the project's own skill, and keelson copies it back to ${move.from}.`,
    );
  if (detection.skillsLock)
    notes.push(
      "skills-lock.json lists skills the skills CLI installed; they stay with the skills CLI, and keelson only copies them during sync.",
    );
  if (agents.length === 0)
    notes.push(
      "The keelson file lists no agents; add each agent the project uses with keelson agents add <id>.",
    );
  if (existsSync(join(root, OVERRIDE_PATH)))
    notes.push(
      `${OVERRIDE_PATH} exists, and Codex reads it in place of ${ENTRY_PATH}, so Codex does not see the keelson block; keelson does not write ${OVERRIDE_PATH}.`,
    );
  notes.push(...result.notes);
  if (!interactive)
    for (const item of suggestions.suggested)
      notes.push(
        `Suggested: ${suggestionLine(item)}; ${item.kind === "bundle" ? "subscribe to it" : "install it"} with keelson add ${item.name}.`,
      );
  const left = settled.undecided.map(undecidedLine);
  const { skillFolders, duplicates } = generated.adapters;
  const installed = result.members.map((member) => member.name);
  const ci = ciSteps(root);
  const discover = discoverLine(suggestions.discover, new Set(installed));
  const findPacks = findPacksLine(suggestions.findPacks, new Set(installed));
  const base: Plan = {
    summary:
      left.length === 0
        ? []
        : [
            "Facts left out; a skill asks for each one when it needs it:",
            ...left.map((line) => `  ${line}`),
          ],
    unlinks: linkPaths,
    changes: result.built.changes,
    report: formatReport(generated.report),
    notes: [
      ...notes,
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
    done: [
      "Done. Review the diff, then commit it.",
      ...ciLines(ci),
      ...(discover === undefined ? [] : [discover]),
      ...(findPacks === undefined ? [] : [findPacks]),
    ],
    data: {
      detected: detectedData(detection, settled),
      undecided: settled.undecided,
      symlinks: linkPaths,
      moved: result.built.moved,
      suggested: suggestions.suggested,
      unreachable: suggestions.unreachable,
      installed,
      collisions: choicesData(result.choices),
      ci,
      skillFolders,
      duplicateSkills: duplicates,
      ...reportData(generated.report),
    },
  };
  const checked =
    result.members.length === 0
      ? base
      : await withFactsCheck(
          base,
          result.members.map((member, i) => [
            member.name,
            (result.installs[i] as InstallPlan).entry,
          ]),
          { interactive, io, facts: settled.facts as unknown as Facts },
        );
  // The facts check's answers, when it took any, replace adopt's facts file.
  const plan = withOneFactsChange(checked);
  return (await runPlan(plan, globals, io)).exitCode;
}

export const adoptCommand: Command = {
  name: "adopt",
  args: "",
  summary:
    "Bring an existing repository under keelson: detect its facts and agents, then write keelson's files.",
  valueOptions: COLLISIONS_OPTION,
  run({ args, values, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson adopt: takes no arguments.\n\n${usage}`);
      return 2;
    }
    const policy = collisionPolicy(values?.collisions);
    if (policy === undefined) {
      io.err(
        `${collisionsUsage("adopt", values?.collisions as string)}\n\n${usage}`,
      );
      return 2;
    }
    return adopt(globals, io, policy);
  },
};
