# ADR 0107: One question for every shared name, then one by one

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

A pack's skill or rule name that project-owned content already uses is asked
about per name, in a terminal only: keep yours, the default, or replace it with
the pack's ([ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md)).
`adopt` asks the same way for the packs it installs
([ADR 0068](0068-what-adopt-detects-asks-and-writes.md)).

Two things were missing.

- A repository that already has many skills meets one yes/no question per name.
  A person who knows they want all of their own, or all of the packs', answers
  the same thing many times.
- A run without a terminal keeps every name, so `add` refuses and `adopt` leaves
  the pack out. An agent or a script that wants the pack's version has to delete
  the project's content first, by hand.

keelson is meant to be one handler for shared content that a project can add to
and override, as layers. The person adopting it chooses, name by name if they
like, which layer wins.

## Decision

**One question first.** When `add` or `adopt`, in a terminal, has two or more
skill, rule or MCP server names left to ask about, it lists them, one line each,
and asks once: "Your project already uses these names. Which do you want?"

| Answer                | What it does                                                                         |
| --------------------- | ------------------------------------------------------------------------------------ |
| Keep all of mine      | Keeps each, as answering keep to every question. Enter gives this.                   |
| Use all of the packs' | Replaces each, as answering replace to every question.                               |
| Choose one by one     | Asks per name, as [ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md) says. |

- The answer holds for the rest of the run: a name found later, such as one of a
  suggested pack that was accepted, or an MCP server `adopt` finds while it
  builds the plan, gets the same answer, and the question is not asked again.
- With exactly one name, the single question of ADR 0067 is asked, as before.
- A fork is not part of this. "dev/tdd was forked as tdd. Replace the fork with
  the pack?" is always asked on its own.
- `update` is unchanged.

**`--collisions <keep|replace>`.** `add` and `adopt` take this option. It gives
the answer for every skill, rule and MCP server name without a question, in a
terminal or not:

- `keep` keeps each. A pack that uses a kept name is not installed, with the
  packs that need it, and the exit code is as for a keep answered in a terminal.
- `replace` replaces each. The plan lists every file it deletes or writes over,
  and still needs `--yes`, or a yes in a terminal, to be applied.
- A fork collision is not settled by it: a run without questions keeps the fork
  and refuses, as before.
- Any other value is a usage error, exit `2`.
- `add` on a pack that is already installed is an update, which the option does
  not change.

The option was proposed during implementation, to close the second gap above,
and is awaiting the user's confirmation in review.

**Without the option, a run without a terminal is unchanged**: every name is
kept, `add` names each collision and exits non-zero, and `adopt` leaves the pack
out.

This supersedes the "asked per name" part of
[ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md) for `add` and
`adopt`, and the matching point under "Picking and installing packs" in
[ADR 0068](0068-what-adopt-detects-asks-and-writes.md).

## Consequences

- Adopting a repository with many skills of its own takes one answer, not one
  per name.
- An agent can run `keelson add <pack> --collisions replace` to see the plan,
  then again with `--yes`.
- One keep still leaves the whole pack out. A pack installed with some of its
  skills or rules overridden by the project's own, which is what a full
  hierarchy of layers needs, is not built: it changes the lockfile, verify,
  update and remove, and needs its own design
  ([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).
- `--json` reports each choice in `collisions`, as before, whichever way it was
  made.

## Alternatives considered

- **Per-name questions only.** Too many questions for a repository with many
  skills of its own.
- **`--yes` replacing.** `--yes` accepts the plan and takes no other decision
  ([ADR 0037](0037-no-terminal-runs-and-command-rule.md)).
- **A global option.** Only `add` and `adopt` install packs over project-owned
  names with a question; `update` leaves a unit undone instead.
- **Asking the first question for one name too.** It adds a step to the common
  case of a single shared name.
- **Forks under the same answer.** Replacing a fork drops a team's deliberate
  changes, so it keeps its own question.

## Related

- [ADR 0040](0040-name-collisions.md): two packs with one name are refused.
- [ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md): the question per
  name.
- [ADR 0068](0068-what-adopt-detects-asks-and-writes.md): what `adopt` asks.
- [ADR 0092](0092-list-prompts-through-clack.md): list questions.
- [ADR 0106](0106-a-project-mcp-entry-stands-in-for-a-packs.md): the project's
  MCP entry stands in for a pack's.
