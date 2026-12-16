# ADR 0056: A pack's hooks and checks are recorded in the lockfile

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Roadmap stage 5 adds the runner's `hook` and `checks`, and writes each agent's
hook config ([Roadmap](../roadmap.md)). They need each installed pack's hooks,
with their events and `match` patterns, and its checks, with their descriptions.
That data is in the pack's manifest
([Pack format](../spec/pack-format.md#hooks)), and `pack.json` is not installed
([ADR 0035](0035-hash-inputs-consent-optional-facts.md)). Install copies the
hook modules and check scripts to `.agents/keelson/hooks/<pack>/` and
`.agents/keelson/checks/<pack>/` and lists them in the lockfile's `files`, but
nothing in the repository says which event a module answers or what a check
enforces.

[ADR 0045](0045-required-packs-in-the-lockfile-and-packs.md) recorded `requires`
in the lockfile and [ADR 0051](0051-mcp-entries-in-the-lockfile.md) the MCP
entries. Where hook and check data is kept was left open for this stage
([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).

## Decision

- **Each lockfile pack entry has optional `hooks` and `checks` lists, copied
  from the manifest**, next to `requires` and `mcp`. This follows ADR 0045 and
  ADR 0051: the runner and sync work offline from the lockfile.
- A hook is recorded with its `id`, `event`, `module`, and `match` when the
  manifest gives it; a check with its `id`, `script` and `description`. Each
  list is present only when the manifest has hooks or checks.
- `module` and `script` stay paths inside the pack, as the manifest gives them,
  such as `hooks/block-destructive-git.mjs`. The installed path follows from the
  install layout: `.agents/keelson/hooks/<pack>/block-destructive-git.mjs`
  ([ADR 0039](0039-install-layout.md)).
- `add` and `update` write the lists with the rest of the entry, and reading the
  lockfile validates them as the manifest's hooks and checks are validated.

## Consequences

- The runner and sync find every pack hook and check, with its event, `match`
  patterns and description, with no network and no access to the packs' sources.
- Lockfile format 1 gains two optional fields; older lockfiles stay valid, and a
  lockfile whose packs have no hooks or checks does not change.
- A pack whose hooks or checks change between two versions changes its lockfile
  entry, so the change shows in the lockfile's diff as well as in the files.

## Alternatives considered

- **Install `pack.json` as a keelson-owned file listed in the lockfile.** All
  the data is kept, but this changes ADR 0035's hash rule, which leaves
  `pack.json` out.
- **Record nothing.** The runner reads each hook's event from an export in its
  module. This needs a change to the pack format, and `match` and the check
  descriptions would move into code.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md),
  [ADR 0039](0039-install-layout.md),
  [ADR 0045](0045-required-packs-in-the-lockfile-and-packs.md),
  [ADR 0051](0051-mcp-entries-in-the-lockfile.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#the-lockfile),
  [Pack format](../spec/pack-format.md#hooks)
