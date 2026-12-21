# ADR 0094: A notice for agents not tested in a real session

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Three agents are tested in real sessions: Claude Code, Codex CLI and Kimi Code
([ADR 0064](0064-three-agents-tested-in-real-sessions.md)). Every other row of
the agent table is `checked`, written from the agent's documentation, or
`seeded`, taken from public agent lists
([ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)). The agent report
shows each row's state, but a person who picks Cursor or Amp is not told what
`checked` or `seeded` means for them, or what to do when keelson's files do not
work.

## Decision

- **A note in every writing command and in `agents`** when the project lists an
  agent whose row is not `verified`: "keelson has not tested its files for <ids>
  in a real session yet: a checked agent's files follow its documentation, and a
  seeded agent's come from public agent lists. If something does not work for
  one, open an issue or a pull request at
  https://github.com/keelson-sh/keelson." It is the last of the agent report's
  notes, and `--json` carries it in `notes`.
- **The agents list** of `init` and `adopt` adds "not tested yet" to each
  `checked` row's hint, and its "Another agent…" entry says none of the rest is
  tested.
- **No new field.** The notice comes from the row's state. When a real session
  passes the checklist and the row becomes `verified`, the notice goes away for
  that agent.

## Consequences

- People using an untested agent know it, and know where to report a problem or
  send the fix, which is how a row gets checked or verified.
- A project with an untested agent gets one more note on every writing command.
- The notice is advice, not a warning: it does not change the exit code.

## Alternatives considered

- **A warning that fails the command.** Rejected: the files are written as the
  agent's documentation says, and most will work.
- **A separate `tested` field in each row.** Rejected: `verified` already means
  run in a real session ([Adapters](../spec/adapters.md#row-states)); a second
  field could disagree with it.
- **Only the agent report's state column.** Rejected: it does not say what the
  state means for the person or what to do.

## Related

- [ADR 0013](0013-all-agents-in-two-tiers.md)
- [ADR 0064](0064-three-agents-tested-in-real-sessions.md)
- [ADR 0092](0092-list-prompts-through-clack.md)
- [Adapters](../spec/adapters.md#row-states)
