# ADR 0022: Pack dependencies by name: requires and suggests

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Small packs ([ADR 0006](0006-small-packs-and-bundles.md)) sometimes build on
each other: kickoff needs the grilling technique, and many skills say "use the
grilling skill first". Without dependencies, shared material gets copied into
several packs and cross-pack links cannot be checked. Full version-range
dependencies need a resolver, and the flat layout holds one copy of each pack
([ADR 0007](0007-flat-native-layout.md)).

## Decision

- A manifest may name other packs, without version ranges. There is no
  resolver: the requirement is that the other pack is present.
- Two strengths:
  - **`requires`**: the pack does not work without the other. `add` installs it
    too, and `remove` refuses while a dependant is installed.
  - **`suggests`**: the other pack is offered, not forced. The validator accepts
    a link to a suggested pack only in conditional text ("if the grilling skill
    is installed"), so the link never dangles.
- A pack that needs a breaking change in something it depends on releases its
  own major version.
- Direction across sources: a non-official pack may require an official pack,
  never the reverse. An official pack may not require anything outside the
  official catalog.
- A fork of pack X still satisfies "requires X". The fork's recorded origin
  makes that checkable, and keelson notes that the dependant was written
  against upstream X ([ADR 0019](0019-fork-makes-a-pack-project-owned.md)).
- The catalog's CI validates every dependant against a new major of a shared
  pack before that major is tagged, so official packs never ship a break of
  each other. This covers the official catalog only.

## Consequences

- Shared material lives in one pack, and cross-pack links are checkable.
- No dependency conflicts to resolve.
- Compatibility across majors is enforced by catalog CI, not by the CLI.

## Alternatives considered

- **Full dependencies with semver ranges.** Needs a resolver, and conflicts
  arise when two packs want different majors of a third in a layout that holds
  one copy.
- **No dependencies at all.** Shared reference material copied into several
  packs, and cross-pack links the validator cannot check.

## Related

- [ADR 0006](0006-small-packs-and-bundles.md),
  [ADR 0019](0019-fork-makes-a-pack-project-owned.md)
- [Pack format](../spec/pack-format.md), [Validator](../spec/validator.md)
