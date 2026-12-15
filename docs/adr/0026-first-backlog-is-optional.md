# ADR 0026: The first backlog is a separate, optional pack

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Agents' plan modes increasingly cover planning and task breakdown. At least one
standards tool removed its spec writing, task breakdown and orchestration for
that reason. Kickoff's interview is still needed by a user who cannot yet say
what they want, but its planning output overlaps most with plan modes.

## Decision

- The interview ends when the project brief, decisions and glossary are
  confirmed and the project is scaffolded.
- Kickoff then offers one more, optional step: a short ordered list of small
  tasks, each sized for one session, covering the first milestone only,
  written to a plain Markdown file (`docs/backlog.md`).
- No task tracking, no phases and no orchestration.
- The backlog skill is its own pack (`first-backlog`), suggested by `kickoff`,
  so it can be cut later on eval evidence without touching the interview.

## Consequences

- A user who needed the interview leaves with a next step.
- After kickoff, the agent's own plan mode and the team's habits take over.
- The backlog pack is the first candidate for a behaviour eval: the backlog
  skill against a plain "plan the first steps from this brief" prompt, on the
  same briefs ([ADR 0030](0030-static-checks-now-evals-later.md)).

## Alternatives considered

- **Dropping the backlog.** The user who needed the interview is left without a
  next step.
- **Keeping the backlog inside the interview skill.** The part most exposed to
  the plan-mode overlap could not be measured or removed on its own.

## Related

- [ADR 0003](0003-kickoff-runs-in-the-users-agent.md),
  [ADR 0030](0030-static-checks-now-evals-later.md)
- [Kickoff](../product/kickoff.md), [Catalog](../catalog.md)
