# ADR 0081: Publishing the CLI

- **Status:** Superseded in part by [ADR 0087](0087-the-scoped-package-name.md):
  the CLI is published as `@keelson-sh/keelson`, with public access set in
  `publishConfig`
- **Date:** 2026-12-19

## Context

Roadmap stage 9 ends with the first publish of the CLI to npm, and its done
criterion is `npx keelson` from the registry working on a clean Linux machine
and a clean Windows machine ([roadmap](../roadmap.md#build-stages)). Until now
the package has been `"private": true`, so it cannot be published by mistake
([ADR 0032](0032-build-and-test-foundations.md)). The docs did not say who
publishes, from where, with which version, or when `private` goes.

On 2026-12-19 the registry showed no package named `keelson`: another account
published one pre-release, `0.3.0-pre.5`, on 2024-04-02 and unpublished it the
same hour. The scope `@keelson-sh` did not exist.

The package held the build's source maps, which point into `src/`, a folder the
package does not hold.

## Decision

- **Who and how.** The package `keelson` is published by a maintainer from a
  tagged commit on master, by hand, with `npm publish` from a clean checkout
  after `npm ci` and `npm run check`; no CI job publishes in v1.
- **Provenance.** 0.1.0 is published by hand without `--provenance`, because npm
  generates provenance only inside a supported CI provider. Trusted publishing
  with provenance is set up after the package exists, through a new ADR after
  v1.
- **The release tag.** The commit a version is published from is tagged
  `v<version>`; the first is `v0.1.0`.
- **The first version.** The first published version is 0.1.0: v1.0.0 waits for
  every v1 done criterion ([roadmap](../roadmap.md#v1-done-criteria)).
- **When `private` goes.** `"private": true` is removed in the same change that
  sets the version to 0.1.0, made by the maintainer at publish time, not before;
  until then the package stays private so nothing can be published by accident.
- **The name and the scope.** The organization scope is reserved by the
  maintainer at the same time, for later packages; the CLI keeps the unscoped
  name.
- **What the package holds.** The built CLI in `dist/`, with the runner bundle
  and the agent table, the JSON Schemas in `schemas/`, `NOTICE`, `LICENSE`,
  `README.md` and `package.json`. Source maps are left out, and nothing from
  `src/`, `test/`, `docs/`, `scripts/` or `.agents/` ships. A test reads
  `npm pack --dry-run` and checks both.

## Consequences

- Nothing can reach the registry until the maintainer's own publish change, and
  that change is reviewed as a pull request like any other.
- Publishing needs no npm token in CI. Each release is a maintainer's manual
  step from the tagged commit. 0.1.0 carries no provenance statement, so nothing
  but the tag ties the tarball to its commit until trusted publishing is set up.
- Versions 0.x can change commands and formats before 1.0.0; 1.0.0 states that
  every v1 done criterion is met.
- The clean-machine runs of the stage 9 done criterion happen after the first
  publish, on 0.1.0.
- The catalog's CI still runs the CLI from a pinned commit; moving it to npm
  versions is a later ADR
  ([ADR 0074](0074-catalog-ci-runs-the-cli-from-a-pinned-commit.md)).

## Alternatives considered

- **Removing `private` now.** An accidental publish becomes possible before the
  maintainer's checks.
- **Publishing from CI on a tag.** Needs an npm token in CI; deferred until
  after v1.
- **A GitHub Actions job started by hand for the first publish.** Goes against
  no CI publish in v1, and still needs a token.
- **Never using provenance.** It is worth having once trusted publishing is
  possible.
- **Starting at 1.0.0.** The v1 done criteria are not all met.
- **A scoped name for the CLI, such as `@keelson-sh/keelson`.** `npx keelson` is
  the command every doc uses; the scope is kept for later packages.

## Related

- [ADR 0032](0032-build-and-test-foundations.md),
  [ADR 0074](0074-catalog-ci-runs-the-cli-from-a-pinned-commit.md)
- [Roadmap](../roadmap.md), [Risks](../risks.md)
