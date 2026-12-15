# ADR 0006: Small packs, grouped into bundles

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson needs a unit of installation and versioning. Every installed skill has
a context cost in the agent's sessions, and repositories need different
subsets of the catalog. A version number must also say something useful: a
major version on a unit with fifteen skills says little about which skill
broke.

## Decision

- A **pack** is the unit of install and of versioning. It is small and
  all-or-nothing: one skill, or a tight group that only works together, with
  its own rules, hooks and checks. `official/grilling` is a pack.
- A **bundle** is a named list of packs with no content of its own.
  "software engineering" is a bundle.
- Adding a bundle installs its packs. Any one of them can be removed
  afterwards.
- The lockfile pins each pack individually.
- A bundle lists packs from its own source only and does not contain other
  bundles, so what a bundle installs is answerable from one file.

## Consequences

- Each repository chooses what it carries, so context cost is a per-repository
  choice.
- A major version bump concerns one skill, not fifteen.
- What happens when a bundle later gains or drops a pack is settled in
  [ADR 0021](0021-bundles-are-subscriptions.md).
- Packs that share material need a way to refer to each other, settled in
  [ADR 0022](0022-dependencies-by-name.md).

## Alternatives considered

- **Big packs with excludes.** A breaking change in an excluded skill still
  forces a major bump, and the lockfile must track exclusions.
- **Big all-or-nothing packs.** Every repository pays the context cost of
  skills it does not use.

## Related

- [ADR 0018](0018-per-pack-semver-and-tags.md),
  [ADR 0021](0021-bundles-are-subscriptions.md),
  [ADR 0022](0022-dependencies-by-name.md)
- [Pack format](../spec/pack-format.md), [Concepts](../spec/concepts.md)
