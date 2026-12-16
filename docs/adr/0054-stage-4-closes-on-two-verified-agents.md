# ADR 0054: Stage 4 closes on two agents run in real sessions

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Roadmap stage 4 is done when fixtures pass for each agent, the real-session
checklist for skills, rules and MCP passes on all five verified agents, and the
duplicate-skill observation is made ([Roadmap](../roadmap.md)). The fixtures
pass. The checklist needs each agent installed and signed in on a maintainer's
machine.

On 2026-12-16 the maintainer's machine had Claude Code and Codex CLI, and both
passed items 1 to 4
([Real-session results](../spec/adapters.md#real-session-results)). Cursor and
GitHub Copilot could not be run there. OpenCode is installed, but no model was
usable for it. The duplicate-skill observation needs Cursor and Copilot. Items 5
and 6 need hooks, which come in stage 5.

Holding stage 4 open until all five can be run would hold back stage 5, which
writes hooks through the stage 4 writer.

## Decision

Stage 4 is done with the checklist passed on the agents a maintainer could run:

- **Claude Code and Codex CLI are `verified`.** Their rows in the agent table
  change from `checked` to `verified`. Items 5 and 6 of the checklist are run on
  them in stage 5, with hooks.
- **Cursor (both surfaces), GitHub Copilot and OpenCode stay `checked`.** They
  stay in the verified tier ([ADR 0013](0013-all-agents-in-two-tiers.md)) and
  must still pass the checklist before v1 is done. Each becomes `verified` in
  its own pull request, with its results, when a maintainer runs it.
- **The duplicate-skill observation moves to the v1 done criteria**, where it
  already stands as criterion 5. Stage 4 no longer waits on it.
- **Other agents are added by pull request.** A new agent gets a row in the
  agent table with its fixture, as the adapters page describes. Kimi Code was
  run in this round, and its results are recorded for such a row; this decision
  adds no row for it.

The v1 done criteria do not change.

## Consequences

- Stage 5 can start. The agents it is first tested on are the two verified ones.
- The agent report shows `verified` for Claude Code and Codex CLI, and `checked`
  for the others.
- Until Cursor and Copilot are run, a skill in both `.agents/skills/` and
  `.claude/skills/` may load twice in them. The agent report already names the
  rows for which this is not known.
- Three verified-tier agents reach v1's end with their real sessions still to
  run. If one fails, the fix comes after stage 4 has merged.

## Alternatives considered

- **Keep stage 4 open until all five agents are run.** Matches the roadmap as
  written, but stage 5 would wait on access to three agents, with no change to
  keelson's code.
- **Move Cursor, Copilot and OpenCode out of the verified tier.** Would make the
  v1 done criteria easier to meet, but drops what ADR 0013 promises: that every
  verified-tier agent is run in a real session before v1.

## Related

- [ADR 0010](0010-v1-scope.md), [ADR 0012](0012-no-skill-loaded-twice.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md),
  [ADR 0053](0053-cursor-name-and-agent-table-rows.md)
- [Adapters](../spec/adapters.md#real-session-results), [Roadmap](../roadmap.md)
