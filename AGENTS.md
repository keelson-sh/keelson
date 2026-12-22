# keelson

keelson is an npm CLI that installs and updates versioned packs of agent skills,
rules, hooks, MCP config and checks in a repository, for every coding agent a
team uses. This repository holds the CLI and its design.

- **Design:** start at `docs/README.md`. The build order is `docs/roadmap.md`,
  and the reasons are the ADRs in `docs/adr/`.
- **Code:** `src/` (`cli`, `formats`, `hash`, `runner`, `validator`), tests in
  `test/`, fixtures in `test/fixtures/`.
- **Checks:** `npm run check` runs format check, lint, type check, build and
  tests. Run it before every commit. A change to Markdown in `docs/` or at the
  root alone needs only `npm run format:check` and
  `node .agents/keelson/runner.mjs verify` (`.agents/rules/commits.md`).
- **This repository's own agent setup** follows keelson's layout: rules in
  `.agents/rules/`, skills in `.agents/skills/`, facts in
  `.agents/project/facts.json`, agents in `.agents/keelson/config.json`. The
  block below, `CLAUDE.md`, the skill and rule copies for each agent, the
  lockfile and the runner are written by keelson's own sync: `npm run agents`
  builds keelson and runs `keelson sync --yes`. Edit the originals, then run it.
  A change to `src/runner/` changes the built runner, so run it before
  committing such a change too; the agent-setup test fails until you do.

<!-- prettier-ignore-start -->

<!-- keelson:begin — generated, edit outside this block -->

## Project facts

Project facts are in `.agents/project/facts.json`. When a skill names a fact such as `commands.test`, read it there. For a file inside a path listed under `workspaces`, use that workspace's value. If a fact is missing, ask the user, write the answer into the facts file, then continue. Never guess a fact.

## Skills

Before you start any task, check whether one of the skills in `.agents/skills/` fits it, even when the user does not name a skill. If one fits, load it (or read its `SKILL.md`) first and follow it.

These skills run only when the user asks for one by name. When a request fits one, suggest it by name and say what it does:

- implement-stage — Use when the user asks to start or continue a roadmap stage.

## Rules

Read before any change:

- .agents/rules/commits.md — Branches, commits, privacy and when a change is done. Read before you commit.
- .agents/rules/spec-first.md — How the design docs, questions and decisions work. Read before any change.

Read when you work on matching files, unless your agent already loaded it:

- .agents/rules/cli-commands.md — `src/cli/**`, `src/runner/**` — How commands plan, confirm, write, print and exit. Read before adding or changing a command or the runner.
- .agents/rules/docs-style.md — `docs/**/*.md`, `README.md`, `AGENTS.md`, `.agents/**/*.md` — How the docs and ADRs are written. Read before editing Markdown in docs/ or the README.
- .agents/rules/testing.md — `src/**`, `test/**`, `scripts/**` — How tests, fixtures, snapshots and coverage work. Read before changing code or tests.
- .agents/rules/typescript.md — `src/**/*.ts`, `scripts/**/*.ts`, `test/**/*.ts` — TypeScript conventions for source, scripts and tests. Read before writing TypeScript.
- .agents/rules/validator-rules.md — `src/validator/**`, `test/fixtures/**`, `docs/spec/validator.md` — How to add or change a validator rule. Read before touching the validator or its fixtures.

## Installed packs

Files listed in `.agents/keelson/lock.json` are read-only. To change one, fork its pack with `keelson fork <pack>` and change the fork.

<!-- keelson:end -->

<!-- prettier-ignore-end -->
