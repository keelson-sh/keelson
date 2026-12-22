# ADR 0106: A project MCP entry stands in for a pack's

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

A pack can ship an MCP entry, and a project lists its own in
`.agents/project/mcp.json`. An agent's config holds one server per name.
[ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md) refused a project
server with the name of an installed pack's server, as two packs with one name
are refused: `sync`, `add`, `update` and `remove` wrote nothing.

That stops a repository from using a pack whose server it already starts in its
own way. A pack such as `official/webapp-testing` brings a skill and a
`playwright` server. A project that lists its own `playwright` server, with
other arguments, could not install the pack at all. Its only ways out were to
give up its own entry or to fork the pack.

keelson's layers are meant to work as a hierarchy: packs give the shared
content, and the project layer says what is particular to this repository
([ADR 0002](0002-read-only-packs-and-project-layer.md)).

## Decision

- **The project's entry is the one written.** When `.agents/project/mcp.json`
  names a server that an installed pack, or a pack in the plan, also has, the
  pack installs as usual and keelson writes the project's entry into every
  agent's MCP file, not the pack's.
- **A note says so.** The plan of every command that writes the MCP config
  states it, one sentence per server: "The MCP server playwright is in
  .agents/project/mcp.json and in official/webapp-testing, so keelson writes the
  project's entry and not the pack's."
- **Nothing else changes for the pack.** Its lockfile entry keeps its `mcp` list
  ([ADR 0051](0051-mcp-entries-in-the-lockfile.md)), and its skills, rules,
  hooks and checks install as before. The lockfile's `adapters` holds one hash
  per written entry, as before; that hash is of the project's entry.
- **Taking one away.** When the project's entry goes, the next writing command
  writes the pack's entry. When the pack goes, the project's entry stays.
- **A fork counts as a pack here.** A fork's server with the project's name is
  stood in for in the same way, and the note names the fork.
- **Two packs with one server name are still refused**, naming the name and the
  packs, and nothing is written.

This supersedes the "MCP server names" paragraph of
[ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md) and the last
point under "MCP servers and hook lines keelson did not write" in
[ADR 0068](0068-what-adopt-detects-asks-and-writes.md).

## Consequences

- A repository keeps its own way of starting a server and still gets the pack
  that names that server.
- A pack's skill may then talk to a server started with other arguments than the
  pack's. The note is what tells the person; keelson does not compare the two
  entries.
- `verify` needs no change. It checks each written entry against its hash in
  `adapters`, whoever the entry came from.
- A server in an agent's own MCP file that keelson did not write is handled as
  before: `adopt` settles it and every other command refuses it
  ([ADR 0068](0068-what-adopt-detects-asks-and-writes.md)).
- The open question on two packs with one server name stays open
  ([Adapters](../spec/adapters.md#open-questions)).

## Alternatives considered

- **Keeping the refusal.** It forces a fork, or giving up the project's entry,
  for a difference of a few arguments.
- **The pack's entry wins, with a note.** The project layer could then not
  change how a pack's server starts without forking the pack.
- **Asking keep or replace in a terminal**, as for a skill or rule name. The
  project's file is edited by hand and says what the project wants; a question
  at every writing command would repeat that.
- **Merging the two entries**, such as the pack's command with the project's
  arguments. Which key wins is not obvious, and one whole entry is easier to
  read.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md): the project layer.
- [ADR 0051](0051-mcp-entries-in-the-lockfile.md): the packs' MCP entries in the
  lockfile.
- [ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md): project-owned
  hooks, checks and MCP entries.
- [ADR 0068](0068-what-adopt-detects-asks-and-writes.md): what `adopt` settles.
