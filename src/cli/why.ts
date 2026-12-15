// The why command: `keelson why <path>` (docs/spec/cli.md#why). It says
// which pack owns a file, that it is one of keelson's own files, or that it
// is project-owned. It never writes.

import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { GITATTRIBUTES_PATH } from "../formats/gitattributes.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  RUNNER_PATH,
} from "../formats/keelson-files.ts";
import type { Command, CommandIo } from "./command.ts";
import { ownersByPath, skillFolderOwners } from "../runner/installed-files.ts";
import { loadKeelsonFiles } from "./repository.ts";

/** keelson's own files, by path. For `.gitattributes`, only its keelson block is keelson's. */
type KeelsonFile =
  "keelson-file" | "lockfile" | "runner" | "gitattributes-block";

const KEELSON_FILES: ReadonlyMap<string, KeelsonFile> = new Map([
  [CONFIG_PATH, "keelson-file"],
  [LOCKFILE_PATH, "lockfile"],
  [RUNNER_PATH, "runner"],
  [GITATTRIBUTES_PATH, "gitattributes-block"],
] as const);

const KEELSON_LABELS: Readonly<Record<KeelsonFile, string>> = {
  "keelson-file": "the keelson file",
  lockfile: "the lockfile",
  runner: "the runner",
  "gitattributes-block": "the keelson block in .gitattributes",
};

/**
 * - `pack`: a file the lockfile lists for `pack`, or one of its skill
 *   folders, with the bundle the pack came through, if any;
 * - `keelson`: one of keelson's own files; for `.gitattributes`, only its
 *   keelson block is keelson's;
 * - `project`: anything else, with the pack's skill folder it sits in, if
 *   any, which verify reports.
 */
type Answer =
  | {
      readonly owner: "pack";
      readonly pack: string;
      readonly version: string;
      readonly via?: string;
    }
  | { readonly owner: "keelson"; readonly file: KeelsonFile }
  | {
      readonly owner: "project";
      readonly insidePackFolder?: {
        readonly pack: string;
        readonly folder: string;
      };
    };

/**
 * `given` as a path relative to `root`, with `/`: `\` counts as a
 * separator, and `./` and `..` parts are resolved. Undefined when it is
 * the root itself or outside it.
 */
function repositoryPath(root: string, given: string): string | undefined {
  const normal = given.split("\\").join("/");
  const rel = relative(resolve(root), resolve(root, normal));
  if (
    rel === "" ||
    isAbsolute(rel) ||
    rel === ".." ||
    rel.startsWith(`..${sep}`)
  )
    return undefined;
  return rel.split(sep).join("/");
}

function answerFor(root: string, path: string): Answer {
  const keelson = KEELSON_FILES.get(path);
  if (keelson !== undefined) return { owner: "keelson", file: keelson };
  const { lockfile } = loadKeelsonFiles(root);
  const packs = lockfile?.packs ?? {};
  const folders = skillFolderOwners(packs);
  const pack = ownersByPath(packs).get(path) ?? folders.get(path);
  const locked = pack === undefined ? undefined : packs[pack];
  if (pack !== undefined && locked !== undefined) {
    const { version, via } = locked;
    return {
      owner: "pack",
      pack,
      version,
      ...(via === undefined ? {} : { via }),
    };
  }
  for (const [folder, owner] of folders) {
    if (path.startsWith(`${folder}/`))
      return { owner: "project", insidePackFolder: { pack: owner, folder } };
  }
  return { owner: "project" };
}

function sentence(path: string, answer: Answer): string {
  switch (answer.owner) {
    case "pack":
      return `${path} belongs to ${answer.pack} ${answer.version}${answer.via === undefined ? "" : `, which came through the bundle ${answer.via}`}; it is pack-owned and read-only.`;
    case "keelson":
      return answer.file === "gitattributes-block"
        ? `${path} is project-owned, except its keelson block, which keelson writes.`
        : `${path} is ${KEELSON_LABELS[answer.file]}, one of keelson's own files.`;
    case "project":
      return answer.insidePackFolder === undefined
        ? `${path} is project-owned.`
        : `${path} is project-owned, but it sits in ${answer.insidePackFolder.folder}/, the skill folder of ${answer.insidePackFolder.pack}, and the lockfile does not list it; verify reports it.`;
  }
}

/** Prints who owns `given` under `io.cwd`, as a sentence or as one JSON document. */
function explain(
  given: string,
  json: boolean,
  usage: string,
  io: CommandIo,
): number {
  const path = repositoryPath(io.cwd, given);
  if (path === undefined) {
    io.err(
      `keelson why: "${given}" is not a path inside the repository; give a file's path from the repository root.\n\n${usage}`,
    );
    return 2;
  }
  const answer = answerFor(io.cwd, path);
  const exists = existsSync(resolve(io.cwd, path));
  if (json) {
    io.out(`${JSON.stringify({ path, exists, ...answer }, null, 2)}\n`);
  } else {
    const missing = exists ? "" : " It does not exist.";
    io.out(`${sentence(path, answer)}${missing}\n`);
  }
  return 0;
}

export const whyCommand: Command = {
  name: "why",
  args: "<path>",
  summary: "Say which pack owns a file, or that it is project-owned.",
  run({ args, globals, usage }, io) {
    const [path] = args;
    if (args.length !== 1 || path === undefined) {
      io.err(`keelson why: give one file path.\n\n${usage}`);
      return 2;
    }
    return explain(path, globals.json, usage, io);
  },
};
