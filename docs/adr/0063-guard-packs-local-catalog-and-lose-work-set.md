# ADR 0063: The guard packs' local catalog folder, and git-guard's lose-work set

- **Status:** Superseded in part by
  [ADR 0108](0108-git-guard-blocks-a-push-to-the-default-branch.md): a push to
  the default branch, and `push --mirror`, are blocked too
- **Date:** 2026-12-16

## Context

Roadmap stage 5 ships the `git-guard` and `read-only-guard` packs
([Roadmap](../roadmap.md), [Catalog](../catalog.md#launch-set)). They belong in
the official catalog, `keelson-sh/keelson-catalog`, a repository of its own
([ADR 0015](0015-separate-cli-and-catalog-repos.md)), which stage 7 builds with
its CI and tags. Stage 5 needs the packs before that: its tests install them,
and the real-session checklist runs them in each agent. Where they live until
stage 7 was not settled.

The catalog page says `git-guard` blocks destructive git commands, without
saying which. "Destructive" can mean anything from a forced push to every push,
and the guard has to tell a command an agent is meant to run from one that loses
work.

## Decision

**Where the packs live.** "A local git folder next to the repo,
`~/Projects/keelson-sh/keelson-catalog`, with `packs/git-guard` and
`packs/read-only-guard`. Stage 7 builds the catalog repository from it. The CLI
repository's tests use copies of these packs in its fixtures."

- The folder is a source as [Pack format](../spec/pack-format.md#source-layout)
  lays it out, a git repository with no remote. `keelson validate` on it passes
  with no finding.
- The copies are in the CLI repository's `test/fixtures/catalog/packs/`, byte
  for byte. The tests of both hook modules run against them, since the catalog
  has no CI until stage 7.

**What git-guard blocks.** "Lose-work set: commands that throw away work that
cannot be recovered, or rewrite shared history: `push --force`/`-f`/
`--force-with-lease`, `push --delete` or `:branch`, `reset --hard`, `clean -f`,
`checkout -- <path>`/`checkout .`, `restore` without `--staged`, `branch -D`,
`stash drop`/`clear`, `filter-branch`, and `reflog expire`/`gc --prune=now`."

- A `+` refspec forces a push as `--force` does, and `--delete` with `--force`
  deletes a branch as `-D` does, so both count.
- `clean -f` with `-n` or `--dry-run` deletes nothing, and `restore --staged`
  without `--worktree` leaves the working tree alone, so neither is blocked.
- The block reason names the command and says the person can run it themselves.

## Consequences

- Stage 5's tests and the session fixture install the packs without the catalog
  repository, and from a local folder, which never passes `verify` on another
  machine ([Sources and trust](../spec/sources-and-trust.md)).
- Until stage 7, the packs exist twice: in the local folder and in the CLI's
  fixtures. A change to one is copied to the other by hand.
- An agent can still push a branch, reset softly, clean in a dry run, delete a
  merged branch and drop staged changes from the index.
- Other commands that can lose work, such as `push --mirror`, `checkout -f`,
  `switch --discard-changes`, `branch -f` or `git prune`, are outside the set
  and are allowed.

## Alternatives considered

- **The packs in this repository, under a folder such as `catalog/packs/`.** ADR
  0015 keeps the CLI and the catalog in two repositories.
- **The packs only as test fixtures.** The real-session runs would install them
  from the CLI's fixture folder.
- **The lose-work set plus every `git push`.** It blocks agents that are meant
  to push a branch.
- **A minimal set: `push --force`, `reset --hard`, `clean -f`, `branch -D`.**
  `checkout .` and `restore .` throw away uncommitted edits.

## Related

- [ADR 0015](0015-separate-cli-and-catalog-repos.md),
  [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0028](0028-write-rules-and-skills-fresh.md)
- [Catalog](../catalog.md), [Roadmap](../roadmap.md)
