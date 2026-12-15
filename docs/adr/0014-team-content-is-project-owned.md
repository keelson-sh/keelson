# ADR 0014: Team-specific content is project-owned, not a pack

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Teams share content that is specific to them, such as skills for their issue
tracker's CLI or a house writing style. It could go into the public official
catalog, into a separate team source, or stay in each repository.

## Decision

- Team-specific content is treated exactly like skills and rules a user writes
  for their own repository: project-owned content that lives in each consuming
  repository, outside keelson's packs. There is no team pack in v1.
- Project-owned content is first-class and covers every type a pack can carry:
  skills, rules, hooks, checks and MCP entries.
  - It lives in the same folders as pack content (`.agents/skills/`,
    `.agents/rules/`) and, for hooks, checks and MCP entries, under
    `.agents/project/`. It uses the same formats as pack content.
  - keelson tells it apart from pack content by the lockfile: anything not
    listed there is not keelson's.
  - It reaches every agent the same way as pack content: `sync` copies skills to
    the second folder, lists rules in the entry file's rule index, and composes
    hooks and MCP entries into each agent's config
    ([ADR 0011](0011-generated-copies-not-symlinks.md),
    [ADR 0012](0012-no-skill-loaded-twice.md)).
  - keelson never overwrites it and never pins it to a hash. `verify` only
    confirms its generated copies match the originals.
  - The validator applies a lighter set: structural problems are errors, quality
    findings are warnings, and the rule against naming a stack or a command does
    not apply.

## Consequences

- Team-specific content is still copied between repositories by hand in v1, so
  for that content the shared-maintenance problem is not solved yet. This can be
  revisited.
- Because formats match, a fork needs no conversion, and promoting a
  project-owned skill to a pack later is a move plus a manifest.

## Alternatives considered

- **Publishing team content in the official catalog.** It is team-specific, not
  general.
- **A separate team source.** Not needed in v1; private git sources remain
  supported for teams that want one
  ([ADR 0016](0016-curated-catalog-plus-git-sources.md)).

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0019](0019-fork-makes-a-pack-project-owned.md)
- [Project layer](../spec/project-layer.md)
