# ADR 0028: keelson's own rules and skills are written fresh

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

The catalog needs rules and skills on common topics: engineering quality,
error reporting, bug fixing, feature work and so on. Rules and skills written
for a specific product mix general judgment with that product's architecture,
so they cannot be published as generic content. They are useful only to show
which topics matter.

## Decision

- keelson's catalog publishes no skills or rule text taken from private or
  product-specific codebases.
- A pack on such a topic is written fresh, or adapted from a third-party source
  whose license allows it ([ADR 0027](0027-adapt-third-party-skills.md)). For
  example, `fix-bug` adapts Superpowers' systematic-debugging or
  mattpocock/skills' diagnosing-bugs. Skills from anthropics/skills, such as
  `frontend-design` and `webapp-testing`, are adapted only after each skill's
  own license is confirmed.
- For each rule topic, the best community rule sets are compared first and
  adapted where one is better and its license allows. Otherwise the rule is
  written new and generic.

## Consequences

- Catalog content is generic and its provenance is clear.
- Writing fresh costs more than copying.
- License confirmation is a gating step for some candidate packs.

## Alternatives considered

- **Publishing existing product-specific rules and skills.** They mix general
  judgment with one product's architecture and would fail the generic-content
  bar. Considered acceptable only if no better option existed.

## Related

- [ADR 0027](0027-adapt-third-party-skills.md)
- [Catalog](../catalog.md)
