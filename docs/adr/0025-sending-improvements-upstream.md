# ADR 0025: Sending improvements back: fork, patch, release

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Improvements to a pack are usually found while working in a project. Read-only
packs ([ADR 0002](0002-read-only-packs-and-project-layer.md)) prevent editing in
place, so there must be a supported way to try a change in a real repository and
get it back into the pack's source. A contribution process for the catalog is
out of v1 scope ([ADR 0010](0010-v1-scope.md)).

## Decision

The path is documented and manual, with two helpers:

1. Fork the pack in the project
   ([ADR 0019](0019-fork-makes-a-pack-project-owned.md)).
2. Edit and try the change there.
3. Print the fork's changes as a patch against its base (helper 1).
4. Apply the patch in the source repository and release a new version.
5. Install the pack again in the project, which replaces the fork.

- **Helper 1: a patch command.** It runs the validator's generic-content checks
  on the patch itself and flags lines that look project-specific, so a project's
  facts are not carried into a shared source. Those belong in the project layer
  ([ADR 0009](0009-skills-read-facts-at-run-time.md)).
- **Helper 2: a local-folder source,** so a maintainer can try an unreleased
  pack in a real repository before tagging it. It is a development tool: its
  path exists on one machine, so a lockfile that points at a local folder never
  passes `verify` in CI or on a teammate's machine, and fails with a message to
  install again from a released source. Install warns that the result should not
  be committed.
- A contributor who does not maintain the catalog hands the printed patch to the
  catalog maintainers through a GitHub issue on `keelson-sh/keelson-catalog`.
  There is no command for this.
- Promoting a project-owned skill to a new pack stays manual in v1.

## Consequences

- Changes can be tried in a real repository before release.
- No git host API integration is needed.
- Sending a change upstream takes several manual steps.

## Alternatives considered

- **A contribute command that opens a pull or merge request.** It needs each git
  host's API, and a contribution process is outside v1.
- **No send-back journey.** No supported way to try a change in a real
  repository before releasing it.

## Related

- [ADR 0019](0019-fork-makes-a-pack-project-owned.md),
  [ADR 0016](0016-curated-catalog-plus-git-sources.md)
- [User journeys](../product/user-journeys.md), [CLI](../spec/cli.md)
