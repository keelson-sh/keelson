# ADR 0031: Node version floors follow Node's support schedule

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson runs on Node in two places: the CLI, which the person managing packs
runs, and the runner with every pack script (hooks and checks), which every
teammate and every CI job runs ([ADR 0023](0023-checks-are-node-scripts.md)).
The design first set Node 22 for the CLI and Node 20 for the runner, to reach
older CI images and older installs.

Node 20 reached end-of-life in April 2026. A floor on a Node line that no longer
receives security fixes asks teams to keep running it, and it makes keelson test
against a runtime nobody should use.

## Decision

- **The CLI needs Node 24 or later.**
- **The runner and every pack script need Node 22 or later,** the oldest Node
  LTS line that still receives security fixes.
- **Each floor moves up when its Node line reaches end-of-life.** Node 22 ends
  in April 2027; from then the runner's floor is Node 24. A floor change is made
  in a CLI release and stated in its release notes.
- **Fail open below the floor.** If Node is missing, or older than the runner's
  minimum, the runner skips with a one-line notice and never blocks the agent or
  a commit, as it already does when Node is missing.
- The runner is built from the CLI's TypeScript source into one dependency-free
  `runner.mjs` that targets the runner's floor. Code shared between the CLI and
  the runner, such as the content hash, uses only APIs available on that floor.
  A test runs the built runner under a real Node of the floor version.

## Consequences

- keelson never asks a team to keep an end-of-life Node.
- A CI image or a teammate on a Node older than the floor gets hooks and checks
  skipped, not failures. `verify` in CI needs a supported Node.
- Floors change on a known schedule, so the change is never a surprise, but each
  change is a CLI release that must update the runner's build target and its
  test.

## Alternatives considered

- **Keep Node 20 for the runner.** Reaches more old installs, but asks teams to
  keep a runtime without security fixes, and pins keelson's tests to it.
- **One floor for the CLI and the runner.** Simpler, but the runner runs on
  every teammate's machine and in CI, where Node is upgraded later than on the
  machine of the person managing packs.
- **A fixed floor, changed only when needed.** Floors would drift onto
  end-of-life lines again, as Node 20 did.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md)
- [CLI](../spec/cli.md#requirements), [Roadmap](../roadmap.md)
