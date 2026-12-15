// The add command: `keelson add <source>/<pack>` (docs/spec/cli.md#add).
// It resolves the pack from the source the keelson file names (ADR 0038),
// plans its install, and writes the pack's files, the keelson file, the
// lockfile, the runner and the `.gitattributes` block all or nothing
// (ADR 0041). From a git source it installs the newest version that is not a
// pre-release (docs/spec/cli.md#add). Bundles, required packs and named versions
// arrive in later parts of roadmap stage 3.

import { Buffer } from "node:buffer";
import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { NAMESPACED, sourceKind } from "../formats/primitives.ts";
import type { Finding } from "../validator/index.ts";
import { CommandError, type Command, type CommandIo } from "./command.ts";
import { generatedFiles } from "./generated.ts";
import { checkMovedTags } from "./git-source.ts";
import {
  findingLine,
  planInstall,
  type InstallPlan,
  type InstallPrompt,
  type Refusal,
} from "./install-plan.ts";
import { runPlan, type Plan, type PlanQuestion } from "./plan.ts";
import { loadForWriting } from "./repository.ts";
import { resolverFor, type ResolvedPack } from "./resolver.ts";
import { newestRelease } from "./versions.ts";
import { writeChange, type FileChange } from "./writer.ts";

/** The local date as `YYYY-MM-DD`. */
function dateOf(time: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
}

/** The keelson file, or a CommandError when the repository has none. */
function requireConfig(
  config: KeelsonConfig | undefined,
  namespace: string,
): KeelsonConfig {
  if (config !== undefined) return config;
  throw new CommandError(
    "This repository has no keelson file, so it has no source to add a pack from.",
    `Run keelson source add ${namespace} <path> first, then add the pack.`,
  );
}

/** The error for a pack or bundle whose manifest or bundle.json cannot be read. */
function unreadable(name: string, findings: readonly Finding[]): CommandError {
  return new CommandError(
    `The manifest of ${name} cannot be read.`,
    "Fix each error in the pack's source, then add the pack again.",
    findings.map(findingLine),
  );
}

/**
 * Reads the pack `name` from the source its namespace names in the keelson
 * file, at the newest version that is not a pre-release, of any major
 * (docs/spec/cli.md#add). For a git source, first checks that no tag of a
 * version the lockfile records has moved (checkMovedTags). Throws a CommandError
 * saying why it cannot: no such source, a moved tag, a bundle, a manifest
 * that cannot be read, no such pack, or only pre-release versions.
 */
async function resolvePack(
  name: string,
  config: KeelsonConfig,
  lockfile: Lockfile | undefined,
  io: CommandIo,
): Promise<{ pack: ResolvedPack; location: string }> {
  const [namespace, bare] = name.split("/") as [string, string];
  const location = Object.hasOwn(config.sources, namespace)
    ? config.sources[namespace]
    : undefined;
  if (location === undefined) {
    throw new CommandError(
      `The keelson file has no source named "${namespace}".`,
      `Run keelson source add ${namespace} <path> first, then add the pack.`,
    );
  }
  const source = { name: namespace, location };
  const resolver = resolverFor(source, io);
  const listing = await resolver.list(source);
  if (sourceKind(location) !== "local") {
    checkMovedTags(source, listing, lockfile);
  }
  const versions = listing.versions.get(bare);
  const findings = listing.unreadable.get(bare);
  if (versions === undefined && findings !== undefined) {
    throw unreadable(name, findings);
  }
  if (versions === undefined) throw notFound(namespace, bare);
  const newest = newestRelease(versions);
  if (newest === undefined) {
    throw new CommandError(
      `${name} has only pre-release versions, and add installs a pre-release only when it is named.`,
      `Name the version to install, as in keelson add ${name}@${versions[0]?.version ?? ""}.`,
      versions.map(({ version }) => `  ${version}`),
    );
  }
  const resolution = await resolver.resolve(source, bare, newest.version);
  switch (resolution.kind) {
    case "pack":
      return { pack: resolution.pack, location };
    case "bundle":
      throw new CommandError(
        `${name} is a bundle, and this version of keelson cannot install bundles yet.`,
        "Add the bundle's packs one at a time; bundles arrive in a later version of keelson.",
      );
    case "invalid":
      throw unreadable(name, resolution.findings);
    case "not-found":
      throw notFound(namespace, bare);
  }
}

/** The error for a name the source has no pack or bundle of. */
function notFound(namespace: string, bare: string): CommandError {
  return new CommandError(
    `The source ${namespace} has no pack named ${bare}.`,
    "Check the pack's name in the source, then run the command again.",
  );
}

/** Every refusal, with its details and its way out, as one error. */
function refused(name: string, refusals: readonly Refusal[]): CommandError {
  return new CommandError(
    `${name} cannot be installed, and nothing was changed.`,
    "Resolve each reason above, then add the pack again.",
    refusals.flatMap((refusal) => [
      refusal.message,
      ...refusal.details.map((detail) => `  ${detail}`),
      `  Fix: ${refusal.fix}`,
    ]),
  );
}

/** The planner's prompt as a question the plan asks. */
function questionOf(name: string, prompt: InstallPrompt): PlanQuestion {
  if (prompt.kind === "executable-content") {
    const kinds = { hook: "hook", check: "check", mcp: "MCP entry" };
    return {
      about: `the content of ${name} that runs on its own`,
      items: prompt.entries.map((entry) =>
        [`${kinds[entry.kind]} ${entry.name}`, entry.path]
          .filter((part) => part !== undefined)
          .join("  "),
      ),
      question: `Install the content of ${name} that runs on its own?`,
    };
  }
  return {
    about: `the scripts of ${name}, which an agent may run when a skill says so`,
    items: prompt.scripts.map(
      (script) =>
        `${script.path}  ${script.size} bytes  ${script.language}${script.agreed ? "  (agreed before)" : ""}`,
    ),
    question: `Do you consent to the scripts of ${name}?`,
  };
}

/** The bytes of the pack files the plan writes, by installed path. */
function writtenFiles(plan: InstallPlan): Map<string, Uint8Array> {
  const written = new Map<string, Uint8Array>();
  for (const change of plan.changes) {
    if (change.action === "create" || change.action === "change")
      written.set(
        change.path,
        typeof change.content === "string"
          ? Buffer.from(change.content, "utf8")
          : change.content,
      );
  }
  return written;
}

/**
 * The whole plan for adding the pack: its files, the keelson file with the
 * pack appended to `packs` when it is not there, and keelson's generated
 * files, with the planner's notes, warnings and questions. A plan with
 * nothing to change has no notes, warnings or questions. A pack installed
 * exactly as planned asks nothing, because it installs nothing new.
 */
function addPlan(
  io: CommandIo,
  files: { config: KeelsonConfig; lockfile: Lockfile | undefined },
  pack: ResolvedPack,
  install: InstallPlan,
): Plan {
  const { config, lockfile } = files;
  const { name, previous } = install;
  const entry =
    previous?.via === undefined
      ? install.entry
      : { ...install.entry, via: previous.via };
  const generated = generatedFiles({
    root: io.cwd,
    lockfile,
    packs: { ...lockfile?.packs, [name]: entry },
    written: writtenFiles(install),
  });
  const packs = config.packs ?? [];
  const configChange = packs.includes(name)
    ? undefined
    : writeChange(
        io.cwd,
        CONFIG_PATH,
        renderConfig({ ...config, packs: [...packs, name] }),
      );
  const changes: FileChange[] = [
    ...install.changes,
    ...(configChange === undefined ? [] : [configChange]),
    ...generated.changes,
  ];
  if (changes.length === 0) return { changes, notes: [], warnings: [] };
  const notes = [...install.notes];
  const { hooks = [], checks = [] } = pack.manifest;
  if (hooks.length + checks.length > 0) {
    notes.push(
      `${name}'s hooks and checks are installed, but this version of keelson does not run them yet; a later version does.`,
    );
  }
  return {
    changes,
    notes,
    warnings: install.warnings,
    questions: install.upToDate
      ? []
      : install.prompts.map((prompt) => questionOf(name, prompt)),
  };
}

/**
 * Adds the pack `name` (`<source>/<pack>`): refuses a newer lockfile, a
 * missing keelson file or source, a moved tag, a bundle, an unknown pack,
 * an unreadable manifest, only pre-release versions, and every refusal of
 * the install planner, writing nothing;
 * otherwise shows the whole plan and applies it through runPlan.
 */
async function addPack(
  name: string,
  globals: { yes: boolean; json: boolean },
  io: CommandIo,
): Promise<number> {
  const loaded = loadForWriting(io.cwd);
  const config = requireConfig(loaded.config, name.split("/")[0] as string);
  const { pack, location } = await resolvePack(
    name,
    config,
    loaded.lockfile,
    io,
  );
  const result = planInstall({
    root: io.cwd,
    lockfile: loaded.lockfile,
    name,
    sourceKind: sourceKind(location),
    pack,
    date: dateOf(io.clock?.() ?? new Date()),
  });
  if (result.kind === "refused") throw refused(name, result.refusals);
  const plan = addPlan(
    io,
    { config, lockfile: loaded.lockfile },
    pack,
    result.plan,
  );
  return (await runPlan(plan, globals, io)).exitCode;
}

export const addCommand: Command = {
  name: "add",
  args: "<source>/<pack>",
  summary: "Install a pack from a source.",
  run({ args, globals, usage }, io) {
    const [name] = args;
    if (args.length !== 1 || name === undefined) {
      io.err(
        `keelson add: give one pack name, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    const at = name.indexOf("@", 1);
    if (at !== -1) {
      throw new CommandError(
        `${name} names a version, and this version of keelson installs only the version its source holds.`,
        `Run keelson add ${name.slice(0, at)}; versions arrive with git sources in a later version of keelson.`,
      );
    }
    if (!NAMESPACED.test(name)) {
      io.err(
        `keelson add: "${name}" is not a pack name; give <source>/<pack>, such as dev/example-pack.\n\n${usage}`,
      );
      return 2;
    }
    return addPack(name, globals, io);
  },
};
