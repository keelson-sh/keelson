# keelson: product requirements

keelson is an MIT-licensed npm CLI (`npx @keelson-sh/keelson`). It installs and
updates files and writes agent entry files. It makes no LLM API calls. The CLI
lives in `github.com/keelson-sh/keelson`, and the official packs live in a
separate public repository, `github.com/keelson-sh/keelson-catalog`, which the
CLI treats as one git source among others
([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)).

keelson does two jobs:

- **Pack distribution**, the core of v1
  ([ADR 0005](../adr/0005-pack-distribution-first.md)). Versioned packs of
  skills, rules, hooks, MCP config and checks are copied into each repository
  and committed, with a lockfile. Installed files are read-only. What is
  specific to the repository lives in a separate project layer.
- **Kickoff.** A skill that keelson installs, run by the user's own agent on the
  user's own model and subscription. It interviews the user before any code
  exists and leaves the result in the repository
  ([ADR 0003](../adr/0003-kickoff-runs-in-the-users-agent.md)).

Terms used here are defined in [concepts](../spec/concepts.md).

## Problem

### Sharing agent setup across repositories

Teams work on many repositories in parallel, with several AI coding agents. Each
repository carries its own agent skills and rules. The two obvious ways to share
them both fail:

- **Shared skills in one person's own agent setup.** Teammates do not get them.
- **A copy in every repository.** Every change to a skill has to be made by hand
  in each repository, and the copies drift apart. Improvements move between
  repositories as one-time manual adaptations, not as a synchronization.

Repositories differ in stack, commands, issue tracker and writing language, but
they share a lot. The shared part has to be kept apart from the part that
belongs to one repository, or it cannot be updated in one place.

### Building the wrong thing

Most people who start a project with an AI agent describe something other than
what they want, and the agent builds what was described. The line between AI
slop and an engineered codebase starts before any code exists: someone has to
find out what the user means, as a good product manager does. After that, the
repository's agent setup has to stay engineered and current instead of decaying.

### Why existing tools do not cover it

Most parts of keelson exist elsewhere: installing skills from git with a
lockfile, one source feeding many agents, catalogs and bundles, asking before
building. No tool combines them for a team that uses several agents across
several repositories, and none separates a skill's generic text from one
project's specifics. See [positioning](positioning.md).

## Users

keelson adapts to the person using it. The same tool serves an engineer adopting
an existing monorepo and a first-time builder describing an idea.

| Persona                         | Who they are                                                                                                                                                                                   | What they need from keelson                                                                      | v1 focus                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| **Multi-repo engineering team** | Engineers working across many repositories, Windows included, using several agents daily (Claude Code, Codex CLI, Cursor, GitHub Copilot, OpenCode). Several teams may consume the same packs. | One place to change a shared skill; updates as reviewable diffs; teammates who need no setup.    | Primary. v1 is shaped around this persona and proven on real repositories ([ADR 0010](../adr/0010-v1-scope.md)). |
| **Other multi-agent teams**     | Any team with the same shape of problem: several repositories and several agents.                                                                                                              | The same as above.                                                                               | Can use keelson from the first public release. v1 is not shaped around them.                                     |
| **First-time builder**          | A person starting a new project who cannot yet say what they want, often not an engineer.                                                                                                      | An interview that finds out what they mean, in plain language, and a project scaffolded from it. | Served through kickoff only. v1 is not done until one such person has been watched going through it.             |
| **Pack maintainer**             | Someone who writes and releases packs, in the official catalog or in a team's own source.                                                                                                      | A format, a validator and a release command.                                                     | Supported by `validate` and `release`. A contribution process for the official catalog is not in v1.             |

### Who should use something else

- A team that uses a single agent is better served by that agent's plugin
  marketplace.
- A repository that needs only a few third-party skills is already served by the
  skills CLI.

[Positioning](positioning.md#when-to-use-something-else) covers both.

## Goals

1. A shared skill is changed in one place, and each repository picks the change
   up with one command, as one reviewable diff.
2. Teammates get everything through git, with no setup, on every machine the
   team uses, Windows included.
3. Shared content never states one project's stack, commands or tracker. Those
   facts live in the project layer, and skills read them from there
   ([ADR 0009](../adr/0009-skills-read-facts-at-run-time.md)).
4. Every known agent is supported. Claude Code, Codex CLI and Kimi Code are run
   in real sessions, every other known agent is supported from its
   documentation, and keelson says which is which
   ([ADR 0013](../adr/0013-all-agents-in-two-tiers.md),
   [ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).
5. Content in the official catalog meets a published quality bar that CI checks.
6. A new project can start from a kickoff interview and end with its brief,
   decisions and glossary written in the repository and the project scaffolded.
   Kickoff then offers one optional further step, a first backlog
   ([ADR 0026](../adr/0026-first-backlog-is-optional.md)).

## Non-goals

### By design

These hold for every version.

- **No LLM calls from the CLI.** The interview runs in the user's own agent
  ([ADR 0003](../adr/0003-kickoff-runs-in-the-users-agent.md)).
- **No starter templates.** Scaffolding runs each stack's official generator and
  then applies pack conventions
  ([ADR 0004](../adr/0004-official-generators-for-scaffolding.md)).
- **No method to work inside.** After kickoff there are no phases, personas or
  commands the team must adopt.
- **No override layers.** Installed files are read-only. What differs per
  project goes in the project layer, and changing a skill's wording means
  forking it ([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)).
- **No competing with single-purpose tools on their own ground.** keelson is not
  a better scaffolder, spec method or per-agent marketplace.
- **Nothing written outside the repository.** keelson installs nothing into the
  user's home directory or an agent's global config. Everything it installs is
  in the repository and visible in git. A download uses a temporary folder that
  is deleted when the command ends.
- **No telemetry.** The CLI sends no usage data.
- **No keelson-run server.** Nothing needs a service run by the keelson project.
  Sources are git repositories, and the official catalog is one of them, hosted
  on GitHub.
- **No background process and no automatic updates.** Every change comes from a
  command someone ran and arrives as a diff.

### Not in v1

These are deferred, not rejected.

- A contribution process for the official catalog.
- Running and verifying agents that no one on the core team uses
  ([ADR 0013](../adr/0013-all-agents-in-two-tiers.md)).
- Polished onboarding documentation.
- Behavior evals. Static checks come first, and evals are added later for the
  most important measurable skills
  ([ADR 0030](../adr/0030-static-checks-now-evals-later.md)).
- Game-development packs.
- A symlink mode for adapter files
  ([ADR 0011](../adr/0011-generated-copies-not-symlinks.md)).

## Functional requirements

Each area links to the reference that specifies it.

### Packs and bundles

Spec: [pack format](../spec/pack-format.md).

- A pack is the unit of install and versioning: one skill, or a tight group that
  only works together, with its own rules, hooks, MCP config and checks
  ([ADR 0006](../adr/0006-small-packs-and-bundles.md)).
- A bundle is a named list of packs with no content of its own. Installing a
  bundle subscribes the repository to it, and a pack later added to the bundle
  is offered, never installed silently
  ([ADR 0021](../adr/0021-bundles-are-subscriptions.md)).
- A pack names other packs it requires or suggests
  ([ADR 0022](../adr/0022-dependencies-by-name.md)).
- Each pack has its own semantic version, published as one git tag per version
  ([ADR 0018](../adr/0018-per-pack-semver-and-tags.md)).

### Installation, lockfile and updates

Spec: [lockfile and updates](../spec/lockfile-and-updates.md).

- Pack files are copied into the repository and committed, pinned by a lockfile
  that records each pack's source, version, commit and content hash
  ([ADR 0001](../adr/0001-copy-packs-into-the-repo.md)).
- Files land in a flat layout at the paths agents read natively, under
  `.agents/` ([ADR 0007](../adr/0007-flat-native-layout.md)).
- Verify confirms that every pack-owned file and adapter file matches its locked
  hash. This is how read-only is enforced.
- Update shows a plan before writing. Minor and patch versions apply freely. A
  major version needs a yes.
- `outdated` reports the same plan without changing anything and exits non-zero
  when the repository is behind.
- A fork turns a pack into project-owned content and records its base
  ([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)).

### Project layer

Spec: [project layer](../spec/project-layer.md).

- Short facts (commands, stack, tracker, language) live in
  `.agents/project/facts.json`. Long facts are Markdown files the facts file
  points to.
- Skills name the facts they need, and the agent reads them at run time. A
  missing fact is asked for and written back, never guessed
  ([ADR 0009](../adr/0009-skills-read-facts-at-run-time.md)).
- A monorepo has one install, with facts scoped by workspace path
  ([ADR 0020](../adr/0020-one-install-per-monorepo.md)).
- A repository's own skills, rules, hooks, checks and MCP entries are
  first-class. keelson never overwrites them or pins them to a hash
  ([ADR 0014](../adr/0014-team-content-is-project-owned.md)).

### Agents

Spec: [adapters](../spec/adapters.md).

- keelson keeps its own adapter layer: declarative per-agent data and one
  generic writer ([ADR 0008](../adr/0008-own-adapter-layer.md)).
- Adapter files are generated copies, not symlinks
  ([ADR 0011](../adr/0011-generated-copies-not-symlinks.md)).
- No agent loads a skill twice
  ([ADR 0012](../adr/0012-no-skill-loaded-twice.md)).
- After add, update and sync, keelson reports per agent which parts of the
  installed packs that agent cannot use. Nothing is skipped silently.
- Hooks are written against canonical event names and translated per agent by a
  committed runner ([ADR 0024](../adr/0024-canonical-hook-events.md)).

### Sources and trust

Spec: [sources and trust](../spec/sources-and-trust.md).

- Packs come from the curated official catalog and from git sources a user adds,
  public or private
  ([ADR 0016](../adr/0016-curated-catalog-plus-git-sources.md)).
- In v1, hooks, MCP config and checks come only from the official catalog. Other
  sources supply skills and rules
  ([ADR 0017](../adr/0017-executable-content-official-only.md)).
- A script inside a skill from a non-official source needs consent before it
  runs.
- MCP servers that need a package are installed as project dev dependencies
  ([ADR 0029](../adr/0029-mcp-packages-as-dev-dependencies.md)).

### Quality bar

Spec: [validator](../spec/validator.md). Catalog content:
[catalog](../catalog.md).

- The validator runs static checks on pack content, with no model and no network
  call, in a source's CI and when a pack from a non-official source is
  installed.
- Checks are dependency-free Node scripts run by the committed runner
  ([ADR 0023](../adr/0023-checks-are-node-scripts.md)).
- Third-party skills enter the official catalog only when adapted to the quality
  bar, with credits and licenses kept
  ([ADR 0027](../adr/0027-adapt-third-party-skills.md)).

### Kickoff

Product description: [kickoff](kickoff.md).

- `init` installs the core bundle, which contains the kickoff skill, and prints
  how to start it.
- The interview writes the project brief, decision log, glossary and facts file
  into the repository.
- Scaffolding runs the stack's official generator, then applies the conventions
  of the bundles that fit.
- The first backlog is a separate, optional pack.

### CLI

Spec: [CLI](../spec/cli.md). Flows: [user journeys](user-journeys.md).

- Commands change the working tree and never commit.
- Any command that writes shows its plan first.
- Non-interactive runs take no decisions. They never accept a major version,
  install a newly offered bundle pack, give script consent or replace
  project-owned content.
- A command that fails leaves the repository as it found it.
- Teammates and CI need Node, not keelson. A committed runner verifies hashes
  and runs hooks and checks.
- Improvements to a pack go back upstream by fork, patch and release
  ([ADR 0025](../adr/0025-sending-improvements-upstream.md)).

## Success metrics

v1 is done when all of the following hold. The [roadmap](../roadmap.md) lists
the stages and tests behind each.

| #   | Criterion                                                                                                                                                                | Goal |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 1   | A small repository, a team repository and a large monorepo with per-workspace commands are adopted, and `verify` passes in their CI.                                     | 1, 3 |
| 2   | A teammate on Windows, with a default git install and no keelson, pulls and works.                                                                                       | 2    |
| 3   | The three verified-tier agents, Claude Code, Codex CLI and Kimi Code, pass the real-session checklist ([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)). | 4    |
| 4   | The git guard, as an official pack hook, blocks a destructive command on Claude Code and Codex CLI.                                                                      | 4    |
| 5   | A pack installs from a throwaway private repository.                                                                                                                     | 1    |
| 6   | A release in the catalog reaches a consuming repository through `update`, including one major version.                                                                   | 1    |
| 7   | A new shop website is built end to end through `init`.                                                                                                                   | 6    |
| 8   | One watched kickoff with a real non-technical person has been run, and the person confirmed the project brief.                                                           | 6    |
| 9   | Every other known agent has at least a seeded row, and keelson states each row's state.                                                                                  | 4    |

Goal 5, the quality bar, is met by the catalog's CI passing for every launch
pack (see [roadmap](../roadmap.md)).
