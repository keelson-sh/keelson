# ADR 0076: The NOTICE file is optional for Apache origins

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

[ADR 0027](0027-adapt-third-party-skills.md) says an adapted pack with an Apache
2.0 source carries the upstream NOTICE file, and
[ADR 0033](0033-file-format-details.md) made `origin.noticeFile` required when
the license is `Apache-2.0`. The [pack format](../spec/pack-format.md) and the
validator's `origin-license-file` rule followed: an Apache-2.0 origin without
`noticeFile` failed.

[ADR 0073](0073-licenses-of-the-anthropic-and-vercel-skills.md) found that
anthropics/skills' `frontend-design` and `webapp-testing` folders carry an
Apache 2.0 `LICENSE.txt` and no NOTICE file. Apache 2.0 §4(d) asks for the
upstream's NOTICE file only when the upstream has one. A pack adapted from those
folders has no NOTICE file to name, so it could not pass the validator.

## Decision

`origin.noticeFile` is optional for every license: it is required only when the
upstream has a NOTICE file, which the validator cannot know, so
`origin-license-file` no longer requires it for Apache-2.0 (it still checks that
a named file exists). For Apache-2.0 the 'prominent statement that the files
were changed' (Apache 2.0 §4(b)) is one line at the top of each file changed
from upstream.

## Consequences

- The [pack format](../spec/pack-format.md#origin-and-license) marks
  `noticeFile` as required when the upstream has a NOTICE file, and says where
  the statement that files were changed goes.
- `origin-license-file` still fails a pack whose `licenseFile` is missing, and
  one whose named `noticeFile` is missing
  ([validator](../spec/validator.md#structure)). `origin-file-name` is
  unchanged.
- Whether an upstream has a NOTICE file is checked by the person adapting it,
  not by the validator.
- The `frontend-design` and `webapp-testing` packs pass the validator without a
  NOTICE file.
- This supersedes the NOTICE part of
  [ADR 0027](0027-adapt-third-party-skills.md) and of
  [ADR 0033](0033-file-format-details.md).

## Alternatives considered

- **A keelson-written `UPSTREAM-NOTICE` named in `noticeFile`.** Rejected: the
  field means the upstream's NOTICE file.
- **Hold the two Apache packs back until later.** Rejected: it blocks launch
  packs on a spec gap.

## Related

- [ADR 0027](0027-adapt-third-party-skills.md),
  [ADR 0033](0033-file-format-details.md), [ADR 0039](0039-install-layout.md),
  [ADR 0073](0073-licenses-of-the-anthropic-and-vercel-skills.md)
- [Pack format](../spec/pack-format.md#origin-and-license),
  [Validator](../spec/validator.md),
  [Official catalog](../catalog.md#licensing-and-attribution)
