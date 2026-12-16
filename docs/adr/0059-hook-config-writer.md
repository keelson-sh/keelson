# ADR 0059: The hook config keelson writes

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Roadmap stage 5 writes each agent's hook config, so that an event calls the
committed runner ([ADR 0024](0024-canonical-hook-events.md)). The line and the
handler fields come from the agent rows
([ADR 0057](0057-hook-lines-and-replies-in-agent-rows.md)), and the installed
hooks from the lockfile's `hooks`
([ADR 0056](0056-hooks-and-checks-in-the-lockfile.md)). The docs did not settle:

- whether every agent with a hook mapping gets a line on both events, or only on
  the events installed hooks are on;
- what keelson's own file is called where a row names a glob of files
  (`.github/hooks/*.json`, `.grok/hooks/*.json`) or a folder of modules
  (`.opencode/plugins`);
- how keelson finds its own entry in a project's hook file, whose event lists
  hold unnamed elements beside the project's own, and how the entry is recorded
  in the lockfile's `adapters`;
- what time limit keelson writes where an agent's own default is shorter than
  the runner needs, or not known: the runner gives each hook module 10 seconds
  and runs them at once ([ADR 0058](0058-hook-limit-and-mismatch-record.md)),
  and Cursor's Agents window gives its default only as the platform default;
- what happens to the `version: 1` that the event-list layout needs when
  keelson's entries go, since the MCP rule deletes only a file in which nothing
  is left ([Adapters](../spec/adapters.md#mcp-config)).

## Decision

**Which events.** "Write an event's runner line only when at least one installed
hook is on that event, and write no hook config when there are no hooks. Without
an edit hook, no Node process starts after each edit. The config changes when a
hook on a new event is installed, which is already a major version." Installed
hooks are those in the lockfile packs' `hooks` lists.

**File names.** "`.github/hooks/keelson.json`, `.grok/hooks/keelson.json` and
`.opencode/plugins/keelson.js`. Each is a generated file, hashed in `adapters`
by its path, with a `.gitattributes` line
`text eol=lf linguist-generated=true gitlab-generated=true`. If a file keelson
did not write holds the path, the command refuses, as for native rule copies.
The file is deleted when no hooks are left, with any folder that leaves empty."

**keelson's own entries.** "keelson's entry is the first element of
`hooks.<EventName>` that holds keelson's line for that agent and event, in a
handler's `command`, the item's `command`, or its `bash`/`powershell`. Key:
`<path>#hooks/<EventName>/<agent>/<canonical event>`, with JSON-pointer escaping
as in MCP keys. Hash: the canonical form of the whole element. keelson always
writes a group of its own and never adds a handler to the project's group.
Written in place when found, otherwise appended at the end of the list; other
elements and keys kept (C48 layout). Handlers the project added inside keelson's
group count as an edit and are removed on rewrite. A file that already holds
keelson's line where `adapters` does not list it is refused until `adopt` (the
MCP rule). New verify ids `hook-entry-edited` and `hook-entry-missing`, fixed
with `keelson sync`."

**Time limits.** "Write the row's `timeoutKey` as 15 seconds wherever
`defaultTimeout` is below 15 or unknown: 10 s for the modules plus 5 s of
headroom."

**`version: 1`.** "keelson adds `version: 1` only when the file has no
`version`, and leaves an existing value. When its removals leave `hooks` empty,
it removes `hooks`. A file left holding only `version` counts as empty and is
deleted, with folders left empty, as MCP does."

**OpenCode's plugin.** The module is a plain default export of `id` and `setup`
with no dependency but `node:*` modules. It finds the project root two folders
above itself, so it does not depend on which of `ctx.location`'s folders is the
root. Whether OpenCode accepts such an export without `Plugin.define`, whether a
thrown error from `execute.before` blocks the call, and what `execute.after`
holds go under To be verified.

## Consequences

- A project with no hooks has no hook config, and a project with only a shell
  guard starts no Node process after an edit.
- Installing a hook on an event no installed hook was on before changes every
  agent's hook config. On Codex, whose trust is recorded against each hook's
  hash, each person approves the new hook.
- The project keeps its own hooks in the same files, in groups of its own, and
  verify finds keelson's entries without the agent table.
- Cursor's Agents window gets a 15-second limit on both events, and Cursor's
  terminal UI, once mapped, on `PreToolUse`. Claude Code, Codex and Copilot keep
  their own defaults of 600 and 30 seconds.
- A `.cursor/hooks.json` that keelson created goes away with keelson's last
  hook; one with the project's own hooks keeps them and its `version`.
- Cursor's terminal UI and OpenCode get no hook config until their rows name
  where their payloads hold the command and the file; their layouts are tested
  with a test row, so mapping them is data only.

## Alternatives considered

- **Always write both events for every agent with a hook mapping.** A Node
  process starts for nothing on every shell command and edit, and teammates
  without hooks see trust prompts on Codex and Cursor's terminal UI.
- **Other file names:** `keelson-hooks.json` and `keelson-hooks.js`, which are
  longer; or a folder plugin, `.opencode/plugins/keelson/index.js`, which adds a
  folder level for nothing.
- **Find keelson's entry by its position in the list.** It breaks when the
  project reorders its hooks.
- **keelson owns the whole event list.** It deletes the project's own hooks.
- **A marker field in keelson's element.** Agents may reject unknown keys, and
  Claude Code validates its settings.
- **A 30-second limit.** A stuck runner would hold the agent longer than it
  needs to.
- **No limit where the default is unknown.** Cursor's Agents window would rely
  on a limit nobody knows.
- **Keep a `{"version": 1}` file.** It leaves a file with no meaning behind.
- **Record in the lockfile which files keelson created.** A new lockfile field
  for one case, while the MCP files leave the same question open.

## Related

- [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0041](0041-keelsons-generated-files.md),
  [ADR 0051](0051-mcp-entries-in-the-lockfile.md),
  [ADR 0056](0056-hooks-and-checks-in-the-lockfile.md),
  [ADR 0057](0057-hook-lines-and-replies-in-agent-rows.md),
  [ADR 0058](0058-hook-limit-and-mismatch-record.md)
- [Adapters](../spec/adapters.md#hook-config),
  [Lockfile and updates](../spec/lockfile-and-updates.md#the-lockfile),
  [CLI](../spec/cli.md#sync)
