// Running git for git sources (docs/spec/lockfile-and-updates.md#fetch-mechanics):
// as a child process, with an argument array and no shell, in the command's
// environment, so the user's own git configuration, keys and credential
// helpers apply. Only commands git 2.25 has are used.

import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { CommandError } from "./command.ts";

/** What a failed git command means to the user, and what to do. */
export interface GitFailure {
  readonly message: string;
  readonly fix: string;
}

export interface GitOptions {
  /** The environment git runs in: the command's `io.env`. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The folder git runs in; the current folder when absent. */
  readonly cwd?: string;
  /** Bytes written to git's standard input. */
  readonly input?: Uint8Array;
  /** The error thrown when git runs and fails, with git's stderr as details. */
  readonly failure: GitFailure;
}

/** The error for git that cannot be started: missing from PATH, or not runnable. */
function cannotStart(error: NodeJS.ErrnoException): CommandError {
  return new CommandError(
    error.code === "ENOENT"
      ? "git is not installed, or is not on PATH, and keelson needs it to read git sources."
      : `git cannot be started (${error.message}), and keelson needs it to read git sources.`,
    "Install git and make sure the git command is on PATH, then run the command again.",
  );
}

/**
 * Runs `git <args>` and resolves to its standard output. Rejects with a
 * CommandError when git cannot be started, such as when it is not
 * installed, and with `options.failure` when git exits non-zero.
 */
export function runGit(
  args: readonly string[],
  options: GitOptions,
): Promise<Buffer> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(options.env)) {
    if (value !== undefined) env[key] = value;
  }
  return new Promise((resolve, reject) => {
    const child = spawn("git", [...args], {
      cwd: options.cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    // git may exit before reading all its input; that is reported by its exit code.
    child.stdin.on("error", () => undefined);
    child.on("error", (error: NodeJS.ErrnoException) => {
      reject(cannotStart(error));
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve(Buffer.concat(out));
        return;
      }
      const stderr = Buffer.concat(err).toString("utf8");
      reject(
        new CommandError(
          options.failure.message,
          options.failure.fix,
          stderr
            .split(/\r?\n/)
            .filter((line) => line.trim() !== "")
            .map((line) => `  ${line}`),
        ),
      );
    });
    child.stdin.end(options.input);
  });
}
