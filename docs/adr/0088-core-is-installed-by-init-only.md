# ADR 0088: The core bundle is installed by `init` only

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The [catalog](../catalog.md#core) said the `core` bundle is "Installed by `init`
and `adopt`". The [CLI spec](../spec/cli.md#adopt) and the README say otherwise:
`init` subscribes to `official/core`, while `adopt` installs only the packs the
keelson file lists and the packs and bundles the user picks from its
suggestions. `adopt` suggests a pack whose `detect` finds a file, and a bundle
that lists such a pack. The core packs detect nothing, so `adopt` never offers
`core`. Its one pack that fits an existing repository, `discover`, is suggested
on its own after `adopt` writes.

## Decision

- `core` is installed by `init` only. The catalog says so.
- `adopt` does not offer `core` and does not install it. An existing repository
  rarely wants the kickoff interview.
- `keelson add official/core` adds the bundle to an existing repository, as any
  bundle is added.

This changes only the docs; the CLI already behaves this way.

## Consequences

- The catalog, the CLI spec and the README agree.
- A team that adopts keelson and later wants kickoff or first-backlog adds the
  bundle, or the one pack, with `keelson add`.

## Alternatives considered

- **`adopt` always offers `core`.** Rejected: the kickoff interview is for a
  project with no code yet, so the offer would be wrong for almost every
  repository `adopt` sees, and `discover` is already suggested on its own.
- **`adopt` installs `core`.** Rejected for the same reason, and because it
  would install a manual interview and a backlog step nobody asked for.

## Related

- [ADR 0068](0068-what-adopt-detects-asks-and-writes.md)
- [ADR 0077](0077-what-init-checks-asks-and-writes.md)
- [Catalog](../catalog.md#core)
- [CLI](../spec/cli.md#adopt)
