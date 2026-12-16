# ADR 0064: Three agents tested in real sessions, and Kimi Code's hooks

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

[ADR 0013](0013-all-agents-in-two-tiers.md) put five agents in the verified
tier: Claude Code, Codex CLI, Cursor, GitHub Copilot and OpenCode. Their
adapters are run in real sessions before v1 is done, and v1's done criteria 3
and 4 ask that they pass the real-session checklist and that the git guard
blocks on all five ([Roadmap](../roadmap.md#v1-done-criteria),
[ADR 0024](0024-canonical-hook-events.md)). Criterion 5 asks that the
duplicate-skill question for Copilot and Cursor is answered, with a fix if
either loads a skill twice ([ADR 0012](0012-no-skill-loaded-twice.md)).

[ADR 0054](0054-stage-4-closes-on-two-verified-agents.md) closed stage 4 on
Claude Code and Codex CLI, because they were the agents a maintainer could run.
Cursor, Copilot and OpenCode stayed in the verified tier, still to pass before
v1. Kimi Code was run as well, got a row of its own and became `verified`
([ADR 0055](0055-kimi-code-row-and-inherited-environment.md)), outside the v1
done criteria.

The maintainers have access to Claude Code, Codex CLI and Kimi Code only. With
the five agents in the done criteria, v1 can never close.

Stage 5's done criterion is that the git guard blocks a destructive command on
all five agents. Kimi Code has hooks, but not in a project. Its hooks page
(<https://www.kimi.com/code/docs/en/kimi-code-cli/customization/hooks.html>,
read 2026-12-16) says: "Hook rules live only in your user-level `config.toml`
and in local plugins — there is no project-level hook file." keelson writes only
inside the repository, so it writes no hooks for Kimi Code, and a hooks-only
pack such as `git-guard` does not protect its users. The agent report showed
`none` for its hooks, with the words "no hooks", which reads as if Kimi Code had
no hooks at all.

## Decision

**The agents tested in real sessions.** "Change the plan from those 5 agents to
Claude Code, Codex and Kimi Code only since we have only access to them, for
future parts we will only test with these too."

- **The verified tier is Claude Code, Codex CLI and Kimi Code.** They are the
  agents keelson is tested and verified on in real sessions, for v1 and for
  every later stage. The real-session checklist runs on them.
- **Cursor (both surfaces), GitHub Copilot and OpenCode stay in the agent table
  as `checked` rows,** written from their documentation, in the documented tier.
  keelson keeps writing everything their rows map. They are not tested in real
  sessions, and v1 does not wait on them.
- **The duplicate-skill observation is not a v1 done criterion.** It concerned
  Copilot and Cursor. It stays an open question in [Risks](../risks.md) and in
  [To be verified](../spec/adapters.md#to-be-verified).

**Kimi Code's hooks.** "Report it, test 2."

- **Kimi Code's row records that it has no project hooks.** The row gets
  `"userHooks": true`: the agent has hooks but reads them only from the user's
  own config, so keelson writes none for it. The row's `checked.sources` holds
  the hooks page, and its date is the date above.
- **The agent report says "no project hooks"** for such a row. The cell stays
  `none`. For a pack whose only content is hooks, such as `git-guard`, the
  report still says that users of Kimi Code are not protected by it.
- **Stage 5's criterion becomes "the git guard blocks a destructive command on
  Claude Code and Codex".** Kimi Code's real sessions still cover skills, rules
  and MCP, items 1 to 4 of the checklist, and record "no project hooks" for
  items 5 to 7.
- **Kimi Code's local plugins are left for later,** as an item in
  [To be verified](../spec/adapters.md#to-be-verified).

This supersedes:

- the part of ADR 0013 that names the five agents of the verified tier and has
  their adapters run before v1 is done. The two tiers, the three row states and
  the rest of ADR 0013 stand;
- the part of ADR 0054 that keeps Cursor, Copilot and OpenCode in the verified
  tier, still to pass the checklist before v1, and moves the duplicate-skill
  observation into the v1 done criteria. The rest of ADR 0054 stands;
- the sentence of ADR 0012 that a fix must be chosen before v1 is done if
  Copilot or Cursor loads a skill twice, and v1 done criterion 5 that rests on
  it. The guarantee and the rest of ADR 0012 stand;
- the consequence of ADR 0024 that the git guard is verified on all five
  verified agents as a done criterion. The rest of ADR 0024 stands;
- the consequence of ADR 0055 that Kimi Code is not part of the v1 done
  criteria. The rest of ADR 0055 stands.

## Consequences

- v1 done criteria 3 and 4 read: the three verified agents pass the real-session
  checklist, and the git guard blocks on Claude Code and Codex CLI. Criterion 5
  is removed.
- Item 8 of the checklist, which ran only on GitHub Copilot, is removed. The
  question it was for, whether Claude Code's hooks block in agents that read
  them ([ADR 0057](0057-hook-lines-and-replies-in-agent-rows.md)), stays open.
- A Cursor, Copilot or OpenCode user gets what the rows map, tested by fixtures
  only. A mistake in those rows shows up only through a user or a documentation
  refresh.
- Whether Copilot or Cursor loads a skill twice stays unknown. The agent report
  already names the agents for which it is not known, and the copies are
  identical, so the cost is context.
- A Kimi Code user is not protected by `git-guard`, and the report says so.
- The session fixture's README covers the three verified agents.

## Alternatives considered

- **Keep the five verified agents.** The maintainers have no access to Cursor,
  Copilot or OpenCode, so v1 could never close.
- **Print a `[[hooks]]` block at sync for each user to paste into their own
  `~/.kimi-code/config.toml`.** keelson never touches a user's own config, and
  it would be a manual step for each person.
- **Research Kimi Code's local plugins first.** It would delay the stage.

## Related

- [ADR 0010](0010-v1-scope.md), [ADR 0012](0012-no-skill-loaded-twice.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md),
  [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0054](0054-stage-4-closes-on-two-verified-agents.md),
  [ADR 0055](0055-kimi-code-row-and-inherited-environment.md),
  [ADR 0057](0057-hook-lines-and-replies-in-agent-rows.md),
  [ADR 0063](0063-guard-packs-local-catalog-and-lose-work-set.md)
- [Adapters](../spec/adapters.md), [Roadmap](../roadmap.md),
  [Risks](../risks.md)
