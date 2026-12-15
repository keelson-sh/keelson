// Temporary repositories for command tests: a repository next to a copy of
// the fixture source, a way to run keelson in it, and a snapshot of its
// files and folders.

import {
  cpSync,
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
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";

export const root = fileURLToPath(new URL("..", import.meta.url));

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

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
  const dir = mkdtempSync(join(tmpdir(), "keelson-repo-"));
  temps.push(dir);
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
 * asked; a run with answers has a terminal, one without has none.
 */
export async function run(
  repo: string,
  args: readonly string[],
  options: { answers?: boolean[]; io?: Partial<CommandIo> } = {},
): Promise<Run> {
  const printed = { out: "", err: "" };
  const questions: string[] = [];
  const answers = [...(options.answers ?? [])];
  const code = await main(args, {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    terminal: options.answers !== undefined,
    env: {},
    cwd: repo,
    ask: (question) => {
      questions.push(question);
      const answer = answers.shift();
      if (answer === undefined)
        return Promise.reject(new Error(`unexpected question: ${question}`));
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
