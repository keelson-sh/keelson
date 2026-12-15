# ADR 0004: Scaffold with each stack's official generator

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Kickoff ends with a scaffolded project. Scaffolders such as create-t3-app and
Yeoman generate projects from templates they ship. Templates must be
maintained against every stack's changes. Kickoff also produces throwaway
mocks, which could be tempting to grow into the codebase.

## Decision

- keelson ships no starter templates.
- Scaffolding runs the chosen stack's official generator, then adds the
  bundles that fit and has the agent apply their conventions.
- Kickoff's scaffold phase is done only when the project's dev command runs and
  the agent ran it and saw it work, not when the agent reports success.
- Mocks from the interview are written to an ignored scratch folder and
  deleted when kickoff ends. A mock never becomes the codebase. The chosen
  variant is described in the project brief.
- Kickoff writes no product code. The scaffold is the generator's output plus
  conventions.

## Consequences

- keelson does not compete with scaffolders and does not maintain templates
  per stack.
- The scaffold is only as current as each stack's generator, which its
  maintainers keep current.
- Conventions such as lint presets and formatter config are applied by the
  agent following a skill, and the files they touch are project-owned
  ([ADR 0023](0023-checks-are-node-scripts.md)).

## Alternatives considered

- **Shipping starter templates.** keelson would maintain templates for every
  stack and become one more scaffolder.
- **Growing the chosen mock into the project.** A mock is built to get a
  reaction, not to be built on, and a user who has a prototype starts
  defending it.

## Related

- [ADR 0003](0003-kickoff-runs-in-the-users-agent.md)
- [Kickoff](../product/kickoff.md), [Positioning](../product/positioning.md)
