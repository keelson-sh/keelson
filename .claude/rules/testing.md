---
description: "How tests, fixtures, snapshots and coverage work. Read before changing code or tests."
paths:
  - "src/**"
  - "test/**"
  - "scripts/**"
---

# Testing

- Write the test first where practical. Tests use `node:test` and run the `.ts`
  files directly.
- Coverage of `src/` is enforced: 90% of lines, 85% of branches, 90% of
  functions. Do not lower a threshold to make a change pass.
- Findings and messages are checked with snapshots. After an intended change,
  run `npm run test:update-snapshots` and read the snapshot diff before you
  commit it.
- Tests make no network calls. Temporary folders go under the OS temp folder and
  are removed in an `after` hook.
- Fixtures use neutral names and LF line endings. A test that needs CRLF, a
  symbolic link or a file over 1 MB builds it at run time.
- The runner bundle test reads `dist/`, so build before it runs. `npm run check`
  does that in order.
- Test contracts, not incidental values. One test per guarantee: a test that
  would still pass after deleting the code it covers does not belong.
- Assert stable identifiers, such as rule ids and severities, and leave message
  wording to the snapshots.
