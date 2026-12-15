# ADR 0013: Support all known agents, in verified and documented tiers

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson's users work with several agents daily, and other users will bring
others. Public agent lists are long: 72 agents in the skills CLI, 84 targets in
rulesync and 32 in Ruler as of 2026-12-15. Nobody can run every agent in a
real session, but supporting only a handful would exclude many users.

## Decision

All known agents are supported from v1, in two tiers.

- **Verified tier:** Claude Code, Codex CLI, Cursor, GitHub Copilot and
  OpenCode. These are in daily use on the maintainers' teams, and their
  adapters are run in real sessions before v1 is done, against a fixed
  checklist.
- **Documented tier:** every other known agent. Adapters are written from
  documentation and fixture-tested, and not run.

Each row in the agent table carries one of three states:

| State    | Meaning                                                               | What keelson installs for it           |
| -------- | --------------------------------------------------------------------- | -------------------------------------- |
| verified | Run in a real session                                                 | Everything the row maps                |
| checked  | Read from the agent's own documentation, with date and URL in the row | Everything the row maps                |
| seeded   | Copied from another tool's table and not yet checked                  | Skills and the entry-file pointer only |

- MCP config, hook config and native rule copies touch an agent's own settings,
  so they are written only for checked or verified rows.
- "All known agents" means, on a stated date, every agent listed by the skills
  CLI, rulesync or Ruler, less the ones those projects record as ended. Each
  seeded row records its source list and date.
- keelson never skips a part silently. After add, update and sync it prints a
  table of what each of the project's agents can use (skills, rules, MCP,
  hooks), and states in words when an agent's users are not protected by a
  pack, such as a guard hook. The same information is stored in the lockfile.

## Consequences

- Users of any known agent get at least skills and the entry-file pointer.
- keelson says which agents are run and which are written from documentation.
- The guarantee in [ADR 0012](0012-no-skill-loaded-twice.md) applies only to
  rows whose full list of skill folders is known.
- The agent list must be maintained by a routine
  ([ADR 0008](0008-own-adapter-layer.md)).

## Alternatives considered

- **Supporting only the agents the maintainers run.** Excludes users of every
  other agent.
- **Treating documented and seeded rows like verified ones.** Writing MCP and
  hook config into an agent's settings from an unchecked table row risks
  broken config.

## Related

- [ADR 0008](0008-own-adapter-layer.md),
  [ADR 0010](0010-v1-scope.md),
  [ADR 0012](0012-no-skill-loaded-twice.md)
- [Adapters](../spec/adapters.md)
