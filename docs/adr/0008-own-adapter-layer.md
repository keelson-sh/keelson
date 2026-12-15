# ADR 0008: Own adapter layer, seeded from community agent tables

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson writes adapter files so each agent can use a pack: a second skills
folder, entry-file pointers, native rule copies, MCP config and hook config.
Existing projects already keep many agents in step from one source: rulesync
(84 targets), Ruler (32 agents) and the skills CLI (72 agents). keelson could
depend on one of them or keep its own layer.

Forces:

- No agent may load a skill twice
  ([ADR 0012](0012-no-skill-loaded-twice.md)). That needs exact control over
  which skill folders exist. rulesync and Ruler write each agent's own folder,
  so with five agents every skill would exist in about five folders, several of
  which some agents read at once.
- The entry file is project-owned
  ([ADR 0009](0009-skills-read-facts-at-run-time.md)). rulesync and Ruler
  generate rules files themselves.
- rulesync reached major version 49 in 18 months. Depending on it would tie
  keelson's releases to its breaking changes.
- The public tables are long and churn: several agents ended or were renamed
  during 2026. They are enough to seed skills folders and entry files, but not
  MCP and hooks across all agents, and they give the one folder each tool
  writes to, not every folder an agent reads.

## Decision

- keelson keeps its own adapter layer and depends on no other tool's code.
- It depends on those projects' data: its agent table is seeded from their
  tables (MIT-licensed, with attribution in the CLI repository) and compared
  against them periodically.
- Each agent is a declarative row: paths, formats, supported content types,
  entry file and hook mapping. One generic writer turns a row into files.
  Adding an agent is a data row plus fixture tests.
- Keeping current is a routine, not a tool. With each CLI minor release the
  three lists are compared by hand; verified agents' documentation is re-read
  and their fixtures refreshed. Per-agent fixtures make a format change show up
  as a failing test.

## Consequences

- keelson controls exactly which folders and config entries exist.
- The adapter layer is thin, because agents read the canonical folders where
  they can ([ADR 0007](0007-flat-native-layout.md)).
- keelson carries the cost of tracking many agents itself. For MCP and hooks,
  and for the full set of folders each agent reads, only the agent's own
  documentation is good enough, so those rows need individual checking
  ([ADR 0013](0013-all-agents-in-two-tiers.md)).

## Alternatives considered

- **Depending on rulesync or Ruler for adapters.** They write a folder per
  agent, which defeats the no-double-load guarantee, they generate the entry
  file keelson leaves to the project, and rulesync's rate of breaking changes
  would set keelson's release pace. An earlier reason, that keelson targeted
  fewer agents and wrote no generated copies, no longer applies; the
  decision stands on the remaining reasons.

## Related

- [ADR 0007](0007-flat-native-layout.md),
  [ADR 0012](0012-no-skill-loaded-twice.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md)
- [Adapters](../spec/adapters.md)
