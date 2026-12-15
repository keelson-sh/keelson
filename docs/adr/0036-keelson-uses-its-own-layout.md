# ADR 0036: keelson's own repository uses keelson's layout

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

keelson exists so that teams work with AI coding agents under engineered rules
and skills. Its own repository had none: every agent working on keelson learned
the project's conventions from a long brief or from scratch. keelson cannot
install anything into itself yet, because installing is roadmap stage 2 and
adapters are stage 4.

## Decision

- **keelson's repository uses the layout it installs elsewhere,** with
  project-owned content only
  ([ADR 0014](0014-team-content-is-project-owned.md)):
  - rules in `.agents/rules/`, in the rule format of
    [Pack format](../spec/pack-format.md#rules);
  - skills in `.agents/skills/<name>/SKILL.md`, with the three manual markers on
    manual skills ([ADR 0034](0034-validator-rules.md));
  - facts in `.agents/project/facts.json`, and skills that name facts such as
    `commands.test` rather than state commands where a fact exists;
  - `AGENTS.md` as the entry file, with the keelson block as
    [Adapters](../spec/adapters.md#entry-files-and-rules) defines it.
- **Every agent the maintainer uses is served,** as the adapters spec says:
  Claude Code, Codex CLI, Cursor, GitHub Copilot and OpenCode. `CLAUDE.md` is
  the one-line import `@AGENTS.md`, and `.claude/skills/` is a byte-identical
  copy of `.agents/skills/` for Claude Code and Cursor's terminal UI. The other
  agents read `AGENTS.md` and `.agents/skills/` directly. Native rule copies are
  left to stage 4.
- **Until stage 4's `sync` exists,** `npm run agents` writes the keelson block
  and the skill copies, and a test fails when either is stale. The same test
  checks the facts file against its schema and runs the validator's structural
  checks on the repository's own skills and rules.
- **The first set,** reviewed by the maintainer before stage 2 starts: rules for
  the spec-first workflow and for commits (always), and for TypeScript, testing,
  validator rules and writing docs (scoped); skills to implement a roadmap stage
  (manual), record a decision and add a validator rule (auto).

## Consequences

- An agent on keelson reads the same conventions every time, whichever agent it
  is.
- keelson's design is exercised on keelson before stage 2: the facts file, the
  rule index and the skill copies are real, and their shape can be compared with
  what stages 2 and 4 generate.
- Cursor and GitHub Copilot may load each skill twice, from `.agents/skills/`
  and `.claude/skills/`, until the duplicate-skill question in
  [Adapters](../spec/adapters.md#no-skill-loaded-twice) is answered. The copies
  are identical, so the cost is context, not conflicting instructions.
- The script is replaced by keelson's own `sync` once stage 4 exists.

## Alternatives considered

- **One `AGENTS.md` with every rule.** No scoped rules, no on-demand skills, and
  it would not exercise keelson's own design.
- **Claude Code's native files only.** The other agents would get nothing, which
  contradicts what keelson is for.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0012](0012-no-skill-loaded-twice.md),
  [ADR 0014](0014-team-content-is-project-owned.md)
- [Adapters](../spec/adapters.md), [Project layer](../spec/project-layer.md)
