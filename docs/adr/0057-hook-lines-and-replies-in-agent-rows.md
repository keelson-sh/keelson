# ADR 0057: Hook lines and replies in the agent rows

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

keelson writes each agent's hook config so that an event calls the committed
runner ([ADR 0024](0024-canonical-hook-events.md)). Hooks never block the agent
when Node is missing ([ADR 0023](0023-checks-are-node-scripts.md),
[ADR 0031](0031-node-version-policy.md)). Reading every mapped agent's hook
documentation again on 2026-12-16 showed three things that the line keelson
writes has to answer:

- What an agent does with a hook that cannot start differs. Most allow the
  action. GitHub Copilot denies the tool call when a command `preToolUse` hook
  crashes or exits with any code but 0, and has no setting to change that.
  Claude Code blocks a failed `PreToolUse` hook on Windows without Git Bash
  unless the hook sets `"onFailure": "continue"`.
- Some agents run a hook in the session's working folder, which can be a
  subfolder of the project. There a relative runner path does not start.
- Codex takes two replies for feedback after an edit: `decision: "block"`, which
  replaces the `apply_patch` result with the feedback, and
  `hookSpecificOutput.additionalContext`, which keeps the result and adds the
  feedback as context.

## Decision

**Plain node line.** "Write
`node .agents/keelson/runner.mjs hook <agent> <event>` as it is. Without Node,
the shell prints `node: not found` and exits 127, which no agent reads as a
block. Each row records, from the agent's docs, that a failed hook is not a
block, and tests run the line without Node on PATH."

Each event of a row records what the agent does with a failed hook (`failure`:
`allows` or `blocks`), and, where it blocks and the agent has a setting for it,
the handler fields that keep it open (`failOpen`). The row also records the
agent's default time limit for each event (`defaultTimeout`) and the handler
field that changes it (`timeoutKey`).

**Exit 0 on failure, for Copilot.** "Exit 0 on failure: for Copilot only, end
each line with a fallback: `<line> || exit 0` under `bash` and `<line>; exit 0`
under `powershell`. The runner always answers Copilot with JSON and exit 0, so a
block still works, and a missing Node allows. The other agents keep the plain
line." The Copilot row holds the fallback as data, by the config's shell key:
`"failOpenSuffix": { "bash": " || exit 0", "powershell": "; exit 0" }`. Claude
Code's `"onFailure": "continue"` stays as its row's `failOpen`. The agent
table's check (`agent-table-fail-open`) refuses `failOpen` on an event whose
failed hook does not block, and `failOpenSuffix` on a row where none does.

**Root variable per row.** "When an agent documents a project-root variable, the
row records it and keelson writes the line with it (Claude Code:
`"$CLAUDE_PROJECT_DIR"/.agents/keelson/runner.mjs`). Other agents get the
relative line, and a hook started from a subfolder on them allows. This goes on
the real-session checklist and in risks.md."

The row records the variable as it is written in a hook line, in
`hooks.rootVariable`, only where the agent's documentation gives one spelling
for every shell it runs hooks in. keelson then writes the runner path as
`"<rootVariable>/.agents/keelson/runner.mjs"`. Claude Code's row holds
`${CLAUDE_PROJECT_DIR}`, with braces: Claude Code runs a hook in PowerShell on
Windows without Git Bash, and its documentation says it rewrites the braced
placeholder for PowerShell and that the bare `$CLAUDE_PROJECT_DIR` resolves to
nothing there. Its line is:

```
node "${CLAUDE_PROJECT_DIR}/.agents/keelson/runner.mjs" hook claude-code <event>
```

No other row has one. Codex and Copilot document no project-root variable.
Cursor's terminal UI and OpenCode list theirs under `toVerify`. Cursor's Agents
window keeps the relative line, as the user confirmed: "Hooks already start from
the project root, so the relative line works from any folder. Writing the
variable would break the line on Windows or on macOS/Linux." Its
`CURSOR_PROJECT_DIR` has no one spelling for the PowerShell it uses on Windows
and the shell it uses elsewhere.

**Claude Code's hooks in other agents.** GitHub Copilot and both Cursor surfaces
also run the hooks in Claude Code's `.claude/settings.json`. That line has no
fallback, and only Cursor's Agents window is documented to set
`CLAUDE_PROJECT_DIR`. "Check in a session first: add it to the real-session
checklist for Copilot: does Copilot fail closed on hooks from Claude's file, and
does it set the variable? Decide on the line after that run. Until then, it is
an open question in adapters.md and a row in risks.md."

**Codex's edit feedback.** The Codex row answers `after-file-edit` with
`hook-specific-additional-context`: `hookSpecificOutput` with `hookEventName`
and `additionalContext`. The patch result stays, and the feedback is added as
context, as on Claude Code and Copilot.

## Consequences

- A teammate without Node keeps working on every mapped agent, Copilot included,
  and the runner's JSON reply still blocks a command on Copilot.
- The generic writer applies `rootVariable` and `failOpenSuffix` from data, with
  no code for one agent.
- Claude Code's line starts the runner from the project root whatever folder the
  hook runs in. That does not make a Claude Code hook run in a session started
  in a subfolder: in a real session on 2026-12-16, Claude Code 2.1.348 started
  in `src/` loaded no project hooks at all. Neither keelson's line nor a
  project-owned probe hook in `.claude/settings.json` ran, and
  `git reset --hard` ran unblocked
  ([Real-session results](../spec/adapters.md#real-session-results)). On the
  other agents, a hook started from a subfolder does not start and allows. The
  real-session checklist checks it, and [Risks](../risks.md) lists it.
- `onFailure` needs Claude Code 2.1.295 or later.
- Until the Copilot session is run, a teammate on Copilot in a repository with
  Claude Code's hooks may have a shell command denied when Claude Code's line
  cannot start there. The real-session checklist's item 8 checks it, and
  [Risks](../risks.md) lists it.
- A test runs each line without Node on `PATH` once the hook config is written.

## Alternatives considered

- **Accept Copilot's block.** Against ADR 0023: a missing Node would stop every
  shell command for that teammate.
- **Write no hooks for Copilot.** It would drop Copilot from the done criterion
  that the git guard blocks on all five verified agents.
- **The relative line only.** A hook started from a subfolder would not run on
  Claude Code either, though its documentation gives a variable for it.
- **Ask git for the root** (`git rev-parse --show-toplevel`). The spelling
  differs per shell, and it needs git on the machine.
- **Keep `decision: "block"` for Codex.** The agent may think its patch failed.
- **Write `$CURSOR_PROJECT_DIR` in Cursor's Agents window line, and accept
  failure on Windows.** The relative line already works there from any folder.
- **Append `|| exit 0` to Claude Code's line.** Windows PowerShell 5.1, which
  Claude Code can use without Git Bash, has no `||`.
- **Accept the risk of Claude Code's hooks in Copilot.** It is not yet known
  whether the risk is real; a session answers that first.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0031](0031-node-version-policy.md),
  [ADR 0053](0053-cursor-name-and-agent-table-rows.md)
- [Adapters](../spec/adapters.md#hook-translation), [Risks](../risks.md)
