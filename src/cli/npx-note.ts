// The closing note of a run through npx without an install: keelson's
// messages name commands as `keelson <command>`, which such a person cannot
// run (docs/spec/cli.md, "Common behavior"; ADR 0104).

import type { Command, CommandIo } from "./command.ts";

/** The line such a run ends with when its output names a keelson command. */
export const NPX_NOTE =
  "Note: keelson is not installed here, so run its commands as npx @keelson-sh/keelson <command>, or install it with npm install -g @keelson-sh/keelson.\n";

/**
 * True when `entry`, the path of the file keelson runs from, lies in npm's
 * npx cache: one of its folders is named `_npx`. npx puts a package there
 * when no install in the project or on the machine provides it, so the
 * command `keelson` is then not on the person's PATH.
 */
export function runsFromNpxCache(entry: string): boolean {
  return entry.split(/[\\/]/).includes("_npx");
}

/** The start of an error line, `keelson <command>: `, which names no command to run. */
const ERROR_PREFIX = /^keelson [a-z]+(?: [a-z]+)?: /;

/**
 * A test for text that names one of `commands` as something to run, such as
 * "Run keelson sync". The scoped form, `@keelson-sh/keelson sync`, and the
 * command name that starts an error line do not count.
 */
function commandNamer(commands: readonly Command[]): (text: string) => boolean {
  const first = new Set(commands.map((command) => command.name.split(" ")[0]));
  const named = new RegExp(
    `(?<![/\\w-])keelson (?:${[...first].join("|")})\\b`,
  );
  return (text) =>
    text.split("\n").some((line) => named.test(line.replace(ERROR_PREFIX, "")));
}

/**
 * Wraps `io` to watch what a command prints through it. `named()` is true
 * once text on either stream named one of `commands`.
 */
export function watchForCommands(
  io: CommandIo,
  commands: readonly Command[],
): { readonly io: CommandIo; readonly named: () => boolean } {
  const names = commandNamer(commands);
  let named = false;
  const see = (text: string): void => {
    named ||= names(text);
  };
  return {
    io: {
      ...io,
      out: (text) => {
        see(text);
        io.out(text);
      },
      err: (text) => {
        see(text);
        io.err(text);
      },
    },
    named: () => named,
  };
}
