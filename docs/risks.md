# Risks and open questions

Known risks to keelson v1, how the design mitigates each, the questions still
open, and the validation experiments that answer them. The tests that close most
of these are in the [roadmap](roadmap.md#test-plan).

## Risks

### Scope and maintenance

| Risk                                            | Impact                                                                                       | Mitigation                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1 is large for one maintainer                  | It is a CLI, a runner, an agent table for about eighty agents, a catalog and a kickoff skill | The build is staged so that each stage is usable on its own ([roadmap](roadmap.md#build-stages)). The launch catalog is about twenty packs ([catalog](catalog.md#launch-set)).                                                                                                                                                        |
| Agents change their formats                     | rulesync's README records four agents ending or being renamed in 2026                        | Adapters are data with fixtures, and the agent lists are compared by hand with each minor release ([adapters](spec/adapters.md), [ADR 0008](adr/0008-own-adapter-layer.md)). This remains ongoing work.                                                                                                                               |
| Agent rows written from documentation are wrong | A user on an unverified agent gets a broken setup                                            | Three row states, shown to the user, and agent config written only from checked rows ([adapters](spec/adapters.md), [ADR 0013](adr/0013-all-agents-in-two-tiers.md)). Cursor, GitHub Copilot and OpenCode are among these: their rows are not tested in real sessions ([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)). |
| Existing tools close the gap                    | The skills CLI or rulesync could add what keelson adds                                       | The docs say who should use those tools instead ([positioning](product/positioning.md)). keelson's value is the combination, for teams on several agents and repositories.                                                                                                                                                            |

### Silent failures

| Risk                                          | Impact                                                                                                                                                                                                                                                    | Mitigation                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A guard hook fails open after an agent update | A hook that no longer understands a payload allows the command ([ADR 0024](adr/0024-canonical-hook-events.md))                                                                                                                                            | One visible warning, a failing fixture at the next refresh, and a report at `verify`. The docs never call a hook a security boundary.                                                                                                                                                                                                           |
| A hook started from a subfolder does not run  | On agents without a project-root variable, a session started in a subfolder finds no runner, so the hook allows ([ADR 0057](adr/0057-hook-lines-and-replies-in-agent-rows.md))                                                                            | Claude Code's line starts from its project-root variable, and Cursor's Agents window runs project hooks from the project root. Item 7 of the [real-session checklist](spec/adapters.md#keeping-adapters-current) checks Codex; the other agents are not tested in real sessions ([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)). |
| Copilot runs Claude Code's hooks              | Copilot also runs the hooks in `.claude/settings.json`, whose line has no fallback and starts from `CLAUDE_PROJECT_DIR`; if that line cannot start there, Copilot denies the shell command ([ADR 0057](adr/0057-hook-lines-and-replies-in-agent-rows.md)) | Unresolved. Copilot is not tested in real sessions, so the Copilot session that was to settle it is not run ([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md), [open questions](spec/adapters.md#open-questions)).                                                                                                                  |
| Copilot or Cursor loads each skill twice      | Double context cost when a project uses Claude Code and Codex together ([adapters](spec/adapters.md))                                                                                                                                                     | Unresolved; see [open questions](#open-questions). The copies are identical, so the cost is context, not conflicting instructions. Not a v1 done criterion, since Copilot and Cursor are not tested in real sessions ([ADR 0012](adr/0012-no-skill-loaded-twice.md), [ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)).             |
| The runner has a bug                          | It runs in every session that has hooks                                                                                                                                                                                                                   | It is one small file with no dependencies, it fails open, and fixtures cover it ([ADR 0023](adr/0023-checks-are-node-scripts.md)).                                                                                                                                                                                                              |
| A hand edit corrupts the facts file           | It is plain JSON with no comments, edited by people and agents                                                                                                                                                                                            | `verify` parses it and fails with a clear message ([project layer](spec/project-layer.md)).                                                                                                                                                                                                                                                     |

### Trust

| Risk                                           | Impact                                                                                             | Mitigation                                                                                                                                                                                                                                           |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The official catalog is not signed             | Whoever controls the repository controls what "official" means, and official packs may carry hooks | Commit and hash pinning, reviewed diffs that call out executable changes, and three recommended settings for the catalog repository: two-factor authentication, branch protection and a tag ruleset ([sources and trust](spec/sources-and-trust.md)) |
| Consent given by one person runs for everyone  | Committed hooks and MCP servers run on every teammate's machine                                    | Hooks and MCP config come only from the official catalog in v1 ([ADR 0017](adr/0017-executable-content-official-only.md)). Each agent's own trust prompt is the per-person control.                                                                  |
| An agent runs a script from an unverified pack | keelson cannot prevent it                                                                          | Install-time consent, a run-time instruction, and a plain statement that keelson is not a sandbox ([sources and trust](spec/sources-and-trust.md))                                                                                                   |
| A license mistake in adapted content           | The catalog is public                                                                              | Origin and license text are required per pack and enforced by the validator, and unknown terms mean no adaptation ([catalog](catalog.md#licensing-and-attribution))                                                                                  |

### Kickoff

| Risk                               | Impact                                                                                         | Mitigation                                                                                                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The model sets the ceiling         | A weak model asks poor questions and builds poor mocks                                         | The watched kickoff records the agent and model it ran on ([roadmap](roadmap.md#watched-kickoff-with-a-non-technical-person)).                           |
| Agents' plan modes do the same job | Agent OS removed its planning features for this reason ([positioning](product/positioning.md)) | Kickoff stops at the project brief and the scaffold. The backlog is a separate pack that can be cut ([ADR 0026](adr/0026-first-backlog-is-optional.md)). |
| One watched test is one person     | It cannot show how often kickoff works                                                         | Stated as a limit of the test. Evals come later ([ADR 0030](adr/0030-static-checks-now-evals-later.md)).                                                 |

### Platform and tooling

| Risk                                               | Impact                                                 | Mitigation                                                                                                                                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows support is untested                        | v1 requires Windows ([ADR 0010](adr/0010-v1-scope.md)) | Copies, not symlinks ([ADR 0011](adr/0011-generated-copies-not-symlinks.md)). Node scripts, not shell ([ADR 0023](adr/0023-checks-are-node-scripts.md)). A content hash that ignores line endings. A Windows test in the [test plan](roadmap.md#smaller-tests). |
| The validator's pattern checks are sometimes wrong | Authors work around a noisy check                      | Exemptions with a reason, counted in the report, and new rules introduced as warnings first ([validator](spec/validator.md))                                                                                                                                    |
| The fixed set of fact keys is too small            | A pack needs a fact that has no key                    | Long facts have free names, and the set of keys grows with CLI releases ([project layer](spec/project-layer.md))                                                                                                                                                |
| CI in a repository without Node needs Node         | `verify` and checks run under Node                     | One CI step, stated in the docs ([ADR 0023](adr/0023-checks-are-node-scripts.md))                                                                                                                                                                               |
| The npm name is taken before publishing            | `keelson` was free as of 2026-12-15                    | Re-check, then reserve the name and an organization scope before the first publish ([roadmap](roadmap.md#build-stages))                                                                                                                                         |

### Accepted gaps

- Team-specific skills, such as a tracker CLI's skills or a house writing style,
  are still copied between repositories by hand
  ([ADR 0014](adr/0014-team-content-is-project-owned.md)).
- Existing repositories keep two tools for a while: keelson, and the skills CLI
  for unchanged upstream collections
  ([ADR 0027](adr/0027-adapt-third-party-skills.md)).
- The `dashboards` bundle has no content yet ([catalog](catalog.md#dashboards)).

## Open questions

- **Do Copilot and Cursor load a skill twice** when it is in both skills
  folders? It is not a v1 done criterion: those agents are not tested in real
  sessions ([ADR 0012](adr/0012-no-skill-loaded-twice.md),
  [ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)).
- **Can Kimi Code's local plugins carry hooks** that keelson could write in a
  project? Kimi Code has no project hook file, so `git-guard` does not protect
  its users ([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)).
- **Are the licenses of anthropics/skills and vercel-labs/agent-skills
  compatible** with adapting the `react`, `frontend-design` and `webapp-testing`
  packs in the launch set? Until confirmed, nothing derived from them is
  published, and those packs are written fresh from the idea or left out
  ([catalog](catalog.md#upstream-licenses)).
- **Which agent and model** the watched kickoff runs on is chosen at test time.

## Validation experiments

| Question                                                                     | Where it matters                                                         | How to answer                                                                      |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Do Copilot and Cursor load a skill twice when it is in both folders?         | [Adapters](spec/adapters.md)                                             | Observe in an existing repository that already has both folders                    |
| What do OpenCode's shell tool and `execute.after` event hold?                | [Adapters](spec/adapters.md)                                             | Run a plugin that logs both events, then complete the fixtures                     |
| What does Gemini CLI's hook expect as a blocking reply?                      | [Adapters](spec/adapters.md)                                             | Read its hook reference, then write fixtures                                       |
| Does any agent reject a frontmatter key it does not know?                    | [Adapters](spec/adapters.md), [pack format](spec/pack-format.md)         | Load one skill carrying every agent's markers in each of the three verified agents |
| Does Claude Code still need a `CLAUDE.md` pointer?                           | [Adapters](spec/adapters.md)                                             | Read its memory documentation, then confirm in a session                           |
| What are the real minimum git and Node versions on Windows, macOS and Linux? | [Lockfile and updates](spec/lockfile-and-updates.md), [CLI](spec/cli.md) | Tests during the build                                                             |
| Do agents read the facts file when a skill names a fact, or skip it?         | [Project layer](spec/project-layer.md)                                   | Watch real sessions. If they skip it, inline a few facts.                          |
