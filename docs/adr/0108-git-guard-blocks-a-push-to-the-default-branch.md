# ADR 0108: git-guard blocks a push to the default branch

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

`git-guard` blocks the lose-work set: git commands that throw away work that
cannot be recovered, or rewrite shared history
([ADR 0063](0063-guard-packs-local-catalog-and-lose-work-set.md)). A push that
forces or deletes is in the set; every other push is allowed, so an agent can
push straight to the default branch.

A repository that wants its changes reviewed has to add a guard of its own for
that. The simplest one blocks every push, and then each step an agent finishes
waits for a person to type the push. The maintainer wants a keelson install to
give the middle ground from the start: an agent pushes its branch and opens a
pull request, and the default branch moves only when a person merges or pushes.

## Decision

`git-guard` also blocks a push to the repository's default branch. A push of any
other branch stays allowed, and the person can still push the default branch
themselves; the block reason says so, as for the lose-work set.

- **Default branches.** `main` and `master`, always. The branch that
  `refs/remotes/<remote>/HEAD` names counts too, for the remote the push names,
  or `origin` when it names none. A clone records that ref; a repository that
  was not cloned may not have it.
- **A push with refspecs** is blocked when a refspec's destination is a default
  branch. The destination is the part after `:`, or the whole refspec without
  one. `HEAD` and `@` are read as the checked-out branch, and `refs/heads/` is
  left off. A tag, or any other ref outside `refs/heads/`, is not a branch.
- **A push without a refspec** sends the checked-out branch, so it is blocked
  while a default branch is checked out. With `--tags` and no refspec git sends
  the tags alone, and the push is allowed.
- **`--all`, `--branches` and `--mirror`** are blocked, because they send every
  branch, the default branch among them.
- **Where the guard looks.** It asks git for the checked-out branch and the
  remote's HEAD in the folder the push runs in: the hook's `cwd`, changed by a
  `cd <dir>` earlier in the same command line and by git's `-C <dir>`. Each
  question to git has two seconds.
- **When git cannot say**, the push is allowed: outside a repository, on a
  detached HEAD, after a `cd` the guard cannot follow (a variable, `cd -`,
  `pushd`), or when git fails or takes too long. A guard that fails does not
  block, as a hook that throws or runs over its limit is treated as allow
  ([ADR 0058](0058-hook-limit-and-mismatch-record.md)). A refspec that names
  `main` or `master` needs no lookup and is blocked anywhere.
- **The release.** The pack moves from 0.1.0 to 0.2.0. Its hook now stops a
  command it allowed, which changes what runs on a teammate's machine, so it is
  a major version ([Pack format](../spec/pack-format.md#version-numbers)), and
  below 1.0.0 the second number is the major one
  ([ADR 0097](0097-versions-below-1-0-0.md)). Update asks before applying it.

## Consequences

- With `git-guard` installed, an agent's changes reach the default branch
  through a pull request or through the person. Nothing else about pushing
  changes: a feature branch, a tag and `--follow-tags` on a feature branch are
  pushed as before.
- A repository that uses another default branch and was not cloned, so that it
  has no `refs/remotes/<remote>/HEAD`, is protected only for `main` and
  `master`. `git remote set-head <remote> --auto` records the ref.
- The guard reads the command line, not git's configuration. A push that reaches
  a default branch through `push.default`, a configured `remote.<name>.push`
  refspec or an upstream with another name is not seen. A `cd` inside a subshell
  is read as lasting for the rest of the command line.
- `push --mirror` was outside the lose-work set and allowed
  ([ADR 0063](0063-guard-packs-local-catalog-and-lose-work-set.md)). It is now
  blocked.
- The module starts git, at most twice per push in a command line. It still
  imports nothing outside `node:*`
  ([Pack format](../spec/pack-format.md#hooks)).
- Agents without project hooks, and agents keelson writes no hook config for,
  are not stopped, as for the rest of the set
  ([Adapters](../spec/adapters.md#hook-config)).
- The fixture copy in the CLI repository's tests is the 0.2.0 pack, and its
  tests build repositories at run time to check the branch lookups.

## Alternatives considered

- **Blocking every push.** Rejected in
  [ADR 0063](0063-guard-packs-local-catalog-and-lose-work-set.md) already: it
  blocks agents that are meant to push a branch, and every step then needs a
  person.
- **Leaving the default branch to the host's branch protection.** A ruleset on
  the host is the stronger control, and a repository should have one. Many do
  not, and the guard costs nothing where one exists.
- **A list of protected branches in the project layer**, such as a fact. No fact
  key holds it, and a hook module reads no facts. It is left for when a
  repository needs a branch that is neither `main`, `master` nor the remote's
  HEAD; see [Open questions](../risks.md#open-questions).
- **Blocking when git cannot say which branch is checked out.** The guard would
  then block on its own failure, and a push outside a repository fails by itself
  anyway.
- **Asking the remote for its default branch**, with `git ls-remote --symref`.
  It needs the network and credentials on every push an agent tries.

## Related

- [ADR 0024](0024-canonical-hook-events.md): the `before-shell-command` event.
- [ADR 0058](0058-hook-limit-and-mismatch-record.md): a failing hook is treated
  as allow.
- [ADR 0063](0063-guard-packs-local-catalog-and-lose-work-set.md): the lose-work
  set.
- [ADR 0097](0097-versions-below-1-0-0.md): versions below 1.0.0.
- [Catalog](../catalog.md#git-guards-lose-work-set)
