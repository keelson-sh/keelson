# ADR 0029: MCP servers that need a package are installed as project dev dependencies

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

An MCP entry in a pack describes a server started by a local command. Most
servers need a package installed. keelson does not install packages, and
nothing should be downloaded on every teammate's machine when a session
starts.

## Decision

- A pack's skill has the agent add the server's package to the project as a dev
  dependency. The dependency and the project's manifests are project-owned.
- The pack's MCP entry runs that locally installed copy (for example
  `node node_modules/@playwright/mcp/cli.js`).
- Until the dependency is added, the entry points at something that is not
  there.

## Consequences

- Nothing is downloaded at session start.
- The server's version sits in the project's own lockfile, under the project's
  normal dependency review.
- A repository installing such a pack needs the dependency step done once, by
  the agent following the skill.

## Alternatives considered

- **A pinned `npx package@exact-version` entry.** Downloads code on every
  teammate's machine when a session starts.
- **No such MCP entries in v1.** Too little use without them.

## Related

- [ADR 0017](0017-executable-content-official-only.md),
  [ADR 0023](0023-checks-are-node-scripts.md)
- [Pack format](../spec/pack-format.md)
