# ADR 0018: Per-pack semantic versions, one git tag per pack version

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Each pack is versioned on its own ([ADR 0006](0006-small-packs-and-bundles.md)),
and sources are git repositories holding many packs. keelson needs a way to
publish versions inside a git repository, list them without downloading content,
and apply updates safely. Updates apply minor and patch versions freely and ask
before a major one, so version numbers must mean the same thing in every pack.

## Decision

- **Semantic versions per pack.** Every pack and bundle carries a semver version
  in its manifest. The rule of thumb: anything that changes what runs on a
  teammate's machine, or what sits in every session's context, is a major
  version. For example, adding a hook or MCP entry, adding an `auto` skill, or
  removing or renaming anything is major; adding a `manual` skill, rule or check
  is minor; wording changes that keep a skill's purpose are patch.
- **One git tag per pack version,** in the form `keelson/<pack>/v<version>`, for
  example `keelson/grilling/v1.2.0`. A tag counts only if it matches that shape
  exactly: `<pack>` is lowercase letters, digits and single hyphens with no
  slash, and `<version>` is a full semantic version. Any other tag is ignored.
  Bundles are tagged the same way.
- **A source is added by URL alone.** The CLI lists `refs/tags/keelson/*`, picks
  the newest allowed version (minor and patch freely, ask before a major), and
  fetches that pack's folder at that tag.
- **Fetching** is a shallow fetch of the one tag into a temporary bare
  repository. Files are read from git's object store, not a checked-out working
  tree, so line-ending conversion on Windows cannot change the hashed bytes.
  Partial clone is an optimisation where the host supports it, not a
  requirement. The temporary repository is deleted when the command ends.
- **The lockfile records version, commit and content hash.** A tag that moved to
  a different commit is an error that shows both commits.
- **The content hash** reuses the skills CLI's documented algorithm and test
  vectors: `/` paths, CRLF normalised to LF in text files, files sorted by path
  bytes, each file's path, length and content in one SHA-256. The executable bit
  is not hashed.
- **Tags are created at release by CI** when a manifest version changes on the
  main branch, never by hand. CI also fails when content changed without a
  version bump, or when a major-level change lacks a major bump.

## Consequences

- A pack can get a 1.x fix after 2.0 exists.
- The CLI learns what versions exist without downloading content.
- Pack tags stay apart from a repository's own release tags.
- Tags must be created at release, by the catalog's CI and likewise in a team's
  source. keelson provides a `release` command for sources without CI.
- The hash does not depend on line endings, and other tools can reproduce it.
- The minimum git version on Windows, macOS and Linux is to be verified by a
  test. The design assumes nothing newer than git 2.25.

## Alternatives considered

- **A branch head, with versions only in manifests.** Every merge is live at
  once, no 1.x fixes after 2.0, and the CLI must download the branch to learn
  what exists.
- **One tag for the whole source.** Two version numbers to reason about, the
  source's and the pack's.

## Related

- [ADR 0001](0001-copy-packs-into-the-repo.md),
  [ADR 0006](0006-small-packs-and-bundles.md),
  [ADR 0021](0021-bundles-are-subscriptions.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md),
  [Pack format](../spec/pack-format.md),
  [Sources and trust](../spec/sources-and-trust.md)
