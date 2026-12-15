# ADR 0005: Pack distribution is the core; kickoff is built on top

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson does two jobs: pack distribution (adopt, update, lockfile, adapters)
and kickoff (an interview before a new project's first code). Where the two
pull in different directions, one has to win. They also differ in how they can
be tested: distribution can be checked against repositories that already
exist, while kickoff needs a new project and a real user.

## Decision

- Pack distribution is the core of v1.
- Kickoff ships as a skill in the core pack, installed and updated by the
  same machinery as any other pack.
- When the two jobs conflict, pack distribution wins.
- The build plan proves the distribution machinery on existing repositories
  before kickoff's first real test on a new project.

## Consequences

- Kickoff cannot be installed without the pack machinery, so building the
  machinery first is also the dependency order.
- The daily problem, keeping shared agent content current across many
  repositories, is solved first.
- Kickoff's design is constrained to what a skill can do inside the user's
  agent ([ADR 0003](0003-kickoff-runs-in-the-users-agent.md)).

## Alternatives considered

- **Kickoff first, or both as equal priorities.** Kickoff depends on the pack
  machinery, the many-repository maintenance problem is the more frequent one,
  and only the machinery can be verified against repositories that already
  exist.

## Related

- [ADR 0010](0010-v1-scope.md)
- [Roadmap](../roadmap.md), [PRD](../product/prd.md)
