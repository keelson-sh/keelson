# ADR 0027: Third-party skills are adapted to the bar, never mirrored

- **Status:** Superseded in part by
  [ADR 0076](0076-notice-file-optional-for-apache-origins.md): the upstream
  NOTICE file is carried only when the upstream has one
- **Date:** 2026-12-15

## Context

Good third-party skills exist in public collections. The official catalog
promises a quality bar that CI checks. Mirroring whole collections would mean
redistributing and maintaining many skills keelson did not write, and exempting
most of the catalog from its own bar. Using only original content would throw
good material away.

## Decision

- The official catalog holds original content plus good third-party skills,
  chosen selectively and rewritten to pass the validator. Nothing is mirrored
  unchanged.
- Credits and licenses are kept. Each adapted pack records its origin
  (repository, path, commit) in the manifest's `origin` field and ships the
  upstream license text. For an Apache 2.0 source it also carries the upstream
  NOTICE file and a prominent statement that the files were modified. For MIT,
  the copyright and license notice are kept. The validator fails an adapted pack
  that declares an origin but lacks its license file.
- Scripts inside an adapted skill folder may keep their original language, named
  in the skill's `compatibility` field, with a validator warning.
- Unchanged upstream collections stay with the skills CLI. keelson treats skills
  it did not install as content it does not own: it leaves them alone and still
  copies them to the second skills folder during `sync`. A repository that
  already has a `skills-lock.json` is handled the same way: keelson does not
  take those skills over.

## Consequences

- The whole catalog meets one quality bar.
- Each adapted skill is real rewriting work.
- Repositories that use unchanged upstream collections keep two tools for a
  while.

## Alternatives considered

- **Mirroring whole collections as packs.** keelson would redistribute and
  maintain dozens of skills it did not write, and the quality bar would have to
  exempt most of the catalog.
- **Original content only.** Good material thrown away, and a much smaller first
  catalog.

## Related

- [ADR 0028](0028-write-rules-and-skills-fresh.md),
  [ADR 0016](0016-curated-catalog-plus-git-sources.md)
- [Catalog](../catalog.md), [Pack format](../spec/pack-format.md),
  [Validator](../spec/validator.md)
