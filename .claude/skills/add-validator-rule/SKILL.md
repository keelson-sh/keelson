---
name: add-validator-rule
description:
  Adds or changes a check in keelson's validator, with its rule id, failing
  fixture, spec row and snapshots. Use when a validator rule is added, changed
  or retuned.
---

# Add or change a validator rule

1. Confirm the check is in `docs/spec/validator.md`, or that the user agreed to
   add it. If neither, ask first.
2. Add the rule to `src/validator/rules.ts`: a stable kebab-case id, its group,
   its severity, whether it can be exempted, and a one-line summary.
3. Create `test/fixtures/invalid/<rule-id>/`: the smallest pack or source that
   fails this rule and nothing else. For a second threshold, add
   `<rule-id>--error/`. A version rule (group `versions`) compares with tags, so
   its failing case is built in a git repository in `test/release.test.ts`
   instead.
4. Run the test command (`commands.test`) and watch the new fixture fail for the
   right reason.
5. Implement the check where its group lives: `pack-checks.ts`,
   `content-checks.ts`, `version-checks.ts` or `index.ts` under
   `src/validator/`. Put thresholds and word lists in `heuristics.ts`.
6. Write the message as one sentence saying what is wrong, and the fix as one
   sentence saying what to do.
7. Add other branches of the rule to `test/validator-cases.test.ts`.
8. Add the rule's row to its table in `docs/spec/validator.md`.
9. Run `npm run test:update-snapshots`, read the snapshot diff, then run
   `npm run check`.
10. A brand-new rule starts as a warning for one CLI release.
