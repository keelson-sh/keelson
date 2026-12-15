# ADR 0010: v1 scope and done criteria, including a watched non-technical kickoff

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson is public and MIT-licensed from its first commit. It could be shaped
from the start as a product for strangers, or first for the teams that
maintain it, who have real repositories to test every feature against.
Kickoff's target user, someone who cannot yet say what they want and is often
not an engineer, cannot be represented by engineers testing it on themselves.

## Decision

- v1 is built for its maintainers' own teams first. It is public and MIT from
  the first commit.
- What only outside users need is a stated non-goal for v1: a contribution
  process for the catalog, verification on agents nobody on those teams uses,
  and polished onboarding documentation.
- **Windows works in v1.** It is a requirement, not a non-goal.
- **v1 is not done without a watched kickoff test with a real non-technical
  person.** A maintainer's own run and a test project are not enough. This is
  part of the done criteria.

## Consequences

- Every feature has a real repository to be tested against.
- Windows support shapes other decisions: no symlinks
  ([ADR 0011](0011-generated-copies-not-symlinks.md)), Node-only scripts
  ([ADR 0023](0023-checks-are-node-scripts.md)), and a line-ending-independent
  content hash.
- Outside users can use keelson from day one, but v1 is not shaped around them.
- The kickoff test needs one non-technical person, chosen by the maintainers,
  and records the agent and model used.

## Alternatives considered

- **A public product from v1.** Designing for imagined users before the tool
  is proven on real repositories.
- **Kickoff built for the public while packs are built for the teams.** Splits
  the audience of one release.

## Related

- [ADR 0005](0005-pack-distribution-first.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md)
- [PRD](../product/prd.md), [Roadmap](../roadmap.md)
