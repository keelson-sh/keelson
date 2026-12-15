# ADR 0038: Resolve apart from install, and local-folder sources first

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Roadmap stage 2 installs packs from a local folder, and its done criteria say
that an installed fixture pack passes verify. Verify rejects a lockfile that
points at a local folder
([Sources and trust](../spec/sources-and-trust.md#local-folder-sources)), and
git sources, with fetching, arrive only in stage 3. Built as specified, stage
2's verify fails the very repository its done criteria install.

Three more gaps followed from it:

- `add` reads a pack from the source the keelson file names, but the CLI spec
  had no way for stage 2 to add a source other than editing the keelson file by
  hand, and no command that creates the keelson file before `init` exists.
- The lockfile records a `commit` for every pack, and a local folder has no
  commit that describes its files: it may not be a git repository, and its files
  may not be committed.
- Stage 3 replaces local reading with git fetching, so the code that installs a
  pack should not depend on where the pack was read from.

## Decision

- **`add` is split into resolve and install.** Resolve reads a pack's files,
  version and commit from a source; install plans, writes and locks them. Which
  resolver serves a source depends on its kind: a `sources` value that is a git
  URL is a git source, official when it normalises to the official catalog's
  URL; any other value is a local folder. Verify's local-folder check is built
  as specified, so verify behaves exactly as specified from the start. Stage 2's
  resolver reads a local folder. Stage 2's done-criteria tests install a pack
  whose keelson file names a git URL source, resolved by a test resolver that
  reads the fixture folder; stage 3 replaces the test resolver with real git
  fetching.
- **`keelson source add`, `source remove` and `source list` are built in stage
  2,** with local folder paths only. A git URL is refused until stage 3 brings
  fetching. When the repository has no keelson file, `source add` creates
  `.agents/keelson/config.json` with no agents and only the new source;
  `official` is written by `init`, as before.
- **A pack read from a local folder records git's null object id, 40 zeros, as
  its `commit`.** It means "no commit", needs no change to lockfile format 1,
  and works whether or not the folder is a git repository. Verify rejects such a
  pack anyway, because its source is a local folder.

## Consequences

- Install, the lockfile and verify are written once, against the resolved pack,
  and stage 3 adds a git resolver without changing them.
- The stage-2 done criteria are shown with a git URL source and a test resolver,
  so verify's local-folder check stays in place and is tested on its own.
- A person can try stage 2 from a fresh repository with `source add` and `add`,
  without writing JSON by hand.
- A lockfile entry with an all-zero commit is recognisable as read from a local
  folder, and no reader has to handle a missing commit.
- Until stage 3, a git URL source added by hand has no resolver, and a command
  that reads from it says that git sources are not supported yet.

## Alternatives considered

- **Defer the check: stage 2's verify skips the local-folder check,** which
  arrives in stage 3 with git sources. Simplest, but stage 2's verify passes a
  repository the spec says must fail.
- **Local git repositories: read packs from a local git repository's object
  store, recorded with a `file://` URL that verify accepts.** Pulls stage 3's
  fetch work forward, and makes `file://` count as not local, which the spec
  does not say.
- **Fail, but only that: keep the check and show the done criteria as verify
  reporting only the local-folder finding.** Honest, but "still passes" is not
  literally met.
- **Hand-written keelson file: `add` refuses when `config.json` is missing, and
  tests write the file.** Smallest scope, but a person cannot try stage 2
  without editing JSON by hand.
- **`add` takes a path: it reads a pack folder directly and records an implicit
  source.** Not in the CLI spec, and would be removed or redefined later.
- **The folder's HEAD as the commit, when the folder is a git repository.** HEAD
  does not describe uncommitted files, so it can be misleading.
- **An optional `commit`.** Changes lockfile format 1, and every reader must
  handle the gap.

## Related

- [ADR 0016](0016-curated-catalog-plus-git-sources.md),
  [ADR 0025](0025-sending-improvements-upstream.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md)
- [Sources and trust](../spec/sources-and-trust.md#local-folder-sources),
  [CLI](../spec/cli.md#source),
  [Lockfile and updates](../spec/lockfile-and-updates.md#fetch-mechanics),
  [Roadmap](../roadmap.md)
