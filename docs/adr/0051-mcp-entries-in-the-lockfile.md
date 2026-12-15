# ADR 0051: A pack's MCP entries are recorded in the lockfile

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Roadmap stage 4 writes each agent's MCP config from the MCP entries of the
installed packs ([Adapters](../spec/adapters.md#mcp-config)). Those entries are
in the pack's manifest, and `pack.json` is not installed
([ADR 0035](0035-hash-inputs-consent-optional-facts.md)).
[ADR 0045](0045-required-packs-in-the-lockfile-and-packs.md) recorded only
`requires` in the lockfile and left the other manifest data, MCP entries among
them, to the stages that need it
([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).

`keelson sync` writes the MCP config too. It runs for anyone after a merge or a
change of agents, from the lockfile, the keelson file and what is on disk
([CLI](../spec/cli.md#sync)), so it needs the entries without the packs'
sources.

This decision was taken by the coordinator of the stage 4 work on the
maintainer's behalf, while the maintainer was away, and is to be reviewed by the
maintainer.

## Decision

- **Each lockfile pack entry has an optional `mcp` list: the manifest's MCP
  entries as they are**, each with its `name`, `command`, and `args` and `env`
  when the manifest gives them. It sits next to `requires`, in the place ADR
  0045 left for stages 4 and 5, and is present only when the manifest has MCP
  entries.
- `add` and `update` write it with the rest of the entry. `sync`, `add`,
  `update` and `remove` write every agent's MCP config from the `mcp` lists of
  the installed packs, offline.
- Hook events, `match` patterns and check descriptions stay an open question for
  stage 5.

## Consequences

- Sync writes MCP config with no network and no access to the packs' sources, so
  any teammate can run it after a merge.
- Lockfile format 1 gains one optional field; older lockfiles stay valid.
- A pack whose MCP entries changed between two versions changes its lockfile
  entry, so the change shows in the lockfile's diff as well as in the agents'
  config.

## Alternatives considered

- **Install `pack.json` as a keelson-owned file listed in the lockfile.** Keeps
  every manifest field, but changes ADR 0035's hash rule, which leaves
  `pack.json` out of a pack's hash.
- **Re-read the source at sync.** No format change, but sync would need the
  network and access to every pack's source, for every teammate who runs it.

## Related

- [ADR 0017](0017-executable-content-official-only.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md),
  [ADR 0045](0045-required-packs-in-the-lockfile-and-packs.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#the-lockfile),
  [Adapters](../spec/adapters.md#mcp-config), [CLI](../spec/cli.md#sync)
