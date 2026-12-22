# ADR 0065: Project-owned hooks, checks and MCP entries

- **Status:** Superseded in part by
  [ADR 0106](0106-a-project-mcp-entry-stands-in-for-a-packs.md): a project MCP
  server with a pack's server's name is written in place of the pack's, not
  refused
- **Date:** 2026-12-19

## Context

A repository's own hooks, checks and MCP entries are first-class
([ADR 0014](0014-team-content-is-project-owned.md)). The project layer named
`.agents/project/mcp.json` for MCP entries, and the folders
`.agents/project/hooks/` and `.agents/project/checks/` for modules and scripts
([Project layer](../spec/project-layer.md#layout)). A pack declares its hooks
and checks in its manifest, and the lockfile copies them
([ADR 0056](0056-hooks-and-checks-in-the-lockfile.md)). Nothing said where the
project declares its own hooks and checks: the event, `match` patterns, ids and
descriptions.

Running them next to the packs' raised more questions the docs did not answer:
where they come in the order of block reasons, feedback and check findings; what
name stands where the runner prints a pack's name; what happens when a project
MCP server or a project id has the name of a pack's; what each command does with
a project file that is not valid; whether anything checks those files; and
whether they count in the agent report.

## Decision

**Declarations.** "Add `.agents/project/hooks.json` and `checks.json`, each a
list in the same shape as the manifest's `hooks` and `checks`, next to
`mcp.json`. Plain JSON that a teammate or agent can edit, and the runner reads
it offline. A fork needs neither file, because its lockfile entry keeps its
lists."

- `mcp.json` is likewise a list in the shape of the manifest's `mcp`.
- A hook's `module` and a check's `script` are read from `.agents/project/`, as
  a pack's are from its folder: `hooks/x.mjs` is `.agents/project/hooks/x.mjs`.
- Project-owned hooks and checks are not pinned to a hash and need no script
  consent ([ADR 0017](0017-executable-content-official-only.md),
  [ADR 0019](0019-fork-makes-a-pack-project-owned.md)).

**Order.** Project hooks and checks come after every pack's, in their file's
order: in block reasons, feedback messages and check findings.

**Name in output.** The label `project` stands where a pack's name would: text
reads `project/<id>`, and `checks --json` has `"pack": "project"`. A pack's name
always has the form `namespace/name`, so a bare `project` never equals one.

**MCP server names.** A project server with the name of an installed pack's
server is refused, as two packs with one name are: `sync`, `add`, `update` and
`remove` name the server, the pack and `.agents/project/mcp.json`, and write
nothing.

**Ids.** A project hook or check id may equal a pack's. Ids must be unique only
within one file, as within a manifest; a duplicate inside one file makes the
file not valid.

**A file that is not valid**, one that is not JSON, not a list, or has an entry
the manifest's list does not allow:

- `sync`, `add`, `update` and `remove` refuse, naming the file and each problem,
  and write nothing.
- The runner's `hook` runs the packs' hooks, skips the project's, and allows
  with one warning, so a broken file never switches off a pack's guard.
- `checks`, the runner's and `keelson checks`, prints one error line, runs
  nothing and exits 1.
- A missing or invalid lockfile keeps its behaviour even when project files
  exist: the hook runs no hook, and `checks` stops.

**Verify.** `verify`, keelson's and the runner's, reports each of
`.agents/project/hooks.json`, `checks.json` and `mcp.json` that is not valid as
an error, `project-file-invalid`, naming the file and the problem. It does so
with or without a valid lockfile, as for the facts file. A project file that
exists but cannot be read, such as a folder in its place, is not valid
everywhere it is read, and gives one verify finding.

**Agent report.** Project MCP entries and hooks count as installed content in
the agent report and the lockfile's `notInstalled`, as project skills and rules
do.

## Consequences

- A team adds a hook, a check or an MCP server by editing a JSON list and
  running `keelson sync`. The runner reads the hooks and checks offline; a
  teammate without keelson needs nothing new.
- A project hook on an event no pack hook is on adds that event's line to every
  agent's hook config, and the line goes when the hook goes.
- A broken `hooks.json` shows as a warning in the agent and as a verify error in
  CI; a broken `checks.json` fails `checks`; a broken `mcp.json` or `hooks.json`
  stops the writing commands.
- `keelson agents` reads the project files too, and stops on one that is not
  valid, as for an invalid keelson file.
- With no pack checks and only project checks, `checks` still runs; its line
  when there are none says "there are no checks".

## Alternatives considered

- **Exports in each module** (`event`, `match`, `id`, `description`). Rejected:
  the runner and sync would import project code, and the data moves into code.
- **One project manifest, `.agents/project/project.json`, in the manifest's
  shape.** Rejected: it replaces the `mcp.json` the layout already names.
- **Project hooks and checks before all packs.** Rejected for the order above.
- **A separate `owner` field, with text showing only `<id>`; or the file path as
  the name.** Rejected for the label `project`.
- **The project's MCP entry wins**, as an override without forking; **or the
  pack's wins, with a warning.** Rejected: one rule for every shared name, which
  the open question on two packs settles for both.
- **Refusing project ids that an installed pack also uses.** Rejected: ids are
  scoped by their owner, and `project/<id>` never prints like a pack's.
- **Warning everywhere** (writing commands drop the file's entries; checks run
  the packs' checks plus one finding about the file), **or stopping everything**
  (the hook runs no hook). Rejected for the per-command set above.
- **No check beyond the commands that read the files, or `keelson validate`
  checking the project layer.** Rejected: a broken `hooks.json` would only show
  as a warning inside an agent; verify is what CI runs.
- **Counting only pack content in the agent report.** Rejected: project skills
  and rules already count.

## Related

- [ADR 0014](0014-team-content-is-project-owned.md): team content is
  project-owned.
- [ADR 0049](0049-project-owned-skills-and-rules-in-stage-4.md): project-owned
  MCP entries, hooks and checks in stage 6.
- [ADR 0051](0051-mcp-entries-in-the-lockfile.md) and
  [ADR 0056](0056-hooks-and-checks-in-the-lockfile.md): the packs' lists in the
  lockfile.
- [ADR 0059](0059-hook-config-writer.md): the hook config writer.
- [ADR 0060](0060-how-the-runner-runs-checks.md): how the runner runs checks.
