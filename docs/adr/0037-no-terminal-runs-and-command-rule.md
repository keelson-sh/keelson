# ADR 0037: Writing commands without a terminal, and a rule for commands

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Every command that writes shows a plan first and asks to go ahead, and `--yes`
accepts the plan without asking ([CLI](../spec/cli.md#common-behavior)). The
spec did not say what a writing command does when it cannot ask: it runs without
a terminal, as when an agent or a script runs it, or in CI, and `--yes` was not
given.

Stage 2 adds the first writing commands (`source add`, `source remove`, `add`,
`remove`), and later stages add more. Each one must follow the same conventions:
a plan before any change, all or nothing, no decisions in a non-interactive run,
nothing committed, output only through the command's io, and the exit codes of
the CLI spec. These conventions are spread over the CLI spec and the ADRs it
links.

## Decision

- **A writing command run without a terminal and without `--yes` prints the
  plan, says to run again with `--yes` to apply it, and exits non-zero without
  writing.** A run is without a terminal when stdin or stdout is not a terminal.
  The CLI spec groups a run in CI with a run without a terminal, so a run with
  the `CI` environment variable set is treated the same way, even when it has a
  terminal.
- **keelson's repository has a rule for commands,**
  `.agents/rules/cli-commands.md`, that applies to `src/cli/**` and
  `src/runner/**`: a plan before any change; all or nothing; non-interactive
  runs take no decisions, and without a terminal and without `--yes`, they show
  the plan and change nothing; nothing committed; output only through `io`; exit
  codes per the CLI spec. It links to the [CLI spec](../spec/cli.md) rather than
  restating it, and `npm run agents` regenerates the rule index in `AGENTS.md`
  from it ([ADR 0036](0036-keelson-uses-its-own-layout.md)).

## Consequences

- A command that an agent or a script runs never changes the repository unless
  someone accepted the plan, by answering yes or by passing `--yes`.
- Scripts and CI jobs that mean to write pass `--yes`. `--yes` still takes none
  of the decisions a non-interactive run never takes
  ([ADR 0021](0021-bundles-are-subscriptions.md)).
- Every writing command shares one plan-and-confirm flow, so the behaviour is
  the same for all of them.
- Agents working on later stages read the command conventions when they touch
  `src/cli/` or `src/runner/`, instead of rediscovering them.

## Alternatives considered

- **Apply like `--yes`: no terminal means the plan is accepted,** still without
  taking any of the listed decisions. Convenient in scripts, but a command an
  agent runs changes the repository without anyone accepting the plan.
- **No rule: rely on the CLI spec and the section briefs.** Fewer files, but
  later stages' agents have to rediscover the conventions.

## Related

- [ADR 0021](0021-bundles-are-subscriptions.md),
  [ADR 0036](0036-keelson-uses-its-own-layout.md)
- [CLI](../spec/cli.md#common-behavior)
