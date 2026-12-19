// The runner's `sync` (docs/spec/cli.md#the-runner; ADR 0066): lets a
// teammate without keelson add, change or remove a project-owned skill and
// leave a repository that passes verify. It writes exactly what verify
// needs for those skills, as `keelson sync` writes it:
//   - the copies of every project-owned skill in each second skills folder
//     the keelson file's agents need, chosen from the agent table as
//     `keelson sync` chooses them, and deletes copies of project-owned
//     skills that are gone, with the folders that leaves empty;
//   - their hashes in the lockfile's `adapters`;
//   - the keelson block in `.gitattributes`, and its hash in `adapters`.
// Nothing else: no rule index, rule copies, MCP or hook config, and never a
// copy of a pack-owned skill. The rest of the lockfile stays as it is.
// It writes without asking, all or nothing.
//
// Bundled into the runner, so only `node:*` modules and APIs on the
// runner's Node floor are used (ADR 0031).

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CommandError } from "../cli/command.ts";
import { applyChanges, writeChange, type FileChange } from "../cli/writer.ts";
import {
  GITATTRIBUTES_KEY,
  GITATTRIBUTES_MARKERS,
  GITATTRIBUTES_PATH,
  gitattributesBlock,
} from "../formats/gitattributes.ts";
import { hashBlock, replaceBlock } from "../formats/keelson-block.ts";
import {
  LOCKFILE_PATH,
  readConfig,
  readLockfile,
  renderLockfile,
  RUNNER_PATH,
  type ReadResult,
} from "../formats/keelson-files.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import { copyPath, skillCopyOf } from "../formats/skill-copies.ts";
import { hashFile } from "../hash/content-hash.ts";
import { skillFolderOwners } from "./installed-files.ts";
import {
  emptiedFolders,
  projectSkillFiles,
  refuseForeignFiles,
  refuseNotPlain,
  secondSkillFolders,
} from "./skill-copy-plan.ts";

/** What the runner's `sync` prints and its exit code. */
export interface SyncOutput {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

const byBytes = (a: string, b: string): number =>
  Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** The file's bytes, or undefined when it does not exist. */
function readOrUndefined(path: string): Buffer | undefined {
  try {
    return readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * The value of the keelson file or the lockfile read as `result`. Throws a
 * CommandError naming the file when it is missing or not valid, with one
 * detail block per issue: the runner never writes either file from
 * nothing, and without them it cannot tell the project's skills or the
 * agents' folders.
 */
function required<T>(result: ReadResult<T>, missing: string): T {
  if (result.state === "valid") return result.value;
  if (result.state === "missing") {
    throw new CommandError(
      `The repository has no ${result.path}, ${missing}.`,
      `Restore ${result.path} from git, or run keelson sync.`,
    );
  }
  throw new CommandError(
    `${result.path} is not valid, ${missing}.`,
    `Correct ${result.path} as each finding says, or run keelson sync.`,
    result.issues.flatMap((issue) => [
      `${result.path}:${issue.line}  ${issue.severity}  ${issue.rule}`,
      `  ${issue.message}`,
      `  Fix: ${issue.fix}`,
    ]),
  );
}

/**
 * The file changes the runner's `sync` makes in the repository at `root`
 * (absolute), in the order they are applied: the copies written, the
 * copies deleted, the folders that leaves empty, `.gitattributes` and the
 * lockfile; none when everything is current. Throws a CommandError, having
 * written nothing, when the lockfile or the keelson file is missing or not
 * valid, when the keelson file names an agent the agent table does not
 * have, when a project skill's path is not plain, and when a second skills
 * folder holds a file keelson did not write, as `keelson sync` refuses.
 */
export function syncChanges(root: string): FileChange[] {
  const lockfile = required(
    readLockfile(root),
    "so the runner cannot tell the project's skills from the packs'",
  );
  const config = required(
    readConfig(root),
    "so the runner cannot tell which agents need skill copies",
  );
  const earlier = lockfile.adapters ?? {};
  const second = secondSkillFolders(config.agents);
  const originals =
    second.length === 0 ? [] : projectSkillFiles(root, lockfile.packs);
  refuseNotPlain(second, originals);
  const copyFolders = Object.keys(earlier)
    .map((key) => skillCopyOf(key)?.folder)
    .filter((folder) => folder !== undefined);
  refuseForeignFiles(
    root,
    [...new Set([...second, ...copyFolders])].sort(byBytes),
    earlier,
  );

  const copies = new Map<string, Buffer>();
  for (const folder of second) {
    for (const path of originals)
      copies.set(copyPath(folder, path), readFileSync(join(root, path)));
  }
  const packOwned = skillFolderOwners(lockfile.packs);
  const projectCopy = (key: string): boolean => {
    const copy = skillCopyOf(key);
    return (
      copy !== undefined && !packOwned.has(`${SKILLS_FOLDER}/${copy.skill}`)
    );
  };
  const adapters: Record<string, string> = {};
  for (const [key, hash] of Object.entries(earlier))
    if (!projectCopy(key)) adapters[key] = hash;
  for (const [path, content] of copies)
    adapters[path] = hashFile(path, content);
  const deletes = Object.keys(earlier)
    .filter((key) => projectCopy(key) && !copies.has(key))
    .filter((key) => readOrUndefined(join(root, key)) !== undefined)
    .sort(byBytes);
  const generated = Object.keys(adapters).filter(
    (key) => key !== RUNNER_PATH && !key.includes("#"),
  );

  const contentOf = (path: string): Uint8Array =>
    copies.get(path) ?? readOrUndefined(join(root, path)) ?? new Uint8Array();
  const owned = new Map<string, Uint8Array>([
    [RUNNER_PATH, contentOf(RUNNER_PATH)],
  ]);
  for (const locked of Object.values(lockfile.packs))
    for (const path of Object.keys(locked.files))
      owned.set(path, contentOf(path));
  for (const path of generated) owned.set(path, contentOf(path));
  const attributes = replaceBlock(
    readOrUndefined(join(root, GITATTRIBUTES_PATH))?.toString("utf8"),
    gitattributesBlock(owned, new Set(generated)),
    GITATTRIBUTES_MARKERS,
  );
  adapters[GITATTRIBUTES_KEY] = hashBlock(
    GITATTRIBUTES_PATH,
    attributes,
    GITATTRIBUTES_MARKERS,
  ) as string;

  return [
    ...[...copies]
      .sort(([a], [b]) => byBytes(a, b))
      .map(([path, content]) => writeChange(root, path, content)),
    ...deletes.map((path): FileChange => ({ action: "delete", path })),
    ...emptiedFolders(root, new Set(deletes), copies.keys()).map(
      (path): FileChange => ({ action: "remove-folder", path }),
    ),
    writeChange(root, GITATTRIBUTES_PATH, attributes),
    writeChange(root, LOCKFILE_PATH, renderLockfile({ ...lockfile, adapters })),
  ].filter((change) => change !== undefined);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * Runs the runner's `sync` in the repository at `root` (absolute): applies
 * {@link syncChanges} all or nothing, then prints one line per file or
 * folder created, changed, deleted or removed, and a summary line, or
 * "Nothing to change." with exit code 0. A refusal or a failed write
 * changes nothing and prints keelson's error text: the message, any detail
 * lines and the fix, with exit code 1.
 */
export function runSync(root: string): SyncOutput {
  let changes: FileChange[];
  try {
    changes = syncChanges(root);
    applyChanges(root, changes);
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    const lines = [
      `keelson runner: sync: ${error.message}`,
      ...error.details,
      error.fix,
    ];
    return { stdout: "", stderr: `${lines.join("\n")}\n`, code: 1 };
  }
  if (changes.length === 0)
    return { stdout: "Nothing to change.\n", stderr: "", code: 0 };
  const count = (action: FileChange["action"]): number =>
    changes.filter((change) => change.action === action).length;
  const lines = [
    ...changes.map((change) => `${change.action}  ${change.path}`),
    `sync: ${plural(count("create"), "file")} created, ${count("change")} changed, ${count("delete")} deleted.`,
  ];
  return { stdout: `${lines.join("\n")}\n`, stderr: "", code: 0 };
}
