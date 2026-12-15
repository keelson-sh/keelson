# ADR 0043: Remove refuses edited files

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

`keelson remove` deletes a pack's files. Pack-owned files are read-only, but
read-only is a rule that verify checks, not a file permission
([ADR 0002](0002-read-only-packs-and-project-layer.md)), so a person or an agent
can still edit one. The spec said what update and a second `add` do with an
edited file: they refuse and name it
([Lockfile and updates](../spec/lockfile-and-updates.md#conflicts)). It did not
say what `remove` does, and deleting an edited file loses the edit unless git
still has it.

## Decision

- **`remove` refuses like a second `add` does:** when any file the pack
  installed exists with a file hash other than the one the lockfile records, it
  exits non-zero, writes nothing, and names each edited file.
- **The ways out:** restore the file, or delete the pack's files by hand and run
  `remove` again.
- A locked file that is already missing is not an edit: there is nothing to
  delete, and `remove` goes ahead.

## Consequences

- An edit is never lost by a keelson command, with or without `--yes`.
- `remove` behaves like `add` and `update` towards edited files, so one rule
  holds for every command that changes pack-owned files.
- A person who wants the edit gone takes one extra step: restoring or deleting
  the files by hand.

## Alternatives considered

- **Warn, then delete:** the plan marks each edited file with a warning and
  deletes it once the plan is accepted, by an interactive yes or `--yes`.
  Smoother, but `--yes` in a script deletes edited work without a person seeing
  it, and git is the only copy left.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md),
  [ADR 0041](0041-keelsons-generated-files.md)
- [CLI](../spec/cli.md#remove),
  [Lockfile and updates](../spec/lockfile-and-updates.md#conflicts)
