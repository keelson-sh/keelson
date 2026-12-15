# ADR 0021: Bundles are subscriptions, and update asks

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

A bundle is a named list of packs
([ADR 0006](0006-small-packs-and-bundles.md)). Bundles change over time: a pack
is added, dropped or replaced. keelson must decide what happens in a
repository that installed a bundle when the bundle's list changes.

## Decision

- The repository's keelson file records which bundles it installed. A bundle is
  a subscription.
- When a bundle gains a pack, the next `update` offers it and installs it only
  on a yes. A no is remembered in the keelson file. A pack the user removed
  earlier stays removed.
- When a bundle drops a pack, the pack stays installed. `update` reports it as
  no longer in the bundle and offers removal.
- A non-interactive run (CI, a yes-to-all flag, no terminal) never installs a
  newly offered pack. It only reports it.
- A bundle is published like a pack, with its own version tag, so its list is
  pinned in the lockfile. Adding a pack to a bundle is a minor version;
  removing or swapping one is major, and goes through the same ask-before-major
  gate as a pack.

## Consequences

- A new shared skill reaches every repository through the normal update.
- Context cost stays a choice per repository.
- The keelson file carries per-bundle declined lists.

## Alternatives considered

- **A bundle as a one-time install shortcut.** A new shared skill would have to
  be added by hand in every repository.
- **Automatic adds.** Context cost grows without anyone deciding.

## Related

- [ADR 0006](0006-small-packs-and-bundles.md),
  [ADR 0018](0018-per-pack-semver-and-tags.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md)
