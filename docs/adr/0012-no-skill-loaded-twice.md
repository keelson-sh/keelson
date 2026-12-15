# ADR 0012: No agent loads a skill twice

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

With two skills folders (`.agents/skills/` and `.claude/skills/`), an agent
that reads both meets every skill twice. A duplicated skill costs context and
can confuse triggering. What agents document about two skills with the same
name, as of 2026-12-15:

| Agent          | Reads both folders                   | Documented duplicate handling                                                                                               |
| -------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| OpenCode       | yes                                  | Skills are selected by ID and the later source wins; `.agents/skills/` registers after `.claude/skills/`, so one copy loads |
| GitHub Copilot | yes                                  | Not described on the pages read                                                                                             |
| Cursor         | yes                                  | Not described on the page read                                                                                              |
| Gemini CLI     | no (does not read `.claude/skills/`) | Higher-precedence location wins                                                                                             |
| Codex CLI      | no (reads only `.agents/skills/`)    | Does not merge; both can appear. Applies to nested `.agents/skills/` folders                                                |
| Claude Code    | no (reads only `.claude/skills/`)    | Not affected                                                                                                                |

## Decision

- keelson guarantees that no agent loads a skill twice, for agents whose full
  set of skill folders is known.
- From the agents listed in the repository's keelson file, keelson writes the
  smallest set of skills folders such that every agent reads at least one.
  `.agents/skills/` is always written. `.claude/skills/` is written only when
  the project uses an agent that reads nothing else (today Claude Code, or
  Cursor's terminal UI).
- keelson never writes nested `.agents/skills/` folders, because Codex would
  list a skill once per level.
- Where both folders are needed and an agent's duplicate handling is
  undocumented (Copilot, Cursor), keelson writes both, and says at `sync` and
  in its agent report that duplicate handling for that agent is unknown.
- The two copies are byte-identical, so a double load can cost context but
  cannot give an agent two different sets of instructions.

## Consequences

- Layout alone cannot meet the guarantee for a project that uses both Claude
  Code and Codex, because each reads exactly one folder. Three agents then
  read both.
- Validation work: put the same skill in both folders and observe what Copilot
  and Cursor list and load. If either loads a skill twice, a fix must be chosen
  before v1 is done. Layout cannot provide one, so it would be a setting in
  that agent or a request to its makers.
- A repository whose `.claude/skills` is a symlink to `.agents/skills` has the
  same exposure.

## Alternatives considered

- **Writing each agent's own skills folder**, as multi-agent tools do. Every
  skill would exist in about five folders, several read by the same agent.
- **An agent setting that excludes one folder.** Considered as a way to meet
  the guarantee; it remains the fallback if the validation work shows a
  double load and no layout fix exists.

## Related

- [ADR 0007](0007-flat-native-layout.md),
  [ADR 0008](0008-own-adapter-layer.md),
  [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0020](0020-one-install-per-monorepo.md)
- [Adapters](../spec/adapters.md), [Risks](../risks.md)
