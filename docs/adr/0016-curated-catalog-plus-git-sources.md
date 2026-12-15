# ADR 0016: A curated official catalog plus user-added git sources

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson needs somewhere to get packs from. A public directory of published
skills (as skills.sh is for the skills CLI) offers breadth but no quality bar.
Teams also need their own packs, sometimes in private repositories. keelson
runs no server.

## Decision

- **Sources are git repositories.** A source is laid out with `packs/` and
  `bundles/` folders. A repository adds one by URL and gives it a short name,
  which becomes the namespace of its packs:
  `keelson source add myteam <url>`, then `keelson add myteam/release-notes`.
- **The default source is one curated official catalog,** held to a published
  quality bar that CI checks. The name `official` is reserved for it, and a
  source is official only when its normalised URL equals the catalog's
  ([ADR 0017](0017-executable-content-official-only.md)). A fork or mirror of
  the catalog is an ordinary source.
- **Any other git source can be added,** including private ones. keelson
  reaches a source through the user's own git, with whatever keys or credential
  helper it already has, and holds no tokens. Only the person who adds or
  updates needs access; teammates and CI get files through the consuming
  repository.
- Packs from non-official sources are validated when added and on each update.
  An error stops the install. Everything from a non-official source is labelled
  unverified wherever keelson lists it. The label states that nobody at the
  keelson project has reviewed it, not a judgment of quality.
- Official packs are validated by the catalog's CI before their tag exists. At
  install keelson checks format and hashes and runs the validator in
  report-only mode.
- A local folder can also act as a source, for maintainers trying an
  unreleased pack ([ADR 0025](0025-sending-improvements-upstream.md)).
- No server: nothing requires a service run by the keelson project.

## Consequences

- Teams can publish their own packs with the same tooling as the official
  catalog. keelson provides a `release` command for a source without CI.
- Private sources stay in v1 even though no current team uses one, so the done
  criteria include a test against a throwaway private repository.
- What non-official sources may carry is limited in v1
  ([ADR 0017](0017-executable-content-official-only.md)).

## Alternatives considered

- **An open public directory as the default source.** No quality bar.
- **A keelson-run registry server.** keelson runs no server; sources are git
  repositories, reached with the user's own git.

## Related

- [ADR 0015](0015-separate-cli-and-catalog-repos.md),
  [ADR 0017](0017-executable-content-official-only.md),
  [ADR 0018](0018-per-pack-semver-and-tags.md)
- [Sources and trust](../spec/sources-and-trust.md), [Catalog](../catalog.md)
