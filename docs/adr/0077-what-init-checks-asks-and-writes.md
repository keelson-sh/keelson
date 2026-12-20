# ADR 0077: What `init` checks, asks and writes

- **Status:** Superseded in part by
  [ADR 0091](0091-init-installs-the-recommended-set.md): `init` asks for the
  recommended set (core + software-engineering) or core only, and `--yes` takes
  the recommended set
- **Date:** 2026-12-19

## Context

The [CLI spec](../spec/cli.md#init) gives `init` five steps: ask which agents
the project uses, offer to create a git repository, install the core bundle,
write the project layer skeleton and the adapter files, and print how to start
kickoff. In a folder that already has code, it stops and points to `adopt`.
[Start a new project](../product/user-journeys.md#start-a-new-project) adds "an
empty facts file" and "one line: which agent to open and what to type to start".

Roadmap stage 8 builds `init`, and the docs left open: what counts as a folder
that already has code; what `init` does in a folder keelson already set up;
whether `--yes` creates the git repository; how the agents are chosen without a
terminal; what the facts skeleton holds; how the kickoff line is worded for the
agents chosen; and what happens when the official catalog cannot be reached.

## Decision

- **A folder with code.** Anything other than a fixed allow-list stops init:
  `.git/`, `README*`, `LICENSE*`/`COPYING*`, `.gitignore`, `.gitattributes`,
  `.editorconfig`, `.DS_Store`. init names the first few other paths and points
  to adopt.
- **A folder keelson already set up.** init refuses, exit non-zero, when
  `.agents/keelson/config.json` or `.agents/keelson/lock.json` exists; the
  message says the folder is already set up and points to `keelson add` or
  `sync`.
- **The git repository.** `--yes` and runs without a terminal do not run
  `git init`; a note gives the command. In a terminal the question is asked
  after the agents question and `git init` runs only after the plan is applied.
  A skipped git repository does not change the exit code.
- **The agents.** Follow adopt: without a terminal or with `--yes`, the keelson
  file lists no agents, a note points to `keelson agents add <id>`, exit 0.
- **The facts skeleton.** The facts skeleton is `.agents/project/facts.json`
  holding only `{ "schema": 1 }`; no other project-layer files; `AGENTS.md` and
  adapter files come from sync.
- **The kickoff line.** One line naming the chosen agents and the same plain
  instruction for all: "Open <agent> in this folder and ask it to run the
  kickoff skill." With no agents, it names `keelson agents add` first.
- **The official catalog cannot be reached.** init fails, exits non-zero and
  writes nothing; installing core is its point.

## Consequences

- A new repository created on a git host, with a README, a license and a
  `.gitignore`, can run `init`; a folder with a manifest or source files is sent
  to `adopt`.
- `init` with `--yes` is usable in a script: it writes the keelson file without
  agents, the core bundle and the facts skeleton, and says what is left to do.
- The git question is not part of the plan's files: `git init` is a step that
  runs after the files are written, so a declined plan leaves no `.git`.
- The kickoff line needs no field in the agent table. It is printed before the
  `kickoff` pack is in core.

## Alternatives considered

- **Stop only when a manifest is present.** Rejected: loose source files would
  pass.
- **Accept only a strictly empty folder.** Rejected: it fails on a fresh GitHub
  repository with a README and a LICENSE.
- **Point a folder keelson already set up to adopt.** Rejected: adopt refuses a
  lockfile anyway.
- **Continue in a folder keelson already set up.** Rejected: init would then do
  adopt's job.
- **`git init` in the plan, so `--yes` creates it.** Rejected: a decision in a
  non-interactive run, and `git init` is outside the all-or-nothing writer.
- **A new `--agents` flag.** Rejected: not needed for v1; it can come later for
  init and adopt together.
- **Refuse without a terminal unless agents are given.** Rejected: it makes
  `--yes` unusable.
- **A prefilled `project.name`.** Rejected: a guess kickoff asks about.
- **Empty `.agents/rules/` and `.agents/skills/` folders.** Rejected: git does
  not track them.
- **A per-agent field for how to start a skill.** Rejected: an adapters spec
  change without real-session evidence.
- **Always print `/kickoff`.** Rejected: wrong on agents without slash commands.

## Related

- [ADR 0021](0021-bundles-are-subscriptions.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md),
  [ADR 0038](0038-resolve-apart-from-install.md),
  [ADR 0068](0068-what-adopt-detects-asks-and-writes.md)
- [CLI](../spec/cli.md#init),
  [User journeys](../product/user-journeys.md#start-a-new-project),
  [Project layer](../spec/project-layer.md#the-facts-file),
  [Kickoff](../product/kickoff.md)
