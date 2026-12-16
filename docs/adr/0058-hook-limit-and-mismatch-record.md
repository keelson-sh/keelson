# ADR 0058: Hook time limit, payload mismatch record and a missing hook module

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

**A missing module.** "Runner reports: reading the lockfile and verify stay as
they are. `hook` treats a missing module like a hook that throws: it allows,
with one warning."

## Consequences

- One hook module holds the agent for at most 10 seconds. A loop in a module
  costs a session 10 seconds, not the agent's whole limit.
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
