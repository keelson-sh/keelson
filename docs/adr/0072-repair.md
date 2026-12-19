# ADR 0072: What `repair` restores, and what it leaves

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

`keelson repair [pack]` restores pack-owned files to their locked content by
fetching the locked version again
([ADR 0002](0002-read-only-packs-and-project-layer.md),
[Lockfile and updates](../spec/lockfile-and-updates.md#repair)). It is one of
the two ways out verify names for an edited or missing pack-owned file. The docs
did not say which packs `repair` with no argument covers, what it shows before
it writes, what it does with a file added to a pack's skill folder, what happens
when the locked version is gone or its tag moved, how it treats a pack from a
local folder or a fork, or its exit codes.

The Conflicts table also said that rebuilding the lockfile's pack entries after
a git merge conflict "is left to `keelson repair`" in roadmap stage 6. That
needs its own design: which version to use, how bundle members are found, and
how the files on disk are matched.

## Decision

- **Which packs.** With no argument, `repair` covers every installed pack with
  an edited or missing file. Packs whose files all match are not fetched. When
  nothing differs it says there is nothing to repair and exits 0.
  `repair <pack>` covers that pack only.
- **How.** It fetches the pack's locked version. A tag that moved stops it, as
  for every command that fetches a locked version, and a locked version its
  source no longer offers is refused; both exit 1 and write nothing.
- **The plan.** It shows a plan of the files it restores and asks, or takes
  `--yes`, as every writing command does. The generated files are written again
  as `sync` writes them, in the same plan, so a file added to a pack's skill
  folder is copied to the second skills folders, as sync copies it. The
  lockfile's pack entries do not change.
- **Added files.** A file added to a pack's skill folder is not deleted, because
  it may be work that git does not hold. The plan names it with verify's way
  out, and the exit is 1, because verify still fails.
- **A local folder.** A pack from a local folder is repaired from the folder
  only when the folder still holds the locked version with the locked hash;
  otherwise it exits 1.
- **A fork.** `repair <fork>` is refused: a fork is project-owned
  ([ADR 0071](0071-forks-entry-name-and-commands.md)).
- **Rebuilding pack entries after a merge conflict** is not built in stage 6. It
  is an open question
  ([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)), and
  the Conflicts table says so.

## Consequences

- The person who manages packs can undo an edit to a pack-owned file with one
  command, and verify then passes unless a file was added to a skill folder.
- `repair` never deletes a file, so nothing that git does not hold is lost.
- After a lockfile merge conflict, the pack entries of the side not taken are
  still lost until the open question is settled; sync rebuilds only the adapter
  entries.

## Alternatives considered

- **Deleting added files after asking.** Rejected: such a file may hold work git
  does not have, and verify's way out already says to move it.
- **Repairing every pack, also those whose files match.** Rejected: it fetches
  sources for nothing.
- **Building the rebuild of pack entries into `repair` now.** Rejected for stage
  6: it needs its own design.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0038](0038-resolve-apart-from-install.md),
  [ADR 0071](0071-forks-entry-name-and-commands.md)
- [CLI](../spec/cli.md#repair),
  [Lockfile and updates](../spec/lockfile-and-updates.md#repair)
