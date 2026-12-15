# ADR 0007: A flat layout at the paths agents read natively

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Installed files have to go somewhere agents find them. Options range from a pack
store with links into agent folders, to namespaced skill names, to writing files
directly where agents already look. Whether agents read the shared
`.agents/skills/` folder natively had to be verified from each agent's own
documentation, because some multi-agent tools write skills to per-agent folders
(`.cursor/skills/`, `.gemini/skills/`, `.github/skills/`, `.opencode/skills/`)
instead.

Per each agent's skills documentation as of 2026-12-15:

| Agent                 | Project skill folders read                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Codex CLI             | `.agents/skills/`, from the working directory up to the repository root                                               |
| Cursor, Agents window | `.agents/skills/`, `.cursor/skills/`                                                                                  |
| Cursor, terminal UI   | `.grok/skills/`, and for compatibility `.claude/skills/` and `.codex/skills/`; not `.agents/skills/` at project level |
| Gemini CLI            | `.gemini/skills/` or the `.agents/skills/` alias, which takes precedence                                              |
| GitHub Copilot        | `.github/skills/`, `.claude/skills/`, `.agents/skills/`                                                               |
| OpenCode              | `.opencode/skills/`, and for compatibility `.claude/skills/` and `.agents/skills/`                                    |
| Claude Code           | `.claude/skills/` only                                                                                                |
| Aider                 | No skills mechanism (from an earlier documentation review, not re-checked)                                            |

## Decision

- Installed files go to the paths agents already read: `.agents/skills/<name>/`,
  `.agents/rules/<name>.md`, and so on.
- The source namespace is not a folder level. It lives only in the lockfile,
  which maps every installed path to its source, pack, version and hash.
- Skill and rule names are unique within a repository, whatever source they came
  from. If two sources ship the same name, or a pack collides with a
  project-owned skill, install stops and asks the user which to keep.
- Read-only status is enforced by the lockfile hashes, not by directory
  ([ADR 0002](0002-read-only-packs-and-project-layer.md)).
- `.agents/skills/` and `.claude/skills/` together cover every agent above that
  has skills. The second folder is written only where needed
  ([ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0012](0012-no-skill-loaded-twice.md)).

## Consequences

- Agents read real files with no indirection, and diffs are plain.
- A path does not show which pack owns it, so the CLI answers that from the
  lockfile.
- Name collisions across sources are possible and must be resolved by the user
  at install.
- Copilot and OpenCode read both skills folders, so with both present they meet
  each skill twice. This is handled in
  [ADR 0012](0012-no-skill-loaded-twice.md).

## Alternatives considered

- **A pack store with per-skill symlinks.** Symlink behaviour is untested in
  several agents and awkward on Windows.
- **Source-prefixed skill names.** The skill's own name changes, and
  cross-source links must be rewritten.

## Related

- [ADR 0008](0008-own-adapter-layer.md),
  [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0012](0012-no-skill-loaded-twice.md)
- [Adapters](../spec/adapters.md), [Project layer](../spec/project-layer.md)
