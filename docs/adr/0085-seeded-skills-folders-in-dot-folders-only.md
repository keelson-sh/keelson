# ADR 0085: Seeded skills folders in dot folders only

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The skills CLI's list, one of the three lists the seeded rows come from
([ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)), gives AstrBot the
project skills folder `data/skills/` and Eve `agent/skills/`. Every other skills
folder in the table is `.agents/skills/` or has the form `.<folder>/skills`, a
second skills folder that keelson writes copies to and that verify finds them in
([Adapters](../spec/adapters.md#skills-folders)). `data/` and `agent/` are
folders a project can use for its own files, so keelson writing and checking
copies there could touch what is not its own. Stage 9 gave the two agents no row
and left the question open.

## Decision

- Seeded rows use only skills folders of the form `.agents/skills` or
  `.<folder>/skills`. AstrBot and Eve get no row in v1.
- Both stay named in [Adapters](../spec/adapters.md#which-agents-are-listed)
  among the agents that have no row, with the folder each list gives.
- Other skills folder forms are reopened only when someone asks for one of these
  agents.

## Consequences

- keelson writes and verifies skill copies only in dot folders, which a project
  rarely uses for its own files.
- A person using AstrBot or Eve gets no adapter files for it, and
  `keelson agents known` does not list it.
- The table keeps 89 rows.

## Alternatives considered

- **Rows with the folders as the list gives them.** Rejected for v1: keelson
  would write and verify copies in `data/skills/` and `agent/skills/`, folders a
  project may already use, and verify's way of finding second skills folders
  would need a second form for two agents no one has asked for.
- **Rows with skills in `.agents/skills/` only.** Rejected: that is not where
  the lists say these agents read skills, so it is a guess.

## Related

- [ADR 0012](0012-no-skill-loaded-twice.md)
- [ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)
- [Adapters](../spec/adapters.md#which-agents-are-listed)
