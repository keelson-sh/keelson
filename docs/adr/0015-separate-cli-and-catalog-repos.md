# ADR 0015: Separate repositories for the CLI and the official catalog

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

The CLI and the official packs could live in one repository or two. The official
source's URL is built into the CLI, so its location has to be final before the
first release. A skill fix should not force a CLI release, and the multi-source
path should be exercised by everyday use, not only by tests.

## Decision

- Two public, MIT-licensed repositories on GitHub, under the `keelson-sh`
  organization:
  - CLI: `github.com/keelson-sh/keelson`
  - Official catalog: `github.com/keelson-sh/keelson-catalog`
- The npm package name is `keelson`. The name and an npm organization scope are
  reserved before the first publish.
- The official catalog is one more git source to the CLI. The CLI ships its URL
  as a built-in default and writes it into the repository's keelson file at
  `init`, so each repository records where its packs came from. Official trust
  attaches to that exact URL
  ([ADR 0017](0017-executable-content-official-only.md)).
- Every pack manifest carries a format number. The CLI refuses a format it does
  not know and says to upgrade. The lockfile records which CLI version wrote it.
  `verify` only compares hashes, so teammates on different CLI versions cannot
  disagree about a clean repository.
- The validator lives in the CLI. The catalog's CI runs a pinned CLI version as
  the blocking check and the latest version as information only. A new validator
  rule is a warning for one release before it becomes an error.
- The agent table stays in the CLI repository in v1.
- The CLI repository keeps a small fixture source for its own tests, so they do
  not depend on the catalog.

## Consequences

- The multi-source code path is used every day.
- Catalog and CLI versions are independent.
- A CLI release cannot make an installed source invalid overnight.
- Two repositories to release and keep compatible, with the format number and
  `minKeelson` as the contract between them.

## Alternatives considered

- **One repository holding both CLI and catalog.** A skill fix would force a CLI
  release, and the official catalog would be a special case instead of an
  ordinary source.
- **Hosting under a personal account.** The official URL is built into the CLI
  and must not move, so it belongs to an organization.

## Related

- [ADR 0016](0016-curated-catalog-plus-git-sources.md),
  [ADR 0017](0017-executable-content-official-only.md)
- [Sources and trust](../spec/sources-and-trust.md),
  [Validator](../spec/validator.md)
