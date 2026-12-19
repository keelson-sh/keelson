# ADR 0078: `backlog` is a shared document name

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Kickoff registers every document it writes in the facts file's `docs` map,
`docs/backlog.md` included, so that skills find them later
([kickoff](../product/kickoff.md#output-documents)). The `first-backlog` pack
writes that file ([ADR 0026](0026-first-backlog-is-optional.md)). The names in
`docs` are free, but the names official packs agree on are listed in the
[project layer](../spec/project-layer.md#long-facts), and that list had no name
for the backlog.

## Decision

- `backlog` joins the shared names. It holds the first milestone's task list.
- `first-backlog` writes `docs/backlog.md` and registers it as `docs.backlog`.
  It lists `backlog` in its manifest's `facts.reads`, because it checks for an
  existing backlog before writing one.

## Consequences

- Kickoff and any later pack use the same name for the backlog.
- Installing `first-backlog` in a repository without a backlog notes that
  `docs.backlog` has no entry, as installing other packs notes a missing brief
  or decision log. The note is informational; the skill creates the file.

## Alternatives considered

- **Use the name in the catalog only, without listing it.** Rejected: packs
  could drift apart on the name, which is what the shared list prevents.
- **Write `docs/backlog.md` without registering it.** Rejected: it contradicts
  kickoff, which registers every document it writes.

## Related

- [ADR 0026](0026-first-backlog-is-optional.md)
- [Project layer](../spec/project-layer.md)
