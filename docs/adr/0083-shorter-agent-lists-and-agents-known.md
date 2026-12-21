# ADR 0083: Shorter agent lists and `agents known`

- **Status:** Superseded in part by
  [ADR 0092](0092-list-prompts-through-clack.md): the agents question is a list
  to tick
- **Date:** 2026-12-20

## Context

Since stage 9 the agent table has 89 rows
([ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)). The agents
question of `init` and `adopt` named every id, and so did every refusal of an
unknown id: `agents add`, `agents remove`, `sync`, and the runner's `sync` and
`verify`. A question or an error with 89 ids is hard to read, and the first
thing a new user does is answer that question
([ADR 0077](0077-what-init-checks-asks-and-writes.md)). Most of those ids are
seeded rows, which keelson writes skills for but has not checked
([Adapters](../spec/adapters.md#row-states)).

## Decision

- **The question.** The agents question names the ids of the verified rows, then
  of the checked rows, each in the table's order, then says "or another known
  agent id (keelson agents known)". Today it reads: "Which agents does the
  project use? Give their ids separated by spaces: claude-code, codex,
  kimi-code, cursor, cursor-terminal-ui, copilot, opencode, or another known
  agent id (keelson agents known). Enter for none." An unknown id is named with
  its closest known ids, and the question is asked again.
- **Refusals.** Every refusal of an unknown id names the closest known ids, at
  most three, or says that none is close, and points to `keelson agents known`.
  It no longer lists every id. `agents add` and `agents remove` say, for
  example,
  `keelson's agent table has no agent "claude-cod"; the closest known id is claude-code.`,
  then `Give a known agent id; keelson agents known lists them all.` `sync` and
  the runner add the closest ids to each `unknown agent: <id>` line.
- **Closest match.** A known id is close when, ignoring case, it is at most one
  edit (an inserted, deleted or replaced character) from the id given, two when
  the id given has more than four characters; when it begins with the id given
  and that has three or more characters; or when the id given is the known id
  followed by `-` and more. The closest come first, in the table's order on a
  tie. The method is plain edit distance with a small threshold and a prefix
  test, so the same input always gives the same answer, without a dependency.
- **`agents known`.** `keelson agents known` prints every row of the agent
  table, in the table's order, with its id and state; with `--json`, `agents`,
  one entry per row with `id` and `state`. It reads no file and writes nothing,
  so it needs no keelson file and works offline. An argument exits `2`, as for
  `agents`.
- **Names.** The decision also asked for each row's name. The agent table has no
  name field, so `agents known` prints id and state, and whether rows get a name
  is an [open question](../spec/adapters.md#open-questions).

## Consequences

- The question shows seven ids, the agents keelson writes everything for, and a
  person with another agent has one command to find its id.
- An unknown id is answered with the likely id rather than a list to scan.
- `keelson --help` lists `agents known`.
- When a row moves to checked or verified, the question shows it without any
  other change.

## Alternatives considered

- **Closest matches only.** Name the closest ids on an error, and no pointer.
  Rejected: when nothing is close, the person has no way to see the known ids.
- **Leave as is.** Rejected: 89 ids in the first question a new user sees, and
  in every refusal.
- **`agents list`.** Rejected: next to `agents`, which lists the project's
  agents, a second list command reads as the same thing. `known` says what it
  lists.
- **Link to the docs.** Point to the agent table in the documentation instead of
  a command. Rejected: it needs a browser and the network, and the docs can
  differ from the table the installed CLI ships.

## Related

- [ADR 0068](0068-what-adopt-detects-asks-and-writes.md)
- [ADR 0077](0077-what-init-checks-asks-and-writes.md)
- [ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)
- [CLI](../spec/cli.md#agents)
- [Adapters](../spec/adapters.md#row-states)
