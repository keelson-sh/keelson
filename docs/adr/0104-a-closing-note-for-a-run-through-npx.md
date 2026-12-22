# ADR 0104: A closing note for a run through npx

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

keelson's messages name its commands as `keelson <command>`: "Run keelson
adopt", "add the agent you use with keelson agents add <id>". About a hundred
messages do. The README's first command is `npx @keelson-sh/keelson init`, and a
person who starts that way has no `keelson` command. Typing what a message names
fails with "command not found", and `npx keelson` asks the registry for the
unscoped name, which another account holds
([ADR 0087](0087-the-scoped-package-name.md)). 0.1.0 left this to one sentence
in the README.

When npx finds no install of a package, in the project or on the machine, it
puts the package in a folder named `_npx` in npm's cache and runs it from there.
A dev dependency and a global install run from elsewhere, and both give the
person `keelson` or `npx keelson`.

## Decision

- **One note.** When keelson runs from npm's npx cache and what the command
  printed names a keelson command, the run ends with one line: "Note: keelson is
  not installed here, so run its commands as npx @keelson-sh/keelson <command>,
  or install it with npm install -g @keelson-sh/keelson."
- **From the npx cache** means a folder named `_npx` is on the path of the file
  keelson runs from.
- **Names a command** means the text holds `keelson` followed by the first word
  of a command's name, such as `keelson add`. The scoped form,
  `@keelson-sh/keelson add`, does not count, and neither does the
  `keelson <command>:` that starts an error line.
- **Where.** The note is the last line on standard error, so standard output is
  the same as from an install.
- **Not with `--json`, `--help` or `--version`.** Nothing is added to them.
- **An installed keelson prints no note.** No message changes, and the note
  never changes the exit code.

## Consequences

- A person who started with `npx` reads, at the end of a run, how to run what
  keelson named.
- A run that names no command, such as a passing `verify` in CI, prints nothing
  more.
- Another package runner, such as `pnpm dlx`, `yarn dlx` or `bunx`, keeps the
  package elsewhere and gets no note. The README still says how to run the
  commands.
- The test for a named command reads keelson's own output as text. A message
  that used a command's name as an ordinary word after "keelson" would count as
  naming it; none does today.

## Alternatives considered

- **Printing every command in the scoped form in such a run.** Each line could
  be pasted as it is. Rejected: about a hundred messages in 35 files would have
  to go through one helper, and the lines get long.
- **Leaving the CLI as it is,** with the README's sentence. Rejected: when a
  named command fails, the person is reading keelson's output, not the README.

## Related

- [ADR 0087](0087-the-scoped-package-name.md)
- [CLI reference](../spec/cli.md#common-behavior)
