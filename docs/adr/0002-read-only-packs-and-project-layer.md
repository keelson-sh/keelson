# ADR 0002: Installed pack files are read-only; project specifics live in a project layer

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Repositories differ in stack, commands, issue tracker and writing language, but
share much of their agent content. If shared content and project specifics are
mixed in the same files, the shared part cannot be updated in one place.

Other tools handle project differences with override layers: inherited
profiles where a project file replaces the base file of the same name, presets
and project-local overrides, or a custom folder whose files win. A local file
with the same name taking precedence over the fetched one is another variant.
Overrides cause project and base to diverge, and the tools then need
sync-back scripts with conflict handling.

File permissions cannot make committed files read-only: they do not survive git
and mean little on Windows.

## Decision

- **Installed pack files are read-only.** They are never edited in place. The
  only way to change a pack's content in a repository is to fork the pack
  ([ADR 0019](0019-fork-makes-a-pack-project-owned.md)).
- **Read-only is a rule that is checked, not a file permission.** `verify`
  compares every pack-owned file against its hash in the lockfile, and checks
  that no file was added inside a pack-owned skill folder. CI is the
  enforcement point. The same check can run before each commit.
- **Project specifics live in a separate project layer.** The project layer is
  project-owned: keelson creates it once and never overwrites it. It holds the
  facts file, long-fact documents and the repository's own skills, rules,
  hooks, checks and MCP entries. Shared content names the facts it needs and
  never states their values ([ADR 0009](0009-skills-read-facts-at-run-time.md)).
- There are no override layers.
- The agent is told before it edits: the keelson block in the entry file says
  that files listed in the lockfile are read-only, and the core pack ships an
  edit hook that warns the agent right after it edits a pack-owned file.
- A failed check names the file, what differs, and the two ways out: restore
  the file, or fork the pack.

## Consequences

- Installed files stay byte-identical to the catalog, so hash checks and update
  diffs stay simple.
- Local edits are never overwritten silently. An update that would change an
  edited pack-owned file refuses that pack and names the file.
- A user who wants different wording must fork, and then maintains that copy.
- A static check must keep project facts out of shared content. See the
  generic-content checks in the [validator](../spec/validator.md).
- A repair command restores pack-owned files by fetching the locked version
  again. It needs source access, so it is for whoever manages packs.

## Alternatives considered

- **Override layers** (inheritance, presets, local override folders). Project
  and base drift apart, and syncing changes back needs conflict handling.
- **Local files take precedence over fetched ones.** The same drift, with no
  record of what differs.
- **Reporting local changes without forbidding them.** Changes accumulate in
  place and updates must merge them.
- **File permissions.** They do not survive git and are weak on Windows.

## Related

- [ADR 0001](0001-copy-packs-into-the-repo.md),
  [ADR 0009](0009-skills-read-facts-at-run-time.md),
  [ADR 0014](0014-team-content-is-project-owned.md),
  [ADR 0019](0019-fork-makes-a-pack-project-owned.md)
- [Project layer](../spec/project-layer.md),
  [Lockfile and updates](../spec/lockfile-and-updates.md)
