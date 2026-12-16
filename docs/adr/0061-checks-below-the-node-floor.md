# ADR 0061: Checks below the Node floor

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The runner needs Node 22 or later ([ADR 0031](0031-node-version-policy.md)).
Below that floor, ADR 0031 has hooks and checks skip with a one-line notice and
block nothing. [ADR 0044](0044-verify-below-the-node-floor.md) made `verify` the
exception: it fails when the `CI` environment variable is set, so a CI image
that was not upgraded does not pass without checking a single hash. It kept
hooks and checks on ADR 0031's rule.

`checks` runs in the same two places as `verify`: in CI, as
`node .agents/keelson/runner.mjs checks`, and in an optional pre-commit hook, as
`node .agents/keelson/runner.mjs checks --staged`
([ADR 0060](0060-how-the-runner-runs-checks.md)). If it skipped and passed in CI
on an old Node, a CI image that was not upgraded would pass without running a
single check.

## Decision

This supersedes the sentence of ADR 0044 "Hooks and checks keep ADR 0031's
fail-open rule. This decision covers verify only." for checks. Hooks keep ADR
0031's fail-open rule, and the rest of ADR 0044 stands.

When the runner's `checks` runs on a Node older than 22, it behaves as `verify`
does:

- **It prints one line** saying it needs Node 22 or later, and runs no check.
- **If the `CI` environment variable is set**, with any value, it exits
  non-zero.
- **Elsewhere** it exits 0, so a pre-commit run never blocks a commit.

The floor check comes before any of its checks and its arguments, as for
`verify`. The floor itself still moves with ADR 0031.

## Consequences

- CI on an old Node fails visibly at the checks step as well as at verify, and
  the line says what to upgrade.
- A teammate on an old Node who uses the pre-commit line sees the notice and
  commits; CI still runs the checks on the commit.
- A CI system that does not set `CI` gets the local behaviour, as for `verify`
  ([ADR 0044](0044-verify-below-the-node-floor.md)).
- Hooks still allow below the floor, with one warning, wherever they run
  ([ADR 0031](0031-node-version-policy.md)).

## Alternatives considered

- **Fail open everywhere:** keep ADR 0044 as written: `checks` below the floor
  prints one line and exits 0, in CI too. A CI image that was not upgraded
  passes without running checks.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0031](0031-node-version-policy.md),
  [ADR 0044](0044-verify-below-the-node-floor.md),
  [ADR 0060](0060-how-the-runner-runs-checks.md)
- [CLI](../spec/cli.md#the-runner),
  [Lockfile and updates](../spec/lockfile-and-updates.md#who-needs-what)
