# ADR 0044: Verify below the Node floor

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

The runner needs Node 22 or later ([ADR 0031](0031-node-version-policy.md)).
Below that floor, ADR 0031 has the runner skip with a one-line notice and block
nothing, so a teammate on an old Node is never stopped by a hook or a check.

`verify` is different. CI runs `node .agents/keelson/runner.mjs verify` as the
enforcement point of read-only pack files
([Lockfile and updates](../spec/lockfile-and-updates.md#where-verify-runs)). If
it skipped and passed on an old Node, a CI image that was not upgraded would
pass verify without checking a single hash. The same line may also run in an
optional pre-commit hook on a teammate's machine, where keelson promises never
to block a commit.

## Decision

When the runner's `verify` runs on a Node older than 22:

- **If the `CI` environment variable is set**, with any value, it prints one
  line saying verify needs Node 22 or later and exits non-zero.
- **Elsewhere** it prints the same line and exits 0, so a commit is never
  blocked.

The floor check is the first thing `verify` does, before any of its checks, and
it uses only syntax and APIs that older Node lines have. The floor itself still
moves with ADR 0031.

## Consequences

- CI on an old Node fails visibly instead of passing without checking, and the
  line says what to upgrade.
- A teammate on an old Node who uses the pre-commit line sees the notice and
  commits; CI still verifies the commit.
- `CI` is the same signal keelson already uses for non-interactive runs
  ([ADR 0037](0037-no-terminal-runs-and-command-rule.md)). A CI system that does
  not set it gets the local behaviour, as for every other command.
- Hooks and checks keep ADR 0031's fail-open rule. This decision covers verify
  only.

## Alternatives considered

- **Always skip (exit 0):** fail open everywhere, as for hooks. Never blocks
  anything, but a CI image on an old Node passes verify without checking a
  single hash.
- **Always fail:** exit non-zero on an old Node everywhere. CI is safe, but a
  teammate on an old Node who uses the optional pre-commit line cannot commit,
  which contradicts "never blocks a commit".

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0031](0031-node-version-policy.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md)
- [CLI](../spec/cli.md#the-runner),
  [Lockfile and updates](../spec/lockfile-and-updates.md#where-verify-runs)
