// Verify: checks a repository against its lockfile
// (docs/spec/lockfile-and-updates.md#read-only-enforcement). The same code
// runs as `keelson verify` and as the runner's `verify`, so it is bundled
// into the runner: only `node:*` modules and APIs on the runner's Node floor
// are used (ADR 0031).
//
// What it checks, in this order:
//   1. every pack-owned file exists and matches its hash;
//   2. no file was added inside a pack-owned skill folder;
//   3. every `adapters` entry matches: a plain path is a generated file,
//      `<path>#keelson` is the keelson block in that file (ADR 0041), with
//      the `#` markers in `.gitattributes` and the Markdown markers in any
//      other file, such as `AGENTS.md`, `<path>#mcp/<keys>/<name>` is an
//      MCP entry keelson wrote in an agent's config file, found by parsing
//      the file, `<path>#hooks/<EventName>/<agent>/<event>` is a hook entry
//      keelson wrote in a project's hook file, found by its line (ADR
//      0059), and any other entry is one this version cannot check,
//      which fails; and every copy of a project-owned skill matches its
//      original, with a copy in every second skills folder the keelson
//      file's agents need (ADR 0066);
//   4. no locked pack or bundle comes from a local folder source (ADR 0038);
//   5. the project's own hooks, checks and MCP files are valid (ADR 0065);
//   6. warning only: a line of the facts file looks like a secret;
//   7. warning only: the runner recorded a hook payload of another shape
//      than the agent's row describes (ADR 0058).

import type { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { blockFileOf, markersOf } from "../formats/entry-block.ts";
import { FACTS_PATH } from "../formats/facts.ts";
import { hashBlock } from "../formats/keelson-block.ts";
import {
  hookPlaceOf,
  readHookEntry,
  type HookPlace,
} from "../formats/hook-entries.ts";
import {
  configFormat,
  mcpPlaceOf,
  readMcpEntry,
  type McpPlace,
} from "../formats/mcp-entries.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  readConfig,
  readLockfile,
  type ReadResult,
} from "../formats/keelson-files.ts";
import type { Lockfile } from "../formats/lockfile.ts";
import { SKILLS_FOLDER } from "../formats/install-paths.ts";
import { sourceKind } from "../formats/primitives.ts";
import { skillCopyOf } from "../formats/skill-copies.ts";
import { hashFile } from "../hash/content-hash.ts";
import {
  PROJECT_CHECKS,
  PROJECT_HOOKS,
  PROJECT_MCP,
  readProjectFile,
  type ProjectFile,
} from "../formats/project-files.ts";
import { secretIn } from "../validator/heuristics.ts";
import { CommandError } from "../cli/command.ts";
import { readHookWarnings } from "./hook-warnings.ts";
import {
  filesUnder,
  lockedFileDifferences,
  skillFolderOwners,
  skillFolders,
  unlistedInSkillFolders,
} from "./installed-files.ts";
import { projectSkillFiles, secondSkillFolders } from "./skill-copy-plan.ts";

/** What a verify finding is about. Stable ids: tests and `--json` readers use them. */
export type VerifyRule =
  | "lockfile-missing"
  | "lockfile-invalid"
  | "keelson-file-invalid"
  | "pack-file-edited"
  | "pack-file-missing"
  | "pack-file-added"
  | "generated-file-edited"
  | "generated-file-missing"
  | "block-edited"
  | "block-missing"
  | "mcp-entry-edited"
  | "mcp-entry-missing"
  | "hook-entry-edited"
  | "hook-entry-missing"
  | "adapter-unknown"
  | "skill-copy-stale"
  | "source-local-folder"
  | "source-not-named"
  | "project-file-invalid"
  | "facts-secret"
  | "hook-payload-mismatch"
  | "hook-warnings-unreadable";

export interface VerifyFinding {
  readonly rule: VerifyRule;
  /** `facts-secret` and the hook warnings are warnings; the rest are errors. */
  readonly severity: "error" | "warning";
  /** The file, relative to the repository root, with `/`. */
  readonly file: string;
  /** The 1-based line, for a finding about one line. */
  readonly line?: number;
  /** The locked pack or bundle the finding is about. */
  readonly pack?: string;
  readonly message: string;
  readonly fix: string;
}

export interface VerifyReport {
  /** The number of locked packs checked. */
  readonly packs: number;
  readonly errors: number;
  readonly warnings: number;
  readonly findings: readonly VerifyFinding[];
}

/** The file's bytes, or undefined when it does not exist. */
function readOrUndefined(path: string): Buffer | undefined {
  try {
    return readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

const byKey = <T>(a: readonly [string, T], b: readonly [string, T]): number =>
  a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;

/** One error finding per error issue of an invalid file. */
function invalidFile<T>(
  result: ReadResult<T>,
  rule: "lockfile-invalid" | "keelson-file-invalid" | "project-file-invalid",
): VerifyFinding[] {
  if (result.state !== "invalid") return [];
  return result.issues
    .filter((issue) => issue.severity === "error")
    .map((issue) => ({
      rule,
      severity: "error",
      file: result.path,
      line: issue.line,
      message: issue.message,
      fix: issue.fix,
    }));
}

/** Checks 1 and 2: each locked pack's files, and its skill folders. */
function packFiles(root: string, lockfile: Lockfile): VerifyFinding[] {
  const found: VerifyFinding[] = [];
  for (const [pack, locked] of Object.entries(lockfile.packs).sort(byKey)) {
    const fix = `Restore it with keelson repair ${pack}, or fork the pack with keelson fork ${pack} to change it.`;
    for (const { path, state } of lockedFileDifferences(root, locked.files)) {
      found.push(
        state === "edited"
          ? {
              rule: "pack-file-edited",
              severity: "error",
              file: path,
              pack,
              message: `This file differs from the one ${pack} installed.`,
              fix,
            }
          : {
              rule: "pack-file-missing",
              severity: "error",
              file: path,
              pack,
              message: `This file of ${pack} is missing.`,
              fix,
            },
      );
    }
    const folders = [...skillFolders(locked.files)];
    for (const path of unlistedInSkillFolders(root, locked.files)) {
      const folder = folders.find((f) => path.startsWith(`${f}/`)) as string;
      found.push({
        rule: "pack-file-added",
        severity: "error",
        file: path,
        pack,
        message: `This file was added to ${folder}/, a skill folder of ${pack}, and the lockfile does not list it.`,
        fix: `Move it out of the skill folder, or fork the pack with keelson fork ${pack} to keep it there.`,
      });
    }
  }
  return found;
}

const SYNC_FIX = "Write it again with keelson sync.";

/** Check 3 for the keelson block in the file at `path`. */
function keelsonBlock(
  root: string,
  path: string,
  hash: string,
): VerifyFinding[] {
  const bytes = readOrUndefined(join(root, path));
  const actual =
    bytes === undefined
      ? undefined
      : hashBlock(path, bytes.toString("utf8"), markersOf(path));
  if (actual === hash) return [];
  if (actual === undefined) {
    return [
      {
        rule: "block-missing",
        severity: "error",
        file: path,
        message:
          bytes === undefined
            ? "The file is missing, and with it the keelson block."
            : "The keelson block is missing: its begin or end marker line is not in the file.",
        fix: SYNC_FIX,
      },
    ];
  }
  return [
    {
      rule: "block-edited",
      severity: "error",
      file: path,
      message: "The keelson block differs from the one keelson wrote.",
      fix: "Write it again with keelson sync, and keep your own lines outside the block.",
    },
  ];
}

/** Check 3 for an MCP entry keelson wrote into an agent's config file. */
function mcpEntry(
  root: string,
  place: McpPlace,
  hash: string,
): VerifyFinding[] {
  const bytes = readOrUndefined(join(root, place.path));
  const read =
    bytes === undefined
      ? undefined
      : readMcpEntry(place, bytes.toString("utf8"));
  if (read?.state === "found" && read.hash === hash) return [];
  const entry = `keelson's MCP entry ${place.name} under ${place.keys.join(".")}`;
  const missing = (message: string): VerifyFinding[] => [
    {
      rule: "mcp-entry-missing",
      severity: "error",
      file: place.path,
      message,
      fix: SYNC_FIX,
    },
  ];
  if (read === undefined)
    return missing(`The file is missing, and with it ${entry}.`);
  if (read.state === "unreadable") {
    return missing(
      `The file cannot be read as ${configFormat(place.path).toUpperCase()} (${read.message}), so ${entry} cannot be found.`,
    );
  }
  if (read.state === "absent")
    return missing(`The file does not hold ${entry}.`);
  return [
    {
      rule: "mcp-entry-edited",
      severity: "error",
      file: place.path,
      message: `The MCP entry ${place.name} under ${place.keys.join(".")} differs from the one keelson wrote.`,
      fix: "Write it again with keelson sync, and give servers of your own other names.",
    },
  ];
}

/** Check 3 for a hook entry keelson wrote into a project's hook file. */
function hookEntry(
  root: string,
  place: HookPlace,
  hash: string,
): VerifyFinding[] {
  const bytes = readOrUndefined(join(root, place.path));
  const read =
    bytes === undefined
      ? undefined
      : readHookEntry(place, bytes.toString("utf8"));
  if (read?.state === "found" && read.hash === hash) return [];
  const entry = `keelson's hook entry for ${place.agent} ${place.event} under hooks.${place.name}`;
  const missing = (message: string): VerifyFinding[] => [
    {
      rule: "hook-entry-missing",
      severity: "error",
      file: place.path,
      message,
      fix: SYNC_FIX,
    },
  ];
  if (read === undefined)
    return missing(`The file is missing, and with it ${entry}.`);
  if (read.state === "unreadable") {
    return missing(
      `The file cannot be read as JSON (${read.message}), so ${entry} cannot be found.`,
    );
  }
  if (read.state === "absent")
    return missing(`The file does not hold ${entry}.`);
  return [
    {
      rule: "hook-entry-edited",
      severity: "error",
      file: place.path,
      message: `The hook entry for ${place.agent} ${place.event} under hooks.${place.name} differs from the one keelson wrote.`,
      fix: "Write it again with keelson sync, and keep hooks of your own in groups of their own.",
    },
  ];
}

/** Check 3: every entry of the lockfile's `adapters`. */
function adapters(root: string, lockfile: Lockfile): VerifyFinding[] {
  const found: VerifyFinding[] = [];
  for (const [key, hash] of Object.entries(lockfile.adapters ?? {}).sort(
    byKey,
  )) {
    const block = blockFileOf(key);
    const place = mcpPlaceOf(key);
    const hook = hookPlaceOf(key);
    if (block !== undefined) {
      found.push(...keelsonBlock(root, block, hash));
    } else if (place !== undefined) {
      found.push(...mcpEntry(root, place, hash));
    } else if (hook !== undefined) {
      found.push(...hookEntry(root, hook, hash));
    } else if (key.includes("#")) {
      found.push({
        rule: "adapter-unknown",
        severity: "error",
        file: LOCKFILE_PATH,
        message: `The adapters entry ${key} is not one this version of verify can check.`,
        fix: "Run keelson sync to write the lockfile and the runner again.",
      });
    } else {
      const bytes = readOrUndefined(join(root, key));
      if (bytes === undefined) {
        found.push({
          rule: "generated-file-missing",
          severity: "error",
          file: key,
          message: "This file, which keelson generates, is missing.",
          fix: SYNC_FIX,
        });
      } else if (hashFile(key, bytes) !== hash) {
        found.push({
          rule: "generated-file-edited",
          severity: "error",
          file: key,
          message: "This file differs from the one keelson generated.",
          fix: SYNC_FIX,
        });
      }
    }
  }
  return found;
}

/**
 * The second skills folders the agents `ids` need, as `keelson sync`
 * chooses them; none when an agent is not in the agent table, which sync
 * refuses.
 */
function neededSecondFolders(ids: readonly string[]): string[] {
  try {
    return secondSkillFolders(ids);
  } catch (error) {
    if (error instanceof CommandError) return [];
    throw error;
  }
}

/**
 * Check 3 for copies of project-owned skills: each skill folder under a
 * second skills folder that `adapters` lists files of, for a skill no
 * locked pack owns, and each such skill's folder in every second skills
 * folder the keelson file's agents need (ADR 0066), holds the same files
 * as its original under `.agents/skills/`, with the same file hashes. A
 * file of the original that has no copy is named at the path its copy
 * would have. A copy that was itself edited or deleted is the
 * generated-file check's finding, not this one's.
 */
function projectSkillCopies(
  root: string,
  lockfile: Lockfile,
  agents: readonly string[],
): VerifyFinding[] {
  const packOwned = skillFolderOwners(lockfile.packs);
  const copies = new Map<string, Map<string, string>>();
  const skills = new Set(
    projectSkillFiles(root, lockfile.packs).map(
      (path) => path.split("/")[2] as string,
    ),
  );
  for (const folder of neededSecondFolders(agents)) {
    for (const skill of skills) copies.set(`${folder}/${skill}`, new Map());
  }
  for (const [key, hash] of Object.entries(lockfile.adapters ?? {})) {
    const copy = skillCopyOf(key);
    if (copy === undefined) continue;
    if (packOwned.has(`${SKILLS_FOLDER}/${copy.skill}`)) continue;
    const folder = `${copy.folder}/${copy.skill}`;
    const files = copies.get(folder) ?? new Map<string, string>();
    files.set(copy.rest, hash);
    copies.set(folder, files);
  }
  const found: VerifyFinding[] = [];
  for (const [folder, files] of copies) {
    const skill = folder.slice(folder.lastIndexOf("/") + 1);
    const original = `${SKILLS_FOLDER}/${skill}`;
    const rests = new Set([
      ...files.keys(),
      ...filesUnder(root, original).map((path) =>
        path.slice(original.length + 1),
      ),
    ]);
    for (const rest of rests) {
      const copied = files.get(rest);
      const bytes = readOrUndefined(join(root, original, rest));
      const message =
        bytes === undefined
          ? `This copy's original, ${original}/${rest}, is gone.`
          : copied === undefined
            ? `The original ${original}/${rest} has no copy at this path.`
            : hashFile(rest, bytes) !== copied
              ? `This copy differs from its original, ${original}/${rest}.`
              : undefined;
      if (message === undefined) continue;
      found.push({
        rule: "skill-copy-stale",
        severity: "error",
        file: `${folder}/${rest}`,
        message,
        fix: "Copy the project's skills again with keelson sync, or with node .agents/keelson/runner.mjs sync.",
      });
    }
  }
  return found.sort((a, b) => (a.file < b.file ? -1 : 1));
}

/**
 * Check 4: the source of every locked pack and bundle, by its namespace's
 * `sources` value in the keelson file. `sources` is empty when the
 * repository has no keelson file.
 */
function sources(
  lockfile: Lockfile,
  sourcesByName: Readonly<Record<string, string>>,
): VerifyFinding[] {
  const found: VerifyFinding[] = [];
  const locked = [
    ...Object.keys(lockfile.packs).map((name) => ({ name, kind: "pack" })),
    ...Object.keys(lockfile.bundles ?? {}).map((name) => ({
      name,
      kind: "bundle",
    })),
  ].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const { name, kind } of locked) {
    const source = name.slice(0, name.indexOf("/"));
    const location = Object.hasOwn(sourcesByName, source)
      ? sourcesByName[source]
      : undefined;
    if (location === undefined) {
      found.push({
        rule: "source-not-named",
        severity: "error",
        file: CONFIG_PATH,
        pack: name,
        message: `The ${kind} ${name} comes from the source ${source}, which the keelson file does not name.`,
        fix: `Add the source ${source} with keelson source add, naming a released source.`,
      });
    } else if (sourceKind(location) === "local") {
      found.push({
        rule: "source-local-folder",
        severity: "error",
        file: LOCKFILE_PATH,
        pack: name,
        message: `The ${kind} ${name} was installed from ${location}, a local folder that exists on one machine only.`,
        fix: `Install ${name} again from a released source before committing.`,
      });
    }
  }
  return found;
}

/**
 * Check 5: the project's own hooks, checks and MCP files (ADR 0065): one error per
 * error issue of each that is not valid, or one when it cannot be read.
 * A missing file is no finding.
 */
function projectFiles(root: string): VerifyFinding[] {
  const files: readonly ProjectFile<unknown>[] = [
    PROJECT_HOOKS,
    PROJECT_CHECKS,
    PROJECT_MCP,
  ];
  return files.flatMap((file) => {
    try {
      return invalidFile(readProjectFile(root, file), "project-file-invalid");
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      return [
        {
          rule: "project-file-invalid",
          severity: "error",
          file: file.path,
          message: `The file cannot be read (${code ?? message}).`,
          fix: `Make ${file.path} readable, or delete it.`,
        },
      ];
    }
  });
}

/** Check 6: a warning per line of the facts file that looks like a secret. */
function factsSecrets(root: string): VerifyFinding[] {
  const bytes = readOrUndefined(join(root, FACTS_PATH));
  if (bytes === undefined) return [];
  const found: VerifyFinding[] = [];
  bytes
    .toString("utf8")
    .split(/\r?\n/)
    .forEach((line, index) => {
      const label = secretIn(line);
      if (label === undefined) return;
      found.push({
        rule: "facts-secret",
        severity: "warning",
        file: FACTS_PATH,
        line: index + 1,
        message: `This line looks like it holds ${label}, and the facts file is committed.`,
        fix: "Remove the value and rotate it; pass secrets through environment variables instead.",
      });
    });
  return found;
}

/**
 * Check 7: a warning per hook payload mismatch the runner recorded in the
 * git folder, or one when the record cannot be read. Each says how to
 * clear it: delete the record.
 */
function hookWarnings(root: string): VerifyFinding[] {
  const read = readHookWarnings(root);
  if (read.state === "none") return [];
  const file = relative(root, read.path).split(sep).join("/");
  if (read.state === "unreadable") {
    return [
      {
        rule: "hook-warnings-unreadable",
        severity: "warning",
        file,
        message:
          "The runner's record of hook payload mismatches cannot be read.",
        fix: `Delete ${file}; the runner writes it again at the next mismatch.`,
      },
    ];
  }
  return read.mismatches.map((mismatch) => ({
    rule: "hook-payload-mismatch",
    severity: "warning",
    file,
    message: `At ${mismatch.time}, ${mismatch.agent} called the hook for ${mismatch.event} without ${mismatch.missing}, so the runner allowed it without running the hooks.`,
    fix: `Update keelson and run keelson sync, or report the agent's new payload; then delete ${file} to clear this warning.`,
  }));
}

/**
 * Verifies the repository at `root` (absolute) against its lockfile and
 * keelson file, reading files only. A missing lockfile, or a lockfile or
 * keelson file that is not valid, is an error that names the file; without
 * a valid lockfile only the project file, facts and hook warning checks
 * run, and without
 * a valid keelson file the source check is skipped. The hook warnings are
 * read from the git folder (ADR 0058). A missing keelson file names no
 * sources. Findings come in the order of the checks, each check's sorted by
 * pack and path.
 */
export function verifyRepository(root: string): VerifyReport {
  const lockRead = readLockfile(root);
  const configRead = readConfig(root);
  const findings: VerifyFinding[] = [];
  if (lockRead.state === "missing") {
    findings.push({
      rule: "lockfile-missing",
      severity: "error",
      file: LOCKFILE_PATH,
      message:
        "The repository has no lockfile, so there is nothing to verify against.",
      fix: "Restore the lockfile from git, or install packs with keelson add, which writes it.",
    });
  }
  findings.push(
    ...invalidFile(lockRead, "lockfile-invalid"),
    ...invalidFile(configRead, "keelson-file-invalid"),
  );
  const lockfile = lockRead.state === "valid" ? lockRead.value : undefined;
  if (lockfile !== undefined) {
    findings.push(
      ...packFiles(root, lockfile),
      ...adapters(root, lockfile),
      ...projectSkillCopies(
        root,
        lockfile,
        configRead.state === "valid" ? configRead.value.agents : [],
      ),
    );
    if (configRead.state !== "invalid") {
      const named =
        configRead.state === "valid" ? configRead.value.sources : {};
      findings.push(...sources(lockfile, named));
    }
  }
  findings.push(
    ...projectFiles(root),
    ...factsSecrets(root),
    ...hookWarnings(root),
  );
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return {
    packs: Object.keys(lockfile?.packs ?? {}).length,
    errors: findings.length - warnings,
    warnings,
    findings,
  };
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * The report as text: per finding, its file (and line), severity and rule,
 * then the message and the fix; then one summary line. `keelson verify` and
 * the runner print exactly this.
 */
export function formatVerifyReport(report: VerifyReport): string {
  const lines: string[] = [];
  for (const finding of report.findings) {
    const where =
      finding.line === undefined
        ? finding.file
        : `${finding.file}:${finding.line}`;
    lines.push(
      `${where}  ${finding.severity}  ${finding.rule}`,
      `  ${finding.message}`,
      `  Fix: ${finding.fix}`,
    );
  }
  if (report.findings.length > 0) lines.push("");
  lines.push(
    `verify: ${plural(report.packs, "pack")} checked: ${plural(report.errors, "error")}, ${plural(report.warnings, "warning")}.`,
  );
  return `${lines.join("\n")}\n`;
}

/**
 * The report as data: one JSON document, the report itself. `keelson verify
 * --json` and the runner's `verify --json` print exactly this.
 */
export function formatVerifyJson(report: VerifyReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
