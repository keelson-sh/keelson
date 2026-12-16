---
description:
  How commands plan, confirm, write, print and exit. Read before adding or
  changing a command or the runner.
applies-to: ["src/cli/**", "src/runner/**"]
---

# CLI commands

The reference is [CLI](../../docs/spec/cli.md): "Common behavior", "Global
options", "Exit codes" and each command's section. This rule does not restate
it; read it there.

- **A plan before any change.** A writing command builds a `Plan` and passes it
  to `runPlan` in `src/cli/plan.ts`, which prints it and asks. Nothing is
  written before that.
- **All or nothing.** Files change only through the plan, which `applyChanges`
  in `src/cli/writer.ts` applies or rolls back as a whole.
- **Non-interactive runs take no decisions.** Ask only when `runMode` is
  `interactive`. `--yes` accepts the plan and nothing else. Without a terminal
  and without `--yes`, show the plan and change nothing
  ([ADR 0037](../../docs/adr/0037-no-terminal-runs-and-command-rule.md)).
- **Nothing committed.** No command runs `git commit`, stages files or pushes.
- **Output only through `io`.** Print with the command's `io`, never with
  `console` or `process`. With `--json`, stdout holds one JSON document.
- **Exit codes per the CLI spec.** Throw a `CommandError` for a failure the user
  can fix; it exits 1. Usage errors exit 2.
- **The runner's `hook` never fails.** It always exits 0 and prints only the
  agent's reply on standard output; whatever goes wrong allows, with one warning
  ([Adapters](../../docs/spec/adapters.md#the-runners-hook)).
