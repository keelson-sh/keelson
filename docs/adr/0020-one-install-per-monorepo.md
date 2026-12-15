# ADR 0020: One install per monorepo, with path-scoped facts

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

In a monorepo, workspaces can differ in stack and commands (for example a Node
frontend and a Python service under `services/api`). keelson could install once
at the root or once per workspace. Codex lists a skill once per
`.agents/skills/` level it finds, which a per-workspace install would trigger
([ADR 0012](0012-no-skill-loaded-twice.md)).

## Decision

- Packs, lockfile and project layer exist once, at the repository root.
- The facts file may hold a `workspaces` section keyed by path from the root,
  for facts that differ per workspace, such as test and lint commands.
- A scoped fact resolves by the longest matching path prefix, then the root
  value. A skill working across two workspaces in one task uses each file's own
  workspace.
- Adopt proposes the workspace sections from the repository's own workspace
  manifests (npm workspaces, uv or pyproject, Cargo) for the user to confirm.
- Nested instruction files the repository already has, such as per-package
  `AGENTS.md` files and READMEs, stay project-owned. keelson does not edit them,
  and never creates `.agents/` folders below the root.

## Consequences

- One install to update, and no duplicated skills.
- Skills read the right command for the file they work on, without guessing.
- Install can check required facts per workspace.
- The root entry file coexists with nested instruction files the repository
  owns.

## Alternatives considered

- **A separate install per workspace.** The same packs copied into many folders,
  updates multiplied, and Codex listing a skill once per level.
- **A root install with no per-workspace facts.** Skills would read manifests
  and guess, which reading facts at run time
  ([ADR 0009](0009-skills-read-facts-at-run-time.md)) exists to remove, and
  install could not check required facts.

## Related

- [ADR 0009](0009-skills-read-facts-at-run-time.md),
  [ADR 0012](0012-no-skill-loaded-twice.md)
- [Project layer](../spec/project-layer.md)
