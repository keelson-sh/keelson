// The source commands: `keelson source add <name> <path>`, `source remove
// <name>` and `source list` (docs/spec/cli.md#source, ADR 0038).

import { Buffer } from "node:buffer";
import { resolve } from "node:path";
import type { KeelsonConfig } from "../formats/config.ts";
import { CONFIG_PATH, renderConfig } from "../formats/keelson-files.ts";
import {
  GIT_URL,
  NAME,
  NAME_HINT,
  NAME_MAX_LENGTH,
  normalizeSourceUrl,
  OFFICIAL_SOURCE,
} from "../formats/primitives.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { CommandError, type Command, type CommandIo } from "./command.ts";
import { openSourceFolder } from "./local-source.ts";
import { runPlan, type Plan } from "./plan.ts";
import { loadForWriting, loadKeelsonFiles } from "./repository.ts";
import { sourceKind, type SourceKind } from "./resolver.ts";
import { writeChange } from "./writer.ts";

const OFFICIAL_URL = `https://${OFFICIAL_SOURCE}`;

/** A plan that writes `config` to the keelson file, or changes nothing. */
function configPlan(io: CommandIo, config: KeelsonConfig | undefined): Plan {
  const change =
    config === undefined
      ? undefined
      : writeChange(io.cwd, CONFIG_PATH, renderConfig(config));
  return {
    changes: change === undefined ? [] : [change],
    notes: [],
    warnings: [],
  };
}

function checkName(name: string): void {
  if (NAME.test(name) && name.length <= NAME_MAX_LENGTH) return;
  throw new CommandError(
    `"${name}" is not a valid source name.`,
    `Name the source with ${NAME_HINT}, such as acme.`,
  );
}

/** True when two `sources` values name the same source. */
function sameLocation(root: string, a: string, b: string): boolean {
  if (GIT_URL.test(a) || GIT_URL.test(b)) {
    return (
      GIT_URL.test(a) &&
      GIT_URL.test(b) &&
      normalizeSourceUrl(a) === normalizeSourceUrl(b)
    );
  }
  return resolve(root, a) === resolve(root, b);
}

/**
 * Adds the source `name` at the local folder `location` to the keelson file,
 * creating the file with no agents when it is missing. Refuses an invalid
 * name, `official` for anything but the official catalog, a name already
 * used for another location, a git URL (until git sources arrive), and a
 * folder that is not a source. The same name and location is nothing to
 * change.
 */
async function addSource(
  name: string,
  location: string,
  globals: { yes: boolean; json: boolean },
  io: CommandIo,
): Promise<number> {
  checkName(name);
  if (name === "official" && sourceKind(location) !== "official") {
    throw new CommandError(
      `The name "official" is reserved for the official catalog, ${OFFICIAL_URL}.`,
      "Give this source another name.",
    );
  }
  const { config } = loadForWriting(io.cwd);
  const existing =
    config !== undefined && Object.hasOwn(config.sources, name)
      ? config.sources[name]
      : undefined;
  if (existing !== undefined) {
    if (sameLocation(io.cwd, existing, location)) {
      return (await runPlan(configPlan(io, undefined), globals, io)).exitCode;
    }
    throw new CommandError(
      `The source "${name}" already points at ${existing}.`,
      `Run keelson source remove ${name} first, then add it again.`,
    );
  }
  if (GIT_URL.test(location)) {
    throw new CommandError(
      `${location} is a git URL, and this version of keelson adds only local folders as sources.`,
      "Give the path of a local source folder; git sources arrive in a later version of keelson.",
    );
  }
  openSourceFolder(resolve(io.cwd, location), location);
  const next: KeelsonConfig =
    config === undefined
      ? { schema: 1, agents: [], sources: { [name]: location } }
      : { ...config, sources: { ...config.sources, [name]: location } };
  return (await runPlan(configPlan(io, next), globals, io)).exitCode;
}

/** The entries of the keelson file and lockfile in the namespace `name`, each with where it is. */
function usersOf(
  name: string,
  config: KeelsonConfig,
  lockfile: Lockfile | undefined,
): string[] {
  const entries: [string, string][] = [];
  for (const [bundle, entry] of Object.entries(config.bundles ?? {})) {
    entries.push([bundle, "a subscribed bundle"]);
    for (const pack of entry.declined ?? [])
      entries.push([pack, `declined in ${bundle}`]);
  }
  for (const pack of config.packs ?? []) entries.push([pack, "a pack added"]);
  for (const pack of Object.keys(config.pinned ?? {}))
    entries.push([pack, "pinned"]);
  for (const pack of Object.keys(lockfile?.packs ?? {}))
    entries.push([pack, "installed"]);
  for (const bundle of Object.keys(lockfile?.bundles ?? {}))
    entries.push([bundle, "an installed bundle"]);
  return entries
    .filter(([entry]) => entry.split("/")[0] === name)
    .map(([entry, where]) => `  ${entry}: ${where}`);
}

/**
 * Removes the source `name` from the keelson file. Refuses a name that is
 * not a source, and a source that a bundle, pack, pinned entry, declined
 * entry or lockfile entry still uses, naming each, because the keelson file
 * would then name a source it does not have.
 */
async function removeSource(
  name: string,
  globals: { yes: boolean; json: boolean },
  io: CommandIo,
): Promise<number> {
  const { config, lockfile } = loadForWriting(io.cwd);
  if (config === undefined || !Object.hasOwn(config.sources, name)) {
    throw new CommandError(
      `This repository has no source named "${name}".`,
      "Run keelson source list to see the sources.",
    );
  }
  const users = usersOf(name, config, lockfile);
  if (users.length > 0) {
    throw new CommandError(
      `The source "${name}" is still in use.`,
      "Remove or unpin what uses it, then remove the source.",
      users,
    );
  }
  const sources = Object.fromEntries(
    Object.entries(config.sources).filter(([key]) => key !== name),
  );
  return (await runPlan(configPlan(io, { ...config, sources }), globals, io))
    .exitCode;
}

const KIND_LABELS: Readonly<Record<SourceKind, string>> = {
  official: "official",
  git: "git",
  local: "local folder",
};

/** Prints each source's name, location and kind, sorted by name. */
function listSources(json: boolean, io: CommandIo): number {
  const { config } = loadKeelsonFiles(io.cwd);
  const sources = Object.entries(config?.sources ?? {})
    .sort(([a], [b]) =>
      Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8")),
    )
    .map(([name, location]) => ({
      name,
      location,
      kind: sourceKind(location),
    }));
  if (json) {
    io.out(`${JSON.stringify({ sources }, null, 2)}\n`);
    return 0;
  }
  if (sources.length === 0) {
    io.out("No sources.\n");
    return 0;
  }
  const nameWidth = Math.max(...sources.map((s) => s.name.length)) + 2;
  const locationWidth = Math.max(...sources.map((s) => s.location.length)) + 2;
  for (const source of sources) {
    io.out(
      `${source.name.padEnd(nameWidth)}${source.location.padEnd(locationWidth)}${KIND_LABELS[source.kind]}\n`,
    );
  }
  return 0;
}

export const sourceAddCommand: Command = {
  name: "source add",
  args: "<name> <path>",
  summary: "Add a local folder as a source of packs.",
  run({ args, globals, usage }, io) {
    const [name, location] = args;
    if (args.length !== 2 || name === undefined || location === undefined) {
      io.err(
        `keelson source add: give a name and the path of a source folder.\n\n${usage}`,
      );
      return 2;
    }
    return addSource(name, location, globals, io);
  },
};

export const sourceRemoveCommand: Command = {
  name: "source remove",
  args: "<name>",
  summary: "Remove a source that nothing uses.",
  run({ args, globals, usage }, io) {
    const [name] = args;
    if (args.length !== 1 || name === undefined) {
      io.err(`keelson source remove: give one source name.\n\n${usage}`);
      return 2;
    }
    return removeSource(name, globals, io);
  },
};

export const sourceListCommand: Command = {
  name: "source list",
  args: "",
  summary: "List the sources with their locations and kinds.",
  run({ args, globals, usage }, io) {
    if (args.length !== 0) {
      io.err(`keelson source list: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return listSources(globals.json, io);
  },
};
