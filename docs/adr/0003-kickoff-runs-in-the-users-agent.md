# ADR 0003: Kickoff runs inside the user's own agent; the CLI makes no model calls

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

People who start a project with an AI agent often describe something other
than what they want, and the agent builds what was described. Kickoff is an
interview that finds out what the user means before any code exists. An
interview needs a language model. keelson's other job, distributing packs, is
plain file work.

## Decision

- The keelson CLI is plain code. It installs and updates files and writes
  agent entry files. It makes no LLM API calls.
- Kickoff is a skill that keelson installs. The user's own agent runs it, on
  the user's own model and subscription. It is a `manual` skill: the user
  starts it, and the CLI prints how.
- The same holds for other work that needs judgment, such as extracting
  conventions from an existing codebase during adopt: it is a skill the agent
  runs, not CLI code.
- Behaviour evals, when they exist, do not run in the CLI either
  ([ADR 0030](0030-static-checks-now-evals-later.md)).
- The CLI sends no telemetry and needs no keelson-run server.

## Consequences

- keelson holds no API keys and has no model costs. Kickoff works with any
  agent that can run skills.
- The agent, not the skill, sets the ceiling. The same skill runs on many
  agents and models, and a weaker model asks worse questions and builds worse
  mocks. Test results for kickoff must name the agent and model used.
- Kickoff's phases are separate files in the skill folder, so the agent reads
  only the phase it is in and a long interview does not carry every phase in
  context.
- Token counts in the validator are offline estimates, since the CLI cannot
  call an API to count exactly.

## Alternatives considered

- **The CLI runs the interview itself through a model API.** It would need API
  keys and model access in the CLI, and would duplicate what the user's agent
  already does.

## Related

- [ADR 0004](0004-official-generators-for-scaffolding.md),
  [ADR 0005](0005-pack-distribution-first.md),
  [ADR 0026](0026-first-backlog-is-optional.md)
- [Kickoff](../product/kickoff.md), [PRD](../product/prd.md)
