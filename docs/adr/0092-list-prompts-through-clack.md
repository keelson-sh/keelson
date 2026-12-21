# ADR 0092: List prompts through @clack/prompts

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

`init` and `adopt` asked their questions as typed text on `node:readline`. The
agents question named seven ids and asked for them separated by spaces
([ADR 0083](0083-shorter-agent-lists-and-agents-known.md)); the set question
asked for 1 or 2 ([ADR 0091](0091-init-installs-the-recommended-set.md)); adopt
asked for suggestion numbers and for the number of a fact's value. When the
maintainer tested `init` from the packed 0.1.0 tarball, the agents question was
the first thing on screen, and it read as a wall of ids. Setup tools such as
create-vite ask with a list instead: the arrow keys move, Space ticks an entry,
Enter goes on. A person who is not an engineer does not have to know or spell an
id.

Drawing such a list needs the terminal in raw mode, redrawn on each key, on
Linux, macOS and Windows terminals. keelson had one runtime dependency, `yaml`,
and adds another only when the maintainer agrees
([ADR 0032](0032-build-and-test-foundations.md)).

## Decision

- **The dependency.** The CLI depends on `@clack/prompts`, pinned to an exact
  version (1.9.0 when this was written), the library create-vite uses. It and
  its dependencies are MIT-licensed, have no install script, and need Node 20.12
  or later, below the CLI's floor. The runner does not use it and still has no
  dependency.
- **The command io** gains two questions besides `ask` and `prompt`: `select`,
  one entry picked from a list, and `multiselect`, any entries ticked, with an
  option to filter the list by typing. `ask` takes the answer Enter gives, no
  when absent. The executable wires all four to clack on standard error, so
  standard output keeps only the command's report and `--json` stays one
  document. Tests inject them, as before.
- **Cancel.** Ctrl-C on any question stops the command, as it stops create-vite:
  keelson says the command was cancelled and nothing was written, and exits 1.
  Every question comes before the plan is applied, so nothing is half done. The
  text prompts on `node:readline` read Ctrl-C as an empty answer and went on to
  the next question.
- **The agents question** is a list to tick from: the verified rows, then the
  checked ones, each in table order and shown by name with the id as a hint, and
  a last entry, "Another agent…". Ticking that one asks a second list of every
  other known agent, which typing filters. Nothing ticked is no agents. An id
  can no longer be mistyped, so the closest-id message of ADR 0083 is left only
  to `agents add` and the keelson file's errors.
- **The set question** of `init` is a list of two: "Recommended set (core +
  software-engineering)", first and picked on Enter, and "Core only".
- **adopt's questions.** The suggestions are a list to tick, each entry the line
  adopt printed before, bundles first. A fact two values fit is a list of the
  values and "Leave it out". A conventional command is a yes/no question with
  yes as the default. Yes/no questions elsewhere, such as the plan question, are
  drawn by clack as well, with no as the default as before.
- **Text stays text.** A question whose answer is free text, such as a missing
  fact or the tracker type of an unknown host, is a clack text prompt.

## Consequences

- The first screen of `init` is a short list of agent names.
- `npm install` of the CLI installs seven packages instead of one. Only the two
  direct dependencies are pinned; clack's own dependencies come in on caret
  ranges, as for any npm package.
- What a question shows is drawn by clack, so its footer of keys and its look
  can change with a new clack version; tests check the values a question returns
  through injected prompts, and drive the real prompts with a fake terminal.
- The [CLI spec](../spec/cli.md) describes the questions as lists.

## Alternatives considered

- **Write the prompts on `node:readline` raw mode.** Rejected: no dependency,
  but keelson would own the redrawing, the key handling and the Windows terminal
  cases that clack already handles.
- **Only the agents question as a list.** Rejected: the set and adopt's
  questions would still ask for numbers, so one run would mix two styles.
- **Every known agent in one searchable list.** Rejected: about 50 entries put
  the agents keelson has checked among ones it has only seeded.

## Related

- [ADR 0032](0032-build-and-test-foundations.md)
- [ADR 0083](0083-shorter-agent-lists-and-agents-known.md)
- [ADR 0091](0091-init-installs-the-recommended-set.md)
- [CLI](../spec/cli.md#init)
