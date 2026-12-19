# ADR 0074: The catalog's CI runs the CLI from a pinned commit

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The catalog's CI runs two CLI versions: a pinned version, whose findings block a
merge, and the latest version, whose findings are for information
([validator](../spec/validator.md#rolling-out-new-rules),
[ADR 0015](0015-separate-cli-and-catalog-repos.md)). The CLI is not published to
npm before roadmap stage 9, and the package stays `"private": true` until then
([ADR 0032](0032-build-and-test-foundations.md),
[ADR 0081](0081-publishing-the-cli.md)). The CLI repository,
`keelson-sh/keelson`, is public.

## Decision

- **Pinned version.** The catalog records one commit of `keelson-sh/keelson` in
  a single file. CI checks the CLI out at that commit, runs `npm ci` and the
  build, and runs the built CLI. Its findings block the merge. Moving the pin is
  a change to that file, reviewed like any other.
- **Latest version.** A second job does the same at the head of the CLI
  repository's `master`. It is allowed to fail, and its findings are for
  information.
- When the CLI is published (stage 9), both jobs move to npm versions through a
  new ADR.

## Consequences

- The catalog's CI needs no npm release and no copy of the CLI in the catalog.
- Each CI run builds the CLI, which costs a minute or two.
- A change to the CLI that breaks the catalog shows first in the latest job,
  before the pin moves.

## Alternatives considered

- **A built copy of the CLI committed to the catalog,** updated by hand.
  Rejected: a generated file in the repository that is easy to let go stale, and
  its source commit is not recorded by git.
- **The pinned job only,** with no latest job until the CLI is on npm. Rejected:
  the latest job is what warns of drift between the CLI and the catalog, and it
  costs little.

## Related

- [ADR 0015](0015-separate-cli-and-catalog-repos.md)
- [ADR 0048](0048-release-from-a-source-repository.md)
- [Sources and trust](../spec/sources-and-trust.md#publishing-in-a-source)
