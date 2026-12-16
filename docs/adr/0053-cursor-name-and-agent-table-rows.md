# ADR 0053: Cursor keeps its name, and the agent table's row format

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Roadmap stage 4 wrote the agent table's rows for the five verified agents from
each agent's own documentation ([Adapters](../spec/adapters.md)). Two things
came out of that reading that no ADR records.

**Cursor's name.** Cursor's documentation now redirects to `docs.grok.com`,
which calls the product Grok Build and its two surfaces the Agents Window and
the Terminal UI. For example, `cursor.com/docs/context/rules` redirects to
`docs.grok.com/build/agents-window/rules`. Codex's documentation likewise moved,
to `learn.chatgpt.com`. keelson's ADRs, the v1 done criteria and the agent
table's ids (`cursor`, `cursor-terminal-ui`) all say Cursor.

**The row format.** The row format in the adapters page was a sketch written
before any row was. It could not hold what the documentation says:

- Codex expresses a `manual` skill in a file of its own, `agents/openai.yaml`,
  under nested keys, and OpenCode under `metadata` in the frontmatter, so a
  marker is not always one frontmatter key.
- Cursor's Agents window wants `.mdc` files with one string of comma-separated
  globs and a fixed `alwaysApply: false`; Claude Code wants a YAML list; Copilot
  a `.instructions.md` file.
- OpenCode's servers sit under two keys, `mcp.servers`, and it wants the command
  and its arguments as one list, `"type": "local"` and its own form of variable
  reference. Codex forwards variables by name. Two agents share `.mcp.json`, and
  Cursor's terminal UI reads other agents' MCP files.
- Hook configs have four layouts, and the reply shape differs between the two
  events of one agent.
- Several rows have items the documentation does not settle, which must not be
  written as fact.
- Each row was read from several pages, not one.

Both were settled by the coordinator of the stage 4 work on the maintainer's
behalf, while the maintainer was away, and are to be reviewed by the maintainer.

## Decision

**Cursor keeps its name.** keelson keeps the ids `cursor` and
`cursor-terminal-ui` and calls the product Cursor in its docs. The adapters page
notes that Cursor's documentation now lives at `docs.grok.com` under the name
Grok Build, and the rows' `checked.sources` give the `docs.grok.com` URLs. The
ids can still change before keelson's first publish (roadmap stage 9).

**The row format** is the one in [Adapters](../spec/adapters.md#row-format),
which the agent table's schema enforces (`src/formats/agent-table.ts`). Against
the first sketch it changes or adds:

| Field                 | What changed                                                                                                                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `checked`             | `sources`, the URL of every page read, in place of one `source`.                                                                                                                                                                                                                                             |
| `entry.pointer`       | Absent when the agent reads `AGENTS.md` whatever else exists.                                                                                                                                                                                                                                                |
| `skills.duplicates`   | New: which copy loads when two folders hold a skill of one name, `later-wins` or `all-listed`; absent when the documentation does not say.                                                                                                                                                                   |
| `skills.manualMarker` | An object in place of a string: the `file` in the skill folder, the path of keys in it (`key`) and the `value`.                                                                                                                                                                                              |
| `rules`               | Adds the file `extension`, `scopeValue` (a YAML `list` or one `comma-separated` string) and fixed `frontmatter` keys.                                                                                                                                                                                        |
| `mcp.key`             | A path of keys in place of one key.                                                                                                                                                                                                                                                                          |
| `mcp.entry`           | New: the shape of one entry: the `type` when one is written, the `command` with its arguments `separate` or as one `list`, and `env`: its key, and a `map` with a `reference` form or a list of `names`.                                                                                                     |
| `mcp.alsoReads`       | New: other agents' MCP files the agent also reads.                                                                                                                                                                                                                                                           |
| `mcp.alternative`     | New: another name the agent reads the same file under.                                                                                                                                                                                                                                                       |
| `hooks`               | Adds the layout (`config`: `matcher-groups`, `event-list`, `event-list-per-shell`, `plugin-module`); a path may be a glob or a folder of modules, and the format `module`. `reply` moves into each event, and an event may name the agent's `tools` in place of a `matcher`, or `patch` in place of `files`. |
| `toVerify`            | New: what the documentation did not settle, as a field and one sentence each. Such a field is left out of the row, or holds only what is settled.                                                                                                                                                            |

## Consequences

- keelson's docs, ADRs and done criteria keep one name for the agent its users
  know, and a reader following a row's sources lands on pages that say Grok
  Build; the note on the adapters page explains the difference.
- If the product's new name sticks, renaming the ids before the first publish is
  a change to the table, the fixtures and the docs, with no lockfile or keelson
  file in users' repositories to migrate.
- The row format holds what the five verified agents' documentation says,
  without code for any one agent beyond the two cases the generic writer names.
  Adding a row is data plus a fixture.
- What the documentation does not settle is visible per row. The duplicate-skill
  rule reads it: a row with `skills.reads` under `toVerify` is named as one that
  may load a skill twice.

## Alternatives considered

- **Rename the ids now, to `grok-build` and `grok-build-terminal-ui`.** Follows
  the documentation, but every ADR and the v1 done criteria name Cursor, and the
  rename can still be made before the first publish if the name stays.
- **Keep the first sketch of the row format and put the differences in code.**
  Each agent would need its own code for markers, rule files and MCP entries,
  which the generic writer exists to avoid
  ([ADR 0008](0008-own-adapter-layer.md)).

## Related

- [ADR 0008](0008-own-adapter-layer.md),
  [ADR 0012](0012-no-skill-loaded-twice.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md)
- [Adapters](../spec/adapters.md#the-agent-table), [Roadmap](../roadmap.md)
