# ADR 0055: A Kimi Code row, and servers that inherit the agent's environment

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Kimi Code is a coding agent with a desktop app and a CLI. It is not in the
verified tier ([ADR 0013](0013-all-agents-in-two-tiers.md)), and the agent table
had no row for it, so keelson wrote nothing of its own for it. Run against the
stage 4 session fixture, it already read `AGENTS.md`, `.agents/skills/` and the
project-root `.mcp.json` that keelson writes for Claude Code and Copilot, but
its MCP server got `${KEELSON_ECHO_PREFIX}` as written
([Real-session results](../spec/adapters.md#real-session-results)).

Its documentation and two further runs on 2026-12-16 settle the rest:

- Its project MCP file is `.kimi-code/mcp.json`, key `mcpServers`, with
  `command`, `args` and `env`. It enables project servers only in a trusted
  workspace.
- It expands no reference in `env`: `${NAME}`, `$NAME` and `${env:NAME}` all
  reach the server as written. A server with no `env` key gets the agent's own
  environment, the variable included.
- It also reads the project-root `.mcp.json`, which its documentation does not
  name. For a server name in both files, `.kimi-code/mcp.json` wins, and the
  server starts once.
- Its skills come from `.kimi-code/skills/` and `.agents/skills/` in a project;
  `disable-model-invocation: true` keeps a skill from being run unprompted.
- It has no native scoped rules, and no project hook file: hooks live only in
  the user's `~/.kimi-code/config.toml`.

The row format had no way to say "write no environment key": `mcp.entry.env` was
required, as a `map` with a reference or a list of `names`
([ADR 0053](0053-cursor-name-and-agent-table-rows.md)).

## Decision

- **The row format gets a third environment form, `inherited`:**
  `"env": { "form": "inherited" }`, with no `key` and no `reference`. It means
  the agent gives the server its own environment, so keelson writes no
  environment key in the entry. `key` is required for `map` and `names`. The
  agent table's check (`agent-table-env`) enforces both.
- **The agent table gets a `kimi-code` row**, in the documented tier:
  - entry file `AGENTS.md`, with no pointer;
  - skills from `.kimi-code/skills` and `.agents/skills`, with
    `disable-model-invocation: true` as the `manual` marker;
  - no `rules`, so the rule index carries the rules;
  - MCP in `.kimi-code/mcp.json`, key `mcpServers`, `command` and `args`
    separate, environment `inherited`;
  - no `hooks`, since there is no project hook file.
- **The row has no `alsoReads` for `.mcp.json`.** keelson always writes
  `.kimi-code/mcp.json` for it, because the references in `.mcp.json` would
  reach its servers as written, and its own file wins for a shared name.
- **The row is `verified`.** With the row in place, Kimi Code passed items 1 to
  4 of the real-session checklist on 2026-12-16, and `keelson-echo` got the
  variable from `.kimi-code/mcp.json`.

## Consequences

- A Kimi Code user gets the skills, the rule index and the MCP servers of their
  packs with the variables they name. The agent report shows `none` for its
  hooks.
- Kimi Code is not part of the v1 done criteria. A later change in its formats
  shows up at the next documentation refresh, as for any row
  ([Adapters](../spec/adapters.md#keeping-adapters-current)).
- Any other agent that passes its own environment to servers can use the
  `inherited` form without code.
- Kimi Code's servers get its whole environment, not only the variables a pack
  names. That is the agent's own behavior; keelson cannot narrow it.

## Alternatives considered

- **Make `mcp.entry.env` optional, and write nothing when it is absent.**
  Smaller, but a field left out of a row means "not settled by the
  documentation" ([ADR 0053](0053-cursor-name-and-agent-table-rows.md)); absent
  would then mean two things.
- **No MCP for Kimi Code.** It would read `.mcp.json` only when Claude Code or
  Copilot is listed, and there its servers would get references as written.
- **List `.mcp.json` under `alsoReads`.** keelson would then skip
  `.kimi-code/mcp.json` beside Claude Code or Copilot, and the variables would
  not reach Kimi Code's servers.

## Related

- [ADR 0008](0008-own-adapter-layer.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md),
  [ADR 0053](0053-cursor-name-and-agent-table-rows.md),
  [ADR 0054](0054-stage-4-closes-on-two-verified-agents.md)
- [Adapters](../spec/adapters.md#support-matrix)
