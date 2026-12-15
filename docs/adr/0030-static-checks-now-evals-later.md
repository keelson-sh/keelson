# ADR 0030: Static checks now, behavior evals later

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

The official catalog promises a quality bar. Some of that bar can be checked
statically: structure, size, context cost, generic content, trigger overlap,
links and versions. But a skill can pass every static check and still make an
agent do worse work than no skill at all. Only behaviour evals, which run a
model, can show that. The CLI makes no model calls
([ADR 0003](0003-kickoff-runs-in-the-users-agent.md)).

## Decision

- **v1 ships a static validator.** It lives in the CLI as
  `keelson validate <path>`, runs no model and makes no network call. It runs on
  a pack author's machine, in a source's CI, and when a pack from a non-official
  source is installed; a lighter set runs on project-owned content. Each finding
  has a stable rule id, a severity, a file and line, and a fix sentence. Errors
  fail the run; warnings do not.
- Token counts are offline estimates from bytes, and reported as estimates. The
  validator reports a pack's passive cost (tokens present in every session), and
  `keelson list` and the update plan sum it per repository.
- Generic-content checks are pattern matches and will sometimes be wrong. A line
  can be exempted with a comment that gives a reason, and the report counts
  exemptions.
- **Behaviour evals are not in v1.** When added, a skill stays only while it
  beats asking the agent plainly:
  - the same tasks run with the skill and with a plain prompt stating the same
    goal, several times each, with the scoring rule written down first;
  - every result is published, wins and losses, with numbers, cost per run,
    models used and limits; a skill that loses is removed and listed in a cut
    list;
  - evals run outside the CLI, as catalog maintenance, and results are committed
    as data next to the catalog;
  - each pack carries an evidence status: untested, helps, no difference, or
    hurts. v1 ships every pack as untested and says so.
- First eval candidates, in order: the first-backlog pack, the git guard hook
  (replayed against a recorded command list, no model needed), grilling, and the
  kickoff interview as a whole.

## Consequences

- The quality bar in v1 covers form, size and patterns, not effectiveness.
- Validator thresholds are starting values, tuned against the first catalog.
- Trigger overlap is measured by word comparison and misses overlaps in meaning.
- The watched kickoff test is the interview's first evidence, from one person.

## Alternatives considered

- **Evals in v1.** Deferred: static checks come first, and evals are added for
  the most important measurable skills.
- **Evals inside the CLI.** The CLI makes no model calls.

## Related

- [ADR 0003](0003-kickoff-runs-in-the-users-agent.md),
  [ADR 0026](0026-first-backlog-is-optional.md),
  [ADR 0015](0015-separate-cli-and-catalog-repos.md)
- [Validator](../spec/validator.md), [Roadmap](../roadmap.md)
