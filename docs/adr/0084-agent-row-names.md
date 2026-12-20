# ADR 0084: Agent row names

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

`keelson agents known` lists the 89 rows of the agent table, and an agent's id
is not always what a person calls it: `copilot` is GitHub Copilot, `bob` is IBM
Bob, `factory-droid` is Droid. The table held no name for a row, so the command
printed only ids and states, and the question was left open
([ADR 0083](0083-shorter-agent-lists-and-agents-known.md)).

The seeded rows come from three lists, each read at a fixed commit
([ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)). Each list names
the agents it holds, and the lists do not always agree: the skills CLI says
Droid and Augment, rulesync Factory Droid and AugmentCode.

## Decision

- **The field.** An agent row has an optional `name`, one line of text: the
  agent's display name, such as `Claude Code` or `Cursor (Terminal UI)`. Every
  shipped row has one.
- **Where it comes from.** A `checked` or `verified` row takes the name its own
  documentation uses: Claude Code, Codex CLI, Cursor, Cursor (Terminal UI),
  GitHub Copilot, OpenCode and Kimi Code CLI. Cursor keeps its name
  ([ADR 0053](0053-cursor-name-and-agent-table-rows.md)), and its terminal UI is
  named after the surface, as its id is. A `seeded` row takes the name that the
  first list in its `seeded.lists` gives it, in the order skills CLI, rulesync,
  Ruler, which is the order ADR 0080 uses when the lists disagree on skill
  folders. The lists are the ones at the commits
  [Adapters](../spec/adapters.md#which-agents-are-listed) and `NOTICE` state;
  `seeded` records which ones a row came from, so no new source field is needed.
- **Where it shows.** `agents known` prints each row's id, state and name; with
  `--json`, each entry has `id`, `state` and `name`. `keelson agents` prints a
  column of each agent's name after its state, and its `--json` gives each agent
  `name` after `state`. The reports of `sync`, `add` and `update` stay as they
  are: their lines already carry four columns and words at the end.
- **Not in the runner.** The runner's bundle keeps only each row's id, hooks and
  skill folders ([ADR 0066](0066-the-runners-sync.md)), so the name does not
  reach it.

## Consequences

- A person who knows the product name finds its id in `agents known`.
- A seeded row's name is the list's, with its spelling, such as `bb`, `fx`,
  `jcode` and `Pool (Poolside)`. When a row is checked against the agent's own
  documentation, its name is read there too.
- Names stay out of the keelson file, the lockfile and the adapter files, so a
  changed name changes no generated file.

## Alternatives considered

- **No name.** Rejected: an id alone does not tell a person which product it is,
  and 89 ids are many to guess from.
- **A required name.** Rejected: a row added by hand, or in a test, works
  without one; the shipped table's test asks for a name on every row.
- **A name in every agent report.** Rejected: the reports of `sync`, `add` and
  `update` say what each agent gets after a change, and a wider line there helps
  no one; `keelson agents` is where a person looks an agent up.
- **The longest or most official name among the lists.** Rejected: it needs a
  judgment per row. The first list in a fixed order gives the same name every
  time and follows ADR 0080's order.

## Related

- [ADR 0053](0053-cursor-name-and-agent-table-rows.md)
- [ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)
- [ADR 0083](0083-shorter-agent-lists-and-agents-known.md)
- [Adapters](../spec/adapters.md#row-format)
- [CLI](../spec/cli.md#agents)
