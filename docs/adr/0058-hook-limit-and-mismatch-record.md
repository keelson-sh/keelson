# ADR 0058: How the runner runs hooks: time limit, paths, several hooks, mismatches

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The runner's `hook` runs each matching hook module of the installed packs and
answers the agent ([ADR 0024](0024-canonical-hook-events.md)). The pack format
says the runner gives each hook a time limit and treats a hook that runs over
it, throws or returns anything else as `allow`, with a visible warning
([Pack format](../spec/pack-format.md#hooks)). It did not give the limit.

ADR 0024 also says that a payload that does not match the known shape is
reported when the repository is verified. Where that report is kept was not
settled: the runner runs in an agent's session, and verify runs later, by hand
or in CI.

A lockfile entry's `hooks` name each module by its path inside the pack, and
`files` lists what install wrote
([ADR 0056](0056-hooks-and-checks-in-the-lockfile.md)). An official pack whose
manifest names a module it does not have installs with that validator finding as
a warning, so a lockfile can name a hook module that is not in the repository.
What the runner does with such a hook was open
([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).

A hook on `after-file-edit` may add `match` patterns to run only for matching
files, and every hook gets `cwd`. The docs did not say what a pattern is
compared with, what form the files a module gets are in, or what `cwd` is.
Agents give file paths in different forms: Claude Code and Cursor give absolute
paths, and Codex's patch text gives paths relative to the session's folder.

Several packs can have hooks on one event. The docs did not say how their
decisions combine, or whether they run one after another or at once.

## Decision

**Time limit.** "10 seconds per hook module. Leaves room for an edit hook that
runs something quick, such as a lint on one file, and stays below every agent's
own limit, so the runner, not the agent, decides what happens." The runner runs
each module in a worker thread so that it can stop one that loops. A module
still running after 10 seconds is stopped and treated as `allow`, with one
warning. Where an agent's own default limit is shorter, such as the 5 seconds
Cursor's terminal UI gives a hook before a tool, the handler's time limit field
(`timeoutKey`) in the hook config is what gives the runner its 10 seconds.

**Mismatch record.** "The runner adds the mismatch (agent, event, what was
missing, time) to `.git/keelson/hook-warnings.json`. That file is untracked and
needs no `.gitignore` change. A local `verify` lists the mismatches as warnings,
which do not change the exit code, and says how to clear them. CI never sees
them." The runner finds the git folder from the repository that holds it,
following a `.git` file's `gitdir:` line in a worktree. Without a git folder it
only warns. A record it cannot write never fails the hook. Verify says to delete
the file to clear the warnings.

**Paths.** "Root globs, absolute files: `match` is compared with each file's
path relative to the repository root, using `/` (`*`, `**`, `?`, `{a,b}`; the
whole path must match, as in Claude Code's rule `paths`). Modules get absolute
paths; a relative payload path is resolved against the payload's `cwd`. `cwd` is
the folder the agent says the action runs in, or the runner's folder when the
payload gives none. A file outside the repository matches no pattern." A hook
with `match` gets only the files that match, and is skipped when none do. Each
row says where its payload gives the folder, in `cwd`, from the agent's
documentation; where it gives none, the runner's folder is used.

"Match dot-files: keep the current behaviour: `**/*.yml` matches
`.github/workflows/ci.yml`. An edit hook then also sees config files, which are
often where its checks matter." `*`, `**` and `?` match a name that starts with
a dot like any other.

**Several hooks.** "Parallel, any block: run every matching hook at once, each
in its own worker, so a call waits at most 10 seconds however many hooks there
are. Results are ordered by pack name, then by manifest order. Any block blocks,
and every block's reason is given, one per line, in that order. Feedback
messages are joined the same way."

**A missing module.** "Runner reports: reading the lockfile and verify stay as
they are. `hook` treats a missing module like a hook that throws: it allows,
with one warning."

## Consequences

- One hook call holds the agent for at most about 10 seconds, however many hooks
  run. A loop in a module costs a session 10 seconds, not the agent's whole
  limit.
- A module opens the files it gets without knowing the repository root, and a
  shell guard sees the folder the command runs in. A `match` pattern means the
  same in every session folder.
- A person sees every reason a command was blocked at once.
- A payload mismatch shows twice: as one warning in the session, and in the next
  local `verify`, until the person deletes the record. It never fails CI, and it
  leaves no change in the working tree.
- An official pack with a hook module missing from its release does not stop
  anyone's work: the hook allows with a warning, and verify does not report it.
- What a check does with a missing script is settled apart from hooks.

## Alternatives considered

- **5 seconds.** An edit hook that lints may hit it on a slow machine.
- **30 seconds.** A stuck hook holds the agent longer, and an agent with a
  shorter limit may stop the runner first.
- **Everything relative to the root, with `cwd` the root.** A guard loses the
  command's real folder.
- **`files` relative to `cwd`.** `match` would depend on the session's folder.
- **The shell convention for dot-files, where a leading dot must be written
  out.** A hook on `**/*.yml` would miss files under `.github/`.
- **One hook after another, stopping at the first block.** 10 seconds per hook
  can pass agents' own limits: Copilot gives 30 seconds, Cursor's terminal UI 5.
- **At once, the first block in order wins.** The other reasons are dropped.
- **Warn only in the session.** The mismatch would not be reported at verify,
  which would supersede part of ADR 0024.
- **A tracked file under `.agents/keelson/` that CI's verify fails on.** Every
  session with a mismatch would leave a change in the working tree.
- **Install refuses an official pack whose manifest names a missing module or
  script, or verify reports it as an error.** Install would refuse a pack the
  validator only warns about, and verify would fail CI for a hook that already
  fails open.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0056](0056-hooks-and-checks-in-the-lockfile.md),
  [ADR 0057](0057-hook-lines-and-replies-in-agent-rows.md)
- [Pack format](../spec/pack-format.md#hooks),
  [Adapters](../spec/adapters.md#hook-translation),
  [Lockfile and updates](../spec/lockfile-and-updates.md#failure-output)
