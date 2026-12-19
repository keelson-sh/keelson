# ADR 0075: The catalog's install test runs in two steps

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Roadmap stage 7 is done when every launch pack installs into a fixture
repository and the context cost of each bundle is printed
([roadmap](../roadmap.md#build-stages)). A run in CI or with `--yes` never gives
consent ([CLI](../spec/cli.md#common-behavior)). Packs with hooks, checks or MCP
entries installed from a local folder need a yes at a prompt, and a non-official
git source cannot carry them at all
([ADR 0017](0017-executable-content-official-only.md),
[sources and trust](../spec/sources-and-trust.md#local-folder-sources)). Only
the official catalog's URL installs them without a prompt, and that URL has a
pack's version only after its tag exists.

## Decision

The catalog's CI tests installs in two steps:

- **On every pull request.** For each bundle, CI makes a fresh fixture
  repository, adds the pull request's checkout as a local-folder source, and
  runs `keelson add <bundle> --yes`. A pack with executable parts is reported as
  needing consent, not as a failure; every other pack must install. CI then
  prints the bundle's passive context cost from `keelson list`.
- **On the main branch, after the release job has tagged.** CI makes a fresh
  fixture repository, installs every bundle from the official catalog's URL at
  the new tags, executable packs included, and runs `keelson verify`.

## Consequences

- A pull request shows each bundle's context cost before it merges.
- Packs with executable parts are proven to install only after they are tagged.
  A failure there means a fix and a new version, not a moved tag.
- The CLI keeps its rule that non-interactive runs never give consent, and the
  catalog uses only the CLI's commands, not its internals.

## Alternatives considered

- **A test in the CLI repository** that checks out the catalog at a pinned
  commit and installs each bundle through the CLI's internal functions, which
  can answer the consent prompt. Rejected: it ties the CLI's CI to the catalog,
  the other way round from [ADR 0015](0015-separate-cli-and-catalog-repos.md).
- **A catalog CI script that imports the built CLI's install functions** and
  answers consent in code, so every pack installs on every pull request.
  Rejected: the catalog would depend on CLI internals that are not a public
  interface.

## Related

- [ADR 0017](0017-executable-content-official-only.md)
- [ADR 0074](0074-catalog-ci-runs-the-cli-from-a-pinned-commit.md)
- [Sources and trust](../spec/sources-and-trust.md#publishing-in-a-source)
