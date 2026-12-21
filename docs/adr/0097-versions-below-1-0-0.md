# ADR 0097: Versions below 1.0.0, and the catalog at 0.x

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

The official catalog's packs and bundles were tagged at 1.0.0 in stage 7, and
some have moved on to 1.0.x and 1.1.0: 38 tags. keelson itself is at 0.1.0 and
not yet published. The maintainer wants the catalog's versions to say what
keelson's say: not stable yet. Each pack and bundle starts again at 0.1.0 and
reaches 1.0.0 when keelson does.

keelson read a version's major as its first number
([ADR 0018](0018-per-pack-semver-and-tags.md)). Update applies a release of the
same major without asking, so below 1.0.0 every release, a removed skill or a
new hook included, would install with no question, and `release` would never ask
for a major bump.

## Decision

- **Release lines.** A version's release line is the numbers a breaking change
  raises: its major number, and while the major is 0, its major and minor
  numbers. `0.1.0` to `0.2.0` is a major version; `0.1.0` to `0.1.1` is not.
  npm's caret ranges and Cargo read versions below 1.0.0 the same way.
- **Update** offers a release of the same line without asking and asks before
  one of a later line, as it did for a higher first number.
- **Release** takes a raised line as the major bump the version rules ask for: a
  removed skill at `0.1.0` needs `0.2.0`, and fails `major-not-raised` at
  `0.1.1`.
- **The catalog renumbers.** The 1.x tags `keelson/<name>/v1.*` are deleted from
  the catalog repository, and every pack and bundle is released again at `0.1.0`
  from the default branch by the catalog's CI. Deleting the tags needs the
  "version tags" ruleset's deletion rule off for the moment it takes; it is
  turned on again right after. This is done before keelson 0.1.0 is published,
  while no repository but keelson's own tests and the maintainer's runs installs
  from the catalog.
- **1.0.0 later.** The packs and bundles move to 1.0.0 when keelson does, each
  with a release that raises its line.

## Consequences

- A project installed from the 1.x tags, such as the maintainer's earlier test
  folders, can no longer fetch its versions: `verify` still passes, but `update`
  and `repair` find no tag. Such a folder is set up again with `init`.
- The tags' immutability ([ADR 0018](0018-per-pack-semver-and-tags.md)) is
  broken once, before any user depends on it, and the ruleset that enforces it
  stays.
- The CLI's fixture copies and `docs/catalog.md` name the 0.1.0 releases, and
  the roadmap's stage 7 record says the packs were renumbered.

## Alternatives considered

- **Keep the 1.x versions.** Rejected by the maintainer: the catalog would claim
  a stability keelson does not.
- **Keep reading only the first number.** Rejected: every 0.x release would
  install without asking, breaking changes included, until 1.0.0.
- **Start the catalog at 0.x by new names or a new tag prefix.** Rejected: the
  names and the `keelson/` prefix are part of the format; renaming would leave
  two sets of tags for one pack.

## Related

- [ADR 0018](0018-per-pack-semver-and-tags.md)
- [ADR 0048](0048-release-from-a-source-repository.md)
- [Version numbers](../spec/pack-format.md#version-numbers)
- [Version selection](../spec/lockfile-and-updates.md#version-selection)
