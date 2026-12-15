# ADR 0035: Hash inputs, script consent in the lockfile, and optional short facts

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

[ADR 0033](0033-file-format-details.md) left two lockfile details open: which
files and paths go into a pack's content hash, with what a per-file hash covers,
and the shape of the script-consent entry that
[Sources and trust](../spec/sources-and-trust.md#script-consent) describes.
Lockfile format 1 rejects unknown fields, so the consent entry has to exist in
the format before any CLI writes one.

[ADR 0034](0034-validator-rules.md) noted that a pack had no way to name a short
fact it can work without: `facts.requires` means "cannot work without", and
`facts.reads` held long facts only. A skill that runs the lint command only when
the project has one still had to require it, and install then reported it as
missing.

## Decision

- **A pack's content hash** covers every file the pack installs, each with its
  path inside the pack (`skills/tdd/SKILL.md`, `rules/testing.md`,
  `checks/tests-exist.mjs`). Files the pack does not install, such as
  `pack.json`, `README.md` and `NOTICE.md`, are left out. The same hash then
  comes from a source's tag and from the installed copies, and a change to where
  keelson installs files changes no pack's hash.
- **A file's hash** in the lockfile (`files` and `adapters`) is the content hash
  of a one-file set holding that file under its base name. It is the same
  algorithm everywhere, CRLF handling included, and equals the skills CLI's
  single-file hash; the spec's example value for `SKILL.md` is the skills CLI's
  second test vector.
- **Script consent** is recorded on a locked pack as
  `"consent": { "date": "2026-12-15", "scripts": { "<installed path>": "<file hash>" } }`:
  one yes per pack, the date it was given, and the hash of each script agreed
  to. Update compares each script's new hash with the agreed one. No person's
  name is recorded.
- **Optional short facts go in `facts.reads`.** `facts.reads` lists every fact a
  pack reads only when present: long facts by name, short facts by key. A fact
  may not be in both lists. Install reports missing `facts.requires` keys and
  missing long facts; a missing optional short fact is not reported. This
  replaces ADR 0034's note that optional short facts had no place.

## Consequences

- `release`, `outdated` and `verify` can all compute a pack's hash without
  knowing the install layout.
- Renaming a file changes its hash, so a renamed copy never passes as the
  original.
- Lifting the v1 limit on executable content from other sources needs no
  lockfile format change.
- A pack states exactly which facts it needs, and a team is not asked for facts
  a pack can do without.

## Alternatives considered

- **Hashing installed paths.** Verify would hash exactly what is on disk, but a
  source could not compute the hash, and an install-layout change would change
  every hash.
- **Hashing the whole pack folder, `pack.json` included.** The installed
  repository does not hold `pack.json`, so verify could not recompute it.
- **Plain SHA-256 per file.** A second algorithm, and the spec's example values
  would no longer hold.
- **Per-script consent dates, or a list of paths without hashes.** The first
  records more than one yes per pack needs; the second loses the agreed hash
  once an update rewrites `files`.
- **A separate `facts.optional` field.** One more field to learn for a
  distinction a key's form already shows.

## Related

- [ADR 0001](0001-copy-packs-into-the-repo.md),
  [ADR 0033](0033-file-format-details.md), [ADR 0034](0034-validator-rules.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#content-hash),
  [Sources and trust](../spec/sources-and-trust.md#script-consent),
  [Project layer](../spec/project-layer.md),
  [Pack format](../spec/pack-format.md#fields)
