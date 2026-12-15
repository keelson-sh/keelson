# ADR 0019: Forking a pack makes it project-owned

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Installed pack files are read-only
([ADR 0002](0002-read-only-packs-and-project-layer.md)). A project that needs
different wording needs a supported way out, one that does not reintroduce
override layers or duplicate skills.

## Decision

- A `fork` command takes a whole pack out of the lockfile's installed set. Its
  files stay where they are and become project-owned
  ([ADR 0014](0014-team-content-is-project-owned.md)): editable, never touched
  by update, no longer hash-pinned.
- The unit is the whole pack, since packs are small.
- The lockfile records what the fork came from: source, pack, version, commit
  and the content hash at the moment of forking.
  - A fork whose content still equals that hash is reported as an unmodified
    fork, with the suggestion to install the pack again to get updates.
  - When upstream has a newer version, update reports it, and a command prints
    the upstream diff from the fork's base version to the new one, for porting
    a fix by hand. Another prints the fork's own changes as a patch against
    its base ([ADR 0025](0025-sending-improvements-upstream.md)).
- After forking, the content no longer carries its source's namespace, so
  nothing project-owned claims to be official.
- Installing the original pack again meets the fork as a name collision, asks,
  and then replaces the fork. Git still has the fork's content.
- A forked pack's hooks, MCP config and checks become project-owned too, and
  are outside the official-only rule
  ([ADR 0017](0017-executable-content-official-only.md)).
- A fork of pack X still satisfies another pack's "requires X"
  ([ADR 0022](0022-dependencies-by-name.md)).

## Consequences

- Project-owned content must cover every type a pack can carry. Project-owned
  hooks and MCP entries have their own canonical place, and the adapter writer
  composes pack-owned and project-owned entries into each agent's config.
- `verify` no longer hash-checks a forked pack, only its adapter copies.
- The project carries the maintenance cost of its fork.

## Alternatives considered

- **A renamed copy next to the original.** Two near-identical skills in one
  repository, which is the trigger overlap the validator exists to catch.
- **A stored patch re-applied on update.** It is an override layer, and patches
  break when upstream text changes.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0014](0014-team-content-is-project-owned.md),
  [ADR 0025](0025-sending-improvements-upstream.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md),
  [CLI](../spec/cli.md)
