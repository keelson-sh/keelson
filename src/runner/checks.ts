// The runner's `checks` and `keelson checks` (docs/spec/pack-format.md#checks,
// ADR 0060): runs every check of the installed packs and of the project
// (ADR 0065) at once, each in its
// own worker with a 60-second limit, on the whole repository or on the
// staged files, and reports their findings. A check that cannot run is a
// finding, never a pass. Bundled into the runner, so only `node:*` modules
// and APIs on the runner's Node floor are used (ADR 0031).

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { FACTS_PATH } from "../formats/facts.ts";
import { installedCheckScript } from "../formats/install-paths.ts";
import {
  LOCKFILE_PATH,
  readLockfile,
  type ReadResult,
} from "../formats/keelson-files.ts";
import { contentOwners } from "../formats/lockfile.ts";
import type { CheckEntry } from "../formats/manifest.ts";
import {
  PROJECT_CHECKS,
  PROJECT_LABEL,
  projectScript,
  readProjectFile,
} from "../formats/project-files.ts";
import { repositoryPath } from "./glob.ts";
import { runHookModule, type ModuleRun } from "./hook-module.ts";

/** A check's time limit, in milliseconds (ADR 0060). */
export const CHECK_TIME_LIMIT_MS = 60_000;

/** What `runChecks` reads besides the repository. Tests inject it. */
export interface ChecksIo {
  /** The repository root: the folder that holds `.agents/`. */
  readonly root: string;
  /** True for `--staged`: only the files staged for commit are checked. */
  readonly staged: boolean;
  /** The environment git runs in, for `--staged`. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** A check's time limit in milliseconds; tests shorten it. */
  readonly limitMs?: number;
}

/** Why a check gave no list of findings: the finding says so. */
export type CheckFailure =
  "missing" | "timeout" | "threw" | "no-function" | "invalid-return";

/** One finding of one check. Stable fields: `--json` readers use them. */
export interface CheckFinding {
  /**
   * The locked pack, such as `official/tdd`, or `project` for a check in
   * `.agents/project/checks.json` (ADR 0065).
   */
  readonly pack: string;
  /** The check's id in its pack. */
  readonly check: string;
  /** The check's one-line description, from the lockfile. */
  readonly description: string;
  /**
   * The file, as the check gave it, or relative to the root with `/` when
   * it gave an absolute path inside the root. For a check that could not
   * run, its installed script.
   */
  readonly file: string;
  /** The 1-based line, when the check gave one. */
  readonly line?: number;
  readonly message: string;
  /** Present only on a finding about a check that could not run. */
  readonly failure?: CheckFailure;
}

export interface ChecksReport {
  /** The number of installed checks run. */
  readonly checks: number;
  readonly findings: readonly CheckFinding[];
}

/** A run's result: a report, or one line saying why no check ran. */
export type ChecksRun =
  | { readonly kind: "report"; readonly report: ChecksReport }
  | { readonly kind: "error"; readonly message: string };

/** One check to run. */
interface Planned {
  /** The pack, or `project` for the project's own check. */
  readonly pack: string;
  readonly check: CheckEntry;
  /** The check's script, relative to the repository root. */
  readonly script: string;
}

/** The finding a check returned, as the pack format gives it. */
interface Returned {
  readonly file: string;
  readonly line?: number;
  readonly message: string;
}

/** True when `value` is a string with something other than white space. */
function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * The findings in a check's return `value`, or undefined when it is not a
 * list of findings the pack format allows: each a plain object with a
 * non-blank `file` and `message`, and a `line` that is left out or a
 * positive integer, and no other key.
 */
export function checkFindings(value: unknown): Returned[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const findings: Returned[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== "object" || item === null || Array.isArray(item))
      return undefined;
    const fields = item as Record<string, unknown>;
    const extra = Object.keys(fields).filter(
      (key) => key !== "file" && key !== "line" && key !== "message",
    );
    if (extra.length > 0 || !isText(fields.file) || !isText(fields.message))
      return undefined;
    const line = fields.line;
    if (line === undefined) {
      findings.push({ file: fields.file, message: fields.message });
    } else if (Number.isInteger(line) && (line as number) > 0) {
      findings.push({
        file: fields.file,
        line: line as number,
        message: fields.message,
      });
    } else {
      return undefined;
    }
  }
  return findings;
}

/**
 * The staged files of the repository at `root`, relative to it with `/`:
 * what git lists as staged under the root, without deleted files and
 * submodules; undefined when git is missing, the root is not in a git
 * repository, or git fails. Names are read NUL-separated, exactly as
 * written.
 */
export function stagedFiles(
  root: string,
  env: Readonly<Record<string, string | undefined>>,
): string[] | undefined {
  const result = spawnSync(
    "git",
    [
      "diff",
      "--cached",
      "--name-only",
      "-z",
      "--diff-filter=d",
      "--relative",
      "--ignore-submodules=all",
    ],
    { cwd: root, env, encoding: "utf8" },
  );
  if (result.error !== undefined || result.status !== 0) return undefined;
  return result.stdout.split("\0").filter((name) => name !== "");
}

/** The facts file's content, or why it cannot be passed to the checks. */
type FactsRead =
  | { readonly kind: "facts"; readonly value: unknown }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "not-json" };

/**
 * The content of the facts file under `root`: `{}` when it is missing,
 * unreadable with the error's code when it exists but cannot be read,
 * not-json when it is not valid JSON, and otherwise as parsed, whether or
 * not it passes the facts schema.
 */
function readFacts(root: string): FactsRead {
  let text: string;
  try {
    text = readFileSync(join(root, FACTS_PATH), "utf8");
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") return { kind: "facts", value: {} };
    return { kind: "unreadable", reason: code ?? message };
  }
  try {
    return { kind: "facts", value: JSON.parse(text) as unknown };
  } catch {
    return { kind: "not-json" };
  }
}

/** The message of the one finding for a check that could not run. */
function failureMessage(run: ModuleRun, limitMs: number): string {
  switch (run.kind) {
    case "missing":
      return "The check's script is missing from the repository, so the check did not run.";
    case "timeout":
      return `The check ran over its ${limitMs / 1000}-second limit and was stopped.`;
    case "threw":
      return `The check failed: ${run.message}`;
    case "no-function":
      return "The check's script does not export one function, so the check did not run.";
    case "returned":
      return "The check returned something other than a list of findings in the pack format.";
  }
}

/** The failure kind for a run that gave no list of findings. */
function failureOf(run: ModuleRun): CheckFailure {
  return run.kind === "returned" ? "invalid-return" : run.kind;
}

/**
 * Runs the checks of the installed packs of the repository at `io.root`
 * and reports their findings (ADR 0060):
 * - a missing or invalid lockfile, a project checks file
 *   (`.agents/project/checks.json`) that is not valid or cannot be read, a
 *   facts file that cannot be read or is not valid JSON, and with `staged`
 *   a git that cannot list the staged files, are one error line each, and
 *   no check runs;
 * - without checks, the report has none;
 * - every check runs at once in its own worker with `{ root, files,
 *   facts }`: `files` is null for the whole repository, or with `staged`
 *   the staged files relative to the root with `/`, possibly none; `facts`
 *   is the facts file's content, `{}` when it is missing;
 * - a check that is missing, runs over its limit, throws, or returns
 *   anything but a list of findings yields one finding about itself;
 * - findings come by pack name, then by fork name under the fork's name
 *   (ADR 0071), each in its manifest's order, then the project's own checks in their file's order under the name `project`
 *   (ADR 0065), then the order the check returned them.
 */
export async function runChecks(io: ChecksIo): Promise<ChecksRun> {
  const lock = readLockfile(io.root);
  if (lock.state === "missing")
    return {
      kind: "error",
      message: `The repository has no lockfile (${LOCKFILE_PATH}), so no check ran.`,
    };
  if (lock.state === "invalid")
    return {
      kind: "error",
      message: `The lockfile (${LOCKFILE_PATH}) is not valid, so no check ran; keelson verify lists what is wrong.`,
    };
  let project: ReadResult<readonly CheckEntry[]>;
  try {
    project = readProjectFile(io.root, PROJECT_CHECKS);
  } catch {
    project = { state: "invalid", path: PROJECT_CHECKS.path, issues: [] };
  }
  if (project.state === "invalid")
    return {
      kind: "error",
      message: `The project's checks file (${PROJECT_CHECKS.path}) is not valid, so no check ran; keelson verify lists what is wrong.`,
    };
  const planned: Planned[] = [];
  for (const [pack, entry] of contentOwners(lock.value)) {
    for (const check of entry.checks ?? [])
      planned.push({
        pack,
        check,
        script: installedCheckScript(pack, check.script),
      });
  }
  for (const check of project.state === "valid" ? project.value : [])
    planned.push({
      pack: PROJECT_LABEL,
      check,
      script: projectScript(check.script),
    });
  if (planned.length === 0)
    return { kind: "report", report: { checks: 0, findings: [] } };
  const facts = readFacts(io.root);
  if (facts.kind === "unreadable")
    return {
      kind: "error",
      message: `The facts file (${FACTS_PATH}) cannot be read (${facts.reason}), so no check ran.`,
    };
  if (facts.kind === "not-json")
    return {
      kind: "error",
      message: `The facts file (${FACTS_PATH}) is not valid JSON, so no check ran.`,
    };
  let files: string[] | null = null;
  if (io.staged) {
    const staged = stagedFiles(io.root, io.env);
    if (staged === undefined)
      return {
        kind: "error",
        message:
          "--staged needs a git repository, and git could not list the staged files, so no check ran.",
      };
    files = staged;
  }
  const limitMs = io.limitMs ?? CHECK_TIME_LIMIT_MS;
  const input = { root: io.root, files, facts: facts.value };
  const runs = await Promise.all(
    planned.map(({ script }) =>
      runHookModule(join(io.root, script), input, limitMs),
    ),
  );
  const findings: CheckFinding[] = [];
  runs.forEach((run, index) => {
    const { pack, check, script } = planned[index] as Planned;
    const about = { pack, check: check.id, description: check.description };
    const returned =
      run.kind === "returned" ? checkFindings(run.value) : undefined;
    if (returned === undefined) {
      findings.push({
        ...about,
        file: script,
        message: failureMessage(run, limitMs),
        failure: failureOf(run),
      });
      return;
    }
    for (const finding of returned) {
      const inside = isAbsolute(finding.file)
        ? repositoryPath(io.root, finding.file)
        : undefined;
      findings.push({ ...about, ...finding, file: inside ?? finding.file });
    }
  });
  return { kind: "report", report: { checks: planned.length, findings } };
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * The report as text: per finding, its file (and line) and the pack and
 * check, then the message and the check's description; then one summary
 * line. `keelson checks` and the runner print exactly this.
 */
export function formatChecksReport(report: ChecksReport): string {
  if (report.checks === 0) return "checks: there are no checks.\n";
  const lines: string[] = [];
  for (const finding of report.findings) {
    const where =
      finding.line === undefined
        ? finding.file
        : `${finding.file}:${finding.line}`;
    lines.push(
      `${where}  ${finding.pack}/${finding.check}`,
      `  ${finding.message}`,
      `  Check: ${finding.description}`,
    );
  }
  if (report.findings.length > 0) lines.push("");
  lines.push(
    `checks: ${plural(report.checks, "check")} run: ${plural(report.findings.length, "finding")}.`,
  );
  return `${lines.join("\n")}\n`;
}

/** What a run prints, and its exit code. */
export interface ChecksOutput {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

/**
 * What `keelson checks` and the runner's `checks` print for `run`, and
 * their exit code: the report as text, or with `json` as one JSON
 * document, exiting 1 when there is any finding and 0 otherwise; an error
 * is one line on standard error, exiting 1.
 */
export function checksOutput(run: ChecksRun, json: boolean): ChecksOutput {
  if (run.kind === "error")
    return { stdout: "", stderr: `keelson checks: ${run.message}\n`, code: 1 };
  const { report } = run;
  return {
    stdout: json
      ? `${JSON.stringify(report, null, 2)}\n`
      : formatChecksReport(report),
    stderr: "",
    code: report.findings.length > 0 ? 1 : 0,
  };
}
