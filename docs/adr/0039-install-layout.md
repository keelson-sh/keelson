# ADR 0039: Install layout for upstream license files, and names they may not use

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Install copies a pack's files into the repository. The spec gave a place to
skills, rules, hooks and checks, but not to the upstream license and NOTICE
files an adapted pack ships and names in `origin.licenseFile` and
`origin.noticeFile` ([ADR 0027](0027-adapt-third-party-skills.md)). Those files
are listed files, so the pack's content hash already covers them
([ADR 0035](0035-hash-inputs-consent-optional-facts.md)), but nothing said where
they go.

A second gap follows from the hash rule. A pack never installs `pack.json`,
`README.md` or `NOTICE.md` at its root, and the hash leaves them out. A pack
whose `origin` names one of them would have its upstream notice left behind in
the source.

## Decision

- **Upstream license and NOTICE files install to
  `.agents/keelson/licenses/<pack>/<path in pack>`.** `<pack>` is the pack's
  name without its namespace, as for hooks and checks. The files are listed in
  the lockfile's `files` and covered by the pack hash, like every other
  installed file.
- **A new validator error, `origin-file-name`:** `origin.licenseFile` and
  `origin.noticeFile` may not name `pack.json`, `README.md` or `NOTICE.md` at
  the pack root. The fix is a name such as `UPSTREAM-NOTICE`, as the spec's
  example uses. The hash rule of ADR 0035 stays simple, and no pack can lose its
  upstream notice. The rule is an error from the start.

## Consequences

- A repository that installs an adapted pack also holds the upstream license and
  NOTICE texts, so the copies never carry third-party text without its license.
- Skill folders hold exactly the source's skill files.
- `.agents/keelson/` gains a `licenses/` folder.
- The same file name means "not installed" in every pack.

## Alternatives considered

- **Into each skill folder.** Keeps the license next to the adapted text, but
  duplicates files, and a skill folder's files then differ from the source's.
- **Not installed: leave them in the source only, like `pack.json` and
  `NOTICE.md`.** Smallest, but the copies in a repository would carry adapted
  third-party text without its license.
- **Origin files always install: no new rule, but the hash rule gains an
  exception.** The same file name would mean "not installed" in one pack and
  "installed" in another.

## Related

- [ADR 0007](0007-flat-native-layout.md),
  [ADR 0027](0027-adapt-third-party-skills.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#keelsons-files-in-a-repository),
  [Pack format](../spec/pack-format.md#origin-and-license),
  [Validator](../spec/validator.md#structure)
