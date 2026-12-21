# ADR 0095: `agents add` and `agents remove` take several ids

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

`agents add` and `agents remove` took exactly one id. Setting up a project for
three agents after `init --yes` took three commands, three plans and three
syncs, and `keelson agents add claude-code codex kimi-code` stopped with a usage
error.

## Decision

- Both commands take one or more ids and make one plan, all or nothing. Added
  agents go at the end of the keelson file's `agents`, in the order given. An id
  given twice counts once.
- An id the agent table does not have stops the command before anything is
  written; each such id is named with its closest known ids, as before
  ([ADR 0083](0083-shorter-agent-lists-and-agents-known.md)).
- Adding an agent that is listed, or removing one that is not, gets a note and
  changes nothing for that agent; the others are still changed.
- No id at all is a usage error, exit code 2.

## Consequences

- One command sets up several agents, with one plan and one agent report.
- A script that passed one id works as before.

## Alternatives considered

- **Keep one id per command.** Rejected: nothing about one agent depends on
  another being added first, and several commands mean several syncs.
- **Skip unknown ids and add the rest.** Rejected: a typo would leave the
  project without an agent the person meant to add, with only a note to say so.

## Related

- [ADR 0083](0083-shorter-agent-lists-and-agents-known.md)
- [CLI](../spec/cli.md#agents)
