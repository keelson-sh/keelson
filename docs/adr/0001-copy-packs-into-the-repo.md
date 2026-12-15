# ADR 0001: Copy pack files into the repository, pinned by a lockfile

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Teams work across many repositories with several AI coding agents. Each
repository carries agent skills and rules, and much of that content is shared.
The two obvious ways to share it both fail:

- Shared skills in one person's own agent setup do not reach teammates.
- Copying skills into every repository by hand means every change is repeated
  in each repository, and the copies drift apart.

Existing tools resolve this in other ways. Some fetch content at install time
into a gitignored folder, so every clone must run an install step and a pack
update shows in review as a changed commit SHA. Native plugin marketplaces
install per person and per agent, with the content outside the repository.
Some skill collections install into the user's home directory and commit
nothing to the repository.

## Decision

keelson copies the files of each installed pack into the repository, where
they are committed like any other file. A lockfile in the repository records,
for every installed pack, its source, version, commit and content hash, and
maps every installed path to the pack that owns it.

- Teammates get everything through `git pull`. They need no install step and
  no keelson.
- keelson keeps nothing outside the repository. It installs nothing into the
  user's home directory or an agent's global config. A download uses a
  temporary folder that is deleted when the command ends.
- There is no background process and no automatic update. Every change comes
  from a command someone ran and arrives as a working-tree diff that a person
  reviews and commits.

## Consequences

- A shared skill is changed in one place, and each repository picks the change
  up with one command as one reviewable diff. The review diff is the content
  itself, not a changed pin.
- Teammates and CI never need network access to sources. Verification works
  offline from the hashes in the lockfile.
- The repository grows by the size of the installed packs, and pack updates
  appear in its history.
- Because the files sit in the repository, keelson must stop people from
  editing them in place, or the lockfile stops describing reality. See
  [ADR 0002](0002-read-only-packs-and-project-layer.md).
- The lockfile format, hash algorithm and fetch mechanism must be specified
  precisely: [lockfile and updates](../spec/lockfile-and-updates.md).

## Alternatives considered

- **Shared skills in one person's agent setup.** Teammates do not get them.
- **Copying skills into each repository by hand.** Every change is manual in
  every repository, and copies drift.
- **Fetching at install time into a gitignored folder.** Every clone needs an
  install step, and review shows a changed pin, not the content.
- **Per-agent, per-person plugin marketplaces.** They serve one agent, each
  person installs separately, and the content lives outside the repository. A
  team on a single agent is well served by them; keelson targets teams on
  several agents.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0007](0007-flat-native-layout.md),
  [ADR 0018](0018-per-pack-semver-and-tags.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md),
  [Positioning](../product/positioning.md)
