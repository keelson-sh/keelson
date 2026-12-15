# ADR 0047: Removing a bundle removes the packs that came through it

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

`keelson add <bundle>` subscribes the repository to a bundle and installs its
packs, each with the bundle as its `via` in the lockfile
([ADR 0021](0021-bundles-are-subscriptions.md)). `keelson remove <bundle>` is in
the v1 command list, but what it does was not said: whether it only ends the
subscription, or also removes the packs that came through the bundle, and what
happens when one of those packs is required by another pack or has an edited
file.

## Decision

- **`remove <bundle>` ends the subscription and removes the bundle's packs.** It
  takes the bundle out of `bundles` in the keelson file, with its `declined`
  list, and out of the lockfile's `bundles`, and removes every pack whose `via`
  is the bundle, with its files, as `remove <pack>` does.
- **Packs added directly stay.** A pack in `packs`, whether the person added it
  or a pack required it
  ([ADR 0045](0045-required-packs-in-the-lockfile-and-packs.md)), is not
  touched, also when the bundle lists it.
- **It refuses as a whole.** When a pack that came through the bundle is
  required by a pack that stays, or has an edited file
  ([ADR 0043](0043-remove-refuses-edited-files.md)), `remove` writes nothing and
  names each such pack, with its dependant or its edited file.

## Consequences

- Removing a bundle takes away the packs that came through it, and the packs the
  person chose directly stay.
- The rules that protect a single pack, a dependant and an edit, protect each of
  the bundle's packs, and one refusal stops the whole removal, as at `add`.
- A pack that was required by one of the bundle's packs was written into `packs`
  when it was installed, so it stays; nothing tracks orphans.

## Alternatives considered

- **Unsubscribe only:** the packs that came through it stay installed and become
  direct packs (moved into `packs`, `via` dropped); the person removes them one
  by one. Rejected: removing a bundle would leave everything it installed
  behind, and taking a bundle's packs out would take one command per pack.

## Related

- [ADR 0006](0006-small-packs-and-bundles.md),
  [ADR 0021](0021-bundles-are-subscriptions.md),
  [ADR 0043](0043-remove-refuses-edited-files.md),
  [ADR 0045](0045-required-packs-in-the-lockfile-and-packs.md)
- [CLI](../spec/cli.md#remove),
  [Lockfile and updates](../spec/lockfile-and-updates.md#bundles-as-subscriptions)
