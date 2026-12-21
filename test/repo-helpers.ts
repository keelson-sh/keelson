// Temporary repositories for command tests: a repository next to a copy of
// the fixture source, a way to run keelson and the installed runner in it,
// and a snapshot of its files and folders.

import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import type { CommandIo } from "../src/cli/command.ts";
import { main } from "../src/cli/main.ts";
import { CONFIG_PATH, RUNNER_PATH } from "../src/formats/keelson-files.ts";

export const root = fileURLToPath(new URL("..", import.meta.url));

const temps: string[] = [];
after(() => {
  for (const dir of temps) removeTemp(dir);
});

/**
 * Removes the temporary folder `dir`. Git writes its object files
 * read-only, and Windows may refuse to delete a read-only file, so on a
 * failure every file is made writable and the removal is tried again.
 */
function removeTemp(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    const entries = readdirSync(dir, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) chmodSync(join(entry.parentPath, entry.name), 0o666);
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A new folder under the OS temp folder, removed after the tests. */
export function tempDir(prefix = "keelson-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

export function write(dir: string, path: string, text: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

/**
 * A temporary folder holding `repo/`, the repository the command runs in,
 * with the given files, and `catalog/`, a copy of the fixture source, so the
 * source's path from the repository is `../catalog`. Returns the repository.
 */
export function setup(files: Record<string, string> = {}): string {
  const dir = tempDir("keelson-repo-");
  cpSync(join(root, "test/fixtures/source"), join(dir, "catalog"), {
    recursive: true,
  });
  const repo = join(dir, "repo");
  mkdirSync(repo);
  for (const [path, text] of Object.entries(files)) write(repo, path, text);
  return repo;
}

/** The keelson file `source add dev ../catalog` writes in an empty repository. */
export const devConfig = `${JSON.stringify({ schema: 1, agents: [], sources: { dev: "../catalog" } }, null, 2)}\n`;

export interface Run {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  readonly questions: readonly string[];
}

/**
 * Runs keelson in `repo`. `answers` are given in order to the questions
 * asked, and `typed` to the text prompts; a run with either has a
 * terminal, one without has none.
 */
export async function run(
  repo: string,
  args: readonly string[],
  options: {
    answers?: boolean[];
    typed?: string[];
    /** Answers to the list questions: a value for one pick, values for many. */
    picked?: (string | string[])[];
    io?: Partial<CommandIo>;
  } = {},
): Promise<Run> {
  const printed = { out: "", err: "" };
  const questions: string[] = [];
  const answers = [...(options.answers ?? [])];
  const typed = [...(options.typed ?? [])];
  const picked = [...(options.picked ?? [])];
  const pick = (question: string): string | string[] => {
    questions.push(question);
    const answer = picked.shift();
    if (answer === undefined) throw new Error(`unexpected list: ${question}`);
    return answer;
  };
  const code = await main(args, {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    terminal:
      options.answers !== undefined ||
      options.typed !== undefined ||
      options.picked !== undefined,
    env: {},
    cwd: repo,
    ask: (question) => {
      questions.push(question);
      const answer = answers.shift();
      if (answer === undefined)
        return Promise.reject(new Error(`unexpected question: ${question}`));
      return Promise.resolve(answer);
    },
    prompt: (question) => {
      questions.push(question);
      const answer = typed.shift();
      if (answer === undefined)
        return Promise.reject(new Error(`unexpected prompt: ${question}`));
      return Promise.resolve(answer);
    },
    select: (question) => {
      const answer = pick(question);
      if (typeof answer !== "string")
        return Promise.reject(new Error(`a list answer for: ${question}`));
      return Promise.resolve(answer);
    },
    multiselect: (question) => {
      const answer = pick(question);
      if (typeof answer === "string")
        return Promise.reject(new Error(`a single answer for: ${question}`));
      return Promise.resolve(answer);
    },
    clock: () => new Date(2027, 0, 4, 12),
    ...options.io,
  });
  return { code, ...printed, questions };
}

/**
 * A repository with the fixture source added as `dev` and the given packs
 * added with `--yes`, or with yes answers for a pack that asks (helper-pack
 * asks about its hooks and checks), plus the given files written before.
 */
export async function installed(
  packs: readonly string[],
  files: Record<string, string> = {},
): Promise<string> {
  const repo = setup({ [CONFIG_PATH]: devConfig, ...files });
  for (const pack of packs) {
    const result =
      pack === "dev/helper-pack"
        ? await run(repo, ["add", pack], { answers: [true, true] })
        : await run(repo, ["add", "--yes", pack]);
    if (result.code !== 0) throw new Error(result.err);
  }
  return repo;
}

/**
 * A repository with the fixture source added as `dev` by `source add`, and
 * example-pack added from it with `add --yes`: installed from a local folder.
 */
export async function installFromLocalFolder(): Promise<string> {
  const repo = setup();
  for (const args of [
    ["source", "add", "--yes", "dev", "../catalog"],
    ["add", "--yes", "dev/example-pack"],
  ]) {
    const result = await run(repo, args);
    assert.equal(result.code, 0, result.err);
  }
  return repo;
}

/** A copy of the repository `repo` in a new temporary folder. */
export function copyRepo(repo: string): string {
  const copy = join(tempDir("keelson-copy-"), "repo");
  cpSync(repo, copy, { recursive: true });
  return copy;
}

/**
 * Runs `node .agents/keelson/runner.mjs` of `repo` with `args`, as CI does:
 * with the running Node, from a folder outside the repository, and without
 * the `CI` variable, so only the repository decides the result.
 */
export function spawnRunner(
  repo: string,
  args: readonly string[],
): SpawnSyncReturns<string> {
  const env = { ...process.env };
  delete env.CI;
  return spawnSync(process.execPath, [join(repo, RUNNER_PATH), ...args], {
    cwd: tmpdir(),
    encoding: "utf8",
    env,
  });
}

/**
 * Every folder (with a trailing `/`) and file under `dir`, relative with
 * `/`, to its bytes as hex; folders map to "folder".
 */
export function tree(dir: string, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      out.set(`${rel}/`, "folder");
      for (const [path, value] of tree(dir, rel)) out.set(path, value);
    } else {
      out.set(rel, readFileSync(join(dir, rel), "hex"));
    }
  }
  return out;
}

export function text(repo: string, path: string): string {
  return readFileSync(join(repo, path), "utf8");
}

/** Changes the JSON file at `path` in `repo` with `change`, and writes it back. */
export function editJson(
  repo: string,
  path: string,
  change: (value: Record<string, unknown>) => void,
): void {
  const value = JSON.parse(text(repo, path)) as Record<string, unknown>;
  change(value);
  write(repo, path, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * The files under `folder` in `repo`, relative to `folder`, with their
 * bytes as hex; none when the folder is missing.
 */
export function filesIn(repo: string, folder: string): Map<string, string> {
  if (!existsSync(join(repo, folder))) return new Map();
  return new Map(
    [...tree(join(repo, folder))].filter(([path]) => !path.endsWith("/")),
  );
}

/**
 * A copy of the repository `repo` from {@link setup} with the catalog next
 * to it, so its `../catalog` source still resolves.
 */
export function copyWithCatalog(repo: string): string {
  const dir = tempDir("keelson-copy-");
  cpSync(dirname(repo), dir, { recursive: true });
  return join(dir, "repo");
}
