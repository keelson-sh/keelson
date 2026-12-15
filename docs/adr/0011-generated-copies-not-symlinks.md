# ADR 0011: Generated copies instead of symlinks

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Some agents need the same content at a second path, most often skills under
`.claude/skills/` as well as `.agents/skills/`
([ADR 0007](0007-flat-native-layout.md)). A symlink would avoid duplication.
But a committed symlink checks out as a small text file on a default Git for
Windows install, with no error. Windows support is a v1 requirement
([ADR 0010](0010-v1-scope.md)), and teammates are promised no setup.

## Decision

- Where an agent needs content at a second path, keelson writes real files
  there. They are committed and hash-checked like everything else.
- No symlinks in v1.
- Adapter copies are marked as generated in a keelson block in
  `.gitattributes`, so GitHub and GitLab collapse them in review.
- Skills the project writes itself are mirrored to the second folder by
  `sync`. `verify` fails in CI when a copy no longer matches its original.

## Consequences

- One code path to build and test.
- Content exists twice in the repository and in update diffs.
- Someone who edits a project-owned skill must run `sync`, or CI fails.
- A symlink mode can be added later without a format change.
- Not known: whether existing symlink setups work for people on Windows.

## Alternatives considered

- **Symlinks with a Windows prerequisite** (such as enabling symlink support
  in git). Breaks the no-setup promise for teammates.
- **A per-repository setting** to choose symlinks or copies. Two code paths
  for little gain in v1.

## Related

- [ADR 0007](0007-flat-native-layout.md),
  [ADR 0012](0012-no-skill-loaded-twice.md)
- [Adapters](../spec/adapters.md)
