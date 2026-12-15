---
description:
  How to add or change a validator rule. Read before touching the validator or
  its fixtures.
applies-to: ["src/validator/**", "test/fixtures/**", "docs/spec/validator.md"]
---

# Validator rules

- Every rule has a stable kebab-case id in `src/validator/rules.ts`. Never
  rename or reuse an id.
- Every rule has a failing fixture, `test/fixtures/invalid/<rule-id>/`, that
  fails that rule and nothing else. The fixture source in
  `test/fixtures/source/` must stay clean.
- Every rule has a row in the matching table of `docs/spec/validator.md`. A test
  fails when one is missing.
- Thresholds and word lists live in `src/validator/heuristics.ts`, nowhere else.
- A new rule ships as a warning for one CLI release before it becomes an error
  (`docs/spec/validator.md`, "Rolling out new rules").
- Use the `add-validator-rule` skill for the steps.
