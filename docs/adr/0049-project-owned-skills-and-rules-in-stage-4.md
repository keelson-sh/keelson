# ADR 0049: Stage 4's sync covers project-owned skills and rules

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

[ADR 0036](0036-keelson-uses-its-own-layout.md) counts on stage 4's `sync` to
replace `npm run agents`, which writes keelson's own project-owned skill copies
and rule index. The [roadmap](../roadmap.md) listed "sync of project-owned
content" in stage 6, with the project layer. Stage 4 builds the generic writer,
and had to know whether it writes adapter files for project-owned skills and
rules or for pack-owned content only.

This decision was taken by the coordinator of the stage 4 work on the
maintainer's behalf, while the maintainer was away, and is to be reviewed by the
maintainer.

## Decision

- **Stage 4's sync covers project-owned skills and rules:** skill copies, the
  rule index in the entry file's keelson block, and native rule copies. The
  writer does not care who owns a file, and the rule index already covers every
  rule in `.agents/rules/`, pack-owned and project-owned alike
  ([Adapters](../spec/adapters.md#entry-files-and-rules)).
- **Every skill folder under `.agents/skills/` is copied** to each second skills
  folder, byte for byte, whoever owns it
  ([Adapters](../spec/adapters.md#skills-folders)). Verify checks that every
  copy of a project-owned skill matches its original
  ([Lockfile and updates](../spec/lockfile-and-updates.md#what-verify-checks)).
- **Project-owned MCP entries (`.agents/project/mcp.json`), hooks and checks,
  and the runner's `sync`, stay in stage 6** with the project layer.
- **`npm run agents` is replaced by keelson's own `sync` in stage 4,** as
  [ADR 0036](0036-keelson-uses-its-own-layout.md) foresaw.

## Consequences

- A project's own skills reach Claude Code and Cursor's terminal UI from stage
  4, and its own rules are in the rule index from the same stage.
- keelson's repository drops its own script in stage 4 and is synced by keelson.
- Someone who edits a project-owned skill runs `keelson sync`, or verify fails
  ([ADR 0011](0011-generated-copies-not-symlinks.md)).
- Stage 6 still brings the project layer's MCP entries, hooks and checks, and
  the runner's `sync` for teammates without keelson.

## Alternatives considered

- **Pack-owned content only in stage 4.** `npm run agents` would then stay until
  stage 6, and the rule index would be incomplete for two stages, because it
  would leave out the project's own rules.

## Related

- [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0014](0014-team-content-is-project-owned.md),
  [ADR 0036](0036-keelson-uses-its-own-layout.md)
- [Adapters](../spec/adapters.md),
  [Project layer](../spec/project-layer.md#project-owned-content),
  [Roadmap](../roadmap.md)
