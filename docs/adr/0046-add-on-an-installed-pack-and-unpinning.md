# ADR 0046: Add on an installed pack, and unpinning

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

`keelson add <pack>@<version>` installs a version and pins it, and `update`
leaves a pinned pack alone
([Lockfile and updates](../spec/lockfile-and-updates.md#version-selection)). The
keelson file's `pinned` holds a pack "until someone unpins it", but no command
removed a pin, and the v1 command list has no command for it. Until now, `add`
on an installed pack changed nothing when the pack was unchanged, and
`add <pack>@<version>` on an installed pack was refused with the advice to
remove the pack first. That left two questions open: what `add` does on a pack
that is installed, and how a person moves a pinned pack forward again.

## Decision

- **`add <pack>` on an installed pack removes any pin, then does exactly what
  `update <pack>` does:** the newest newer version of the same major is applied,
  and a newer major version is asked about in a terminal. With `--yes`, without
  a terminal or in CI, the major version is reported and left undone, as at
  `update`. For a local folder, the folder's content at the same version but
  with another content hash is installed again, as at `update`.
- **`add <pack>@<version>` on an installed pack moves it to that version and
  pins it.** Naming the version is the person's decision, so there is no major
  question, also with `--yes`. A lower version is allowed. The edited-file
  refusal applies as for `update`.
- **`add` on an installed pack is refused as a whole, as every `add` refusal
  is.** When the pack's update is refused, for an edit it would overwrite or a
  collision, or left undone for a yes it does not get, in a run without
  questions or after a no, `add` writes nothing, the pin included, names each
  reason, and exits non-zero. Only a newer major version left undone in a run
  without questions does not stop it: then `add <pack>` removes the pin, applies
  what `update` applies, reports the major version and exits non-zero, as
  `update` does.

## Consequences

- A pin is removed with a command the person already knows, and in the same step
  the pack is brought up to date, with the same plan, questions and exit codes
  as `update <pack>`.
- `add <pack>@<version>` works the same whether or not the pack is installed: it
  installs that version and pins it. Removing a pack first, and losing its
  lockfile entry and consent on the way, is no longer needed to change its
  version.
- `add <pack>` on an installed, unpinned, up-to-date pack still changes nothing.
- A refused `add` leaves the repository as it was, pin included, so the pin
  stays until the reason is resolved and `add` runs again.
- No new command is added to the v1 command list.

## Alternatives considered

- **Add is a no-op:** `add <pack>` on an installed pack changes nothing, pin
  included; a pin is removed by deleting it from `config.json` by hand, then
  running `keelson update`. Rejected: people change the keelson file through
  commands, and editing JSON by hand to undo what a command did is easy to get
  wrong.
- **New unpin command:** `keelson unpin <pack>`. Explicit, but a new command not
  in the v1 command list.

## Related

- [ADR 0018](0018-per-pack-semver-and-tags.md),
  [ADR 0021](0021-bundles-are-subscriptions.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md),
  [ADR 0043](0043-remove-refuses-edited-files.md)
- [CLI](../spec/cli.md#add), [CLI](../spec/cli.md#update),
  [Lockfile and updates](../spec/lockfile-and-updates.md#the-keelson-file)
