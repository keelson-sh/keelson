# ADR 0024: Canonical hook events, translated per agent by the runner

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Teams use several agents daily, and each agent has its own hook events,
payload shapes and reply formats. A guard that works on one agent protects some
teammates and not others. Writing every hook once per agent multiplies the
work.

## Decision

- A pack declares each hook against keelson's own event names and ships it as a
  Node module that takes a normalised input and returns allow, block with a
  reason, or feedback.
- v1 has two events:
  - `before-shell-command`, which may block;
  - `after-file-edit`, which may report back to the agent.
    Session start and stop are added only when a concrete pack needs them.
- The adapter writes each agent's hook config so that it calls the committed
  runner: `node .agents/keelson/runner.mjs hook <agent> <event>`. The runner
  translates that agent's payload and reply format
  ([ADR 0023](0023-checks-are-node-scripts.md)).
- Payload translation is data in the agent rows where possible: field paths for
  the command or files, and the reply shape. Code is used only where an agent
  needs it (OpenCode's plugin modules, Codex's patch text).
- There is one fixture per agent per event, taken from that agent's
  documentation, so a format change shows up as a failing fixture.
- An agent whose row has no hook mapping is reported as "hook not installed".
- When a payload does not match the known shape, or a hook times out or throws,
  the runner never crashes the session: it allows, prints one visible warning
  naming the hook and agent, and the mismatch is reported when the repository
  is verified.

## Consequences

- One hook protects users of every mapped agent.
- The runner is a real runtime component in v1.
- A guard can fail open after an agent update. This is listed in
  [Risks](../risks.md), together with the fixture refresh in the agent-list
  routine.
- The first real test of the mechanism is a guard against destructive git
  commands, shipped as an official pack and verified on all five verified
  agents. This is a done criterion.
- Validation work: each verified agent's current hook documentation is re-read
  when its row is written, and a row says so if an agent cannot support an
  event.

## Alternatives considered

- **One native script per agent.** Every hook written several times.
- **Hooks on one agent only.** A guard would protect some teammates and not
  others.

## Related

- [ADR 0013](0013-all-agents-in-two-tiers.md),
  [ADR 0023](0023-checks-are-node-scripts.md)
- [Adapters](../spec/adapters.md), [Pack format](../spec/pack-format.md)
