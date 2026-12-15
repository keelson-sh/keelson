# ADR 0050: No Claude Code rule copies beside Cursor's terminal UI

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson writes a native copy of each scoped rule for the agents that have scoped
rules, Claude Code among them, in `.claude/rules/*.md` with `paths`
([Adapters](../spec/adapters.md#entry-files-and-rules)). Cursor's terminal UI
loads the `.md` files in `.claude/rules/` in every session, with their
frontmatter stripped ([Adapters](../spec/adapters.md#support-matrix)). In a
project that uses both agents, Claude Code's copies would reach the terminal UI
unscoped: every scoped rule would be in its context in every session, while the
rule index already tells it when to read each rule.

This decision was taken by the coordinator of the stage 4 work on the
maintainer's behalf, while the maintainer was away, and is to be reviewed by the
maintainer.

## Decision

- **When the project's agents include `cursor-terminal-ui`, keelson does not
  write Claude Code's native rule copies.** Claude Code then gets rules through
  the rule index in `AGENTS.md`, which it reads through the `@AGENTS.md` pointer
  in `CLAUDE.md`, and the agent report says `index` for it.
- Copies Claude Code had before the terminal UI was added are deleted like any
  adapter file that is no longer generated. The other agents' copies are not
  affected: the terminal UI ignores `.mdc` files and does not read
  `.github/instructions/`.

## Consequences

- The terminal UI's context does not grow by every scoped rule in every session.
- Claude Code in such a project attaches no rule by itself; it reads the index
  and opens a rule when it works on matching files, as agents without native
  rules do.
- Removing `cursor-terminal-ui` from the agents brings Claude Code's copies back
  at the next writing command.

## Alternatives considered

- **Write them anyway.** Claude Code keeps native scoping, but every scoped rule
  is always in the terminal UI's context, unscoped, which is what scoping is
  meant to avoid.
- **Never write Claude Code rule copies.** Simple, but Claude Code loses native
  scoping in every project, also in the many that do not use the terminal UI.

## Related

- [ADR 0008](0008-own-adapter-layer.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md),
  [ADR 0049](0049-project-owned-skills-and-rules-in-stage-4.md)
- [Adapters](../spec/adapters.md#entry-files-and-rules)
