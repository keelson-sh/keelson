# Positioning

keelson is mostly a new combination of existing mechanisms, not a new
mechanism. This page compares it with the closest tools, states what is
keelson's own, and says when another tool is the better choice.

## Tools compared

The facts below come from each project's README and at most two further pages,
as of 2026-12-15. Versions are the ones those pages describe.

| Tool                                 | Version      | What it is                                                                                                                                 |
| ------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| rulesync                             | v49.0.0      | CLI that generates per-agent config from one `.rulesync/` source and fetches rules and skills from remote sources                          |
| skills CLI (`npx skills`, skills.sh) | v1.11.0      | CLI that installs agent skills from git repositories into a project                                                                        |
| gstack                               | v1.111.7.0   | Skill collection with its own installer: a default core pack, opt-in packs, a CI-checked context-cost table and public evals               |
| Ruler                                | v0.3.46      | CLI that distributes rules in `.ruler/` to each agent's files                                                                              |
| Agent OS                             | v3.0         | Shell scripts that install per-stack coding standards into a project                                                                       |
| GitHub Spec-Kit                      | v1.5.0       | Python CLI for spec-driven development, with extensions, presets, bundles and catalogs                                                     |
| BMAD Method                          | v7.2.1       | Planning and delivery method made of agent skills, with optional modules                                                                   |
| GSD Core                             | v1.25.0      | Framework that runs work through a discuss, plan, execute, verify, ship loop. Formerly `gsd-build/get-shit-done`, now `open-gsd/gsd-core`. |
| Claude Code plugins and marketplaces | current docs | Versioned bundles of skills, hooks, MCP config, commands and subagents for one agent, listed in git-hosted catalogs                        |
| agent-rules-sync                     | v1.5.3       | Daemon that mirrors one person's agent config between agents on their machine                                                              |

Not covered in detail:

- **create-t3-app and Yeoman** are referenced only as a category: scaffolders
  that generate a project from templates they ship.
- **The Codex and Copilot CLI plugin marketplaces** are known only indirectly:
  BMAD's install instructions use `codex plugin marketplace add` and
  `copilot plugin marketplace add`.
- **Skill collections** (mattpocock/skills, pstack, Superpowers, and gstack's
  content) are content, not distribution. They are covered in the
  [catalog](../catalog.md).

## Distribution: capability matrix

"Not described" means the pages read do not cover it.

| Capability                                               | keelson                                            | rulesync                                                             | skills CLI                      | gstack                                                                       | Ruler                                                   | Agent OS                                                  | Claude Code plugins                                    |
| -------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------ |
| Content committed in the repository                      | Yes                                                | No, fetched into gitignored `.curated/` folders                      | Yes, in `.agents/skills/`       | No, installed in the home directory (a `--team` option exists, not assessed) | No, generated files kept out of git by default          | Copied into the project from a base in the home directory | No, per person, outside the repository                 |
| Agents served from one source                            | All known agents, in two tiers                     | About 85                                                             | Lists 79                        | Claude Code and Codex CLI fully; others documented separately                | About 32                                                | Not described                                             | One                                                    |
| Lockfile with content hashes                             | Yes                                                | Yes (commit and hash per item)                                       | Yes (commit and hash per skill) | Not described                                                                | No                                                      | None described                                            | Not described; a plugin source pins to a ref or commit |
| Version scheme                                           | Semver per pack; major versions ask first          | Branches, tags or commit SHAs; no semver ranges                      | Commit pins                     | One version for the whole repository                                         | None                                                    | None described                                            | One version per plugin                                 |
| Unit carries skills, rules, hooks, MCP config and checks | Yes                                                | No; refuses MCP servers, hooks and permissions from a source         | No; one skill per unit          | Skills and hooks in packs                                                    | Rules and MCP config; skills and subagents experimental | Standards only                                            | Yes, for one agent                                     |
| Local edits to installed content                         | Forbidden; fork to change                          | Local same-name file takes precedence; edits are restored on install | Reported                        | Not described                                                                | Not described                                           | Child profile overrides parent                            | Not described                                          |
| Project facts separated from generic content             | Yes, a project layer checked by the validator      | No                                                                   | No                              | No                                                                           | No                                                      | No, inheritance and overrides                             | Per-person `userConfig` values only                    |
| Quality bar for content                                  | Static validator in CI and on install; evals later | Not described                                                        | Not described                   | CI-checked context-cost table, public evals, cut list                        | Not described                                           | Not described                                             | Not described                                          |

## Where keelson differs

### From rulesync

rulesync is the closest in mechanism. It declares sources in `rulesync.jsonc`
(GitHub, any git remote, or an npm registry), fetches rules, skills, commands
and subagents, and records the resolved commit and a content hash per item in
`rulesync.lock`. It has a frozen mode, an update mode, and an `--outdated`
check with exit codes for CI. Private repositories work through the user's own
git credentials.

- **Where content lives.** rulesync gitignores fetched content, so every clone
  runs `rulesync install`, and a pack update shows in review as a changed
  commit SHA. keelson commits the files, so teammates need no step and the
  review diff is the content itself
  ([ADR 0001](../adr/0001-copy-packs-into-the-repo.md)).
- **Versions.** rulesync does not support semver ranges. keelson pins a semver
  version per pack and asks before a major version
  ([ADR 0018](../adr/0018-per-pack-semver-and-tags.md)).
- **Executable content.** rulesync refuses MCP servers, hooks and permissions
  from a source, because a remote source could then run commands on each
  developer's machine. keelson packs can carry hooks, MCP config and checks,
  and in v1 only the official catalog may supply them
  ([ADR 0017](../adr/0017-executable-content-official-only.md)).
- **Local changes.** In rulesync a local file with the same name takes
  precedence. In keelson installed files are read-only, and changing one means
  forking it
  ([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)).
- **Output.** rulesync writes a copy in each tool's own format and location.
  keelson writes the smallest set of folders the project's agents read, so
  that no agent finds a skill twice, and leaves the entry file to the project
  ([ADR 0012](../adr/0012-no-skill-loaded-twice.md)). It aims at the same list
  of agents, most of them supported from documentation rather than run
  ([ADR 0013](../adr/0013-all-agents-in-two-tiers.md)).

### From the skills CLI

The skills CLI is the closest in where files end up. It installs skills from
git repositories, URLs or local paths into `.agents/skills/<name>/`. Its
`skills-lock.json` stores a pinned commit and a content hash per skill,
computed by a documented algorithm with test vectors. `skills check` reports
upstream updates and local changes, `skills update` advances the pin, and
`skills install --frozen-lockfile` restores exactly what the lockfile records.
It supports GitHub, GitLab and plain git sources.

- **Unit.** Its unit is one skill, with no way described to ship rules, hooks,
  MCP config or checks alongside it, and no bundles. A keelson pack carries
  all of those ([ADR 0006](../adr/0006-small-packs-and-bundles.md)).
- **Versions.** It pins commits, with no semver and no major-version gate.
- **Local changes.** It reports them. keelson forbids them and offers one way
  out, the fork
  ([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)).
- **Catalog.** skills.sh is a public directory of published skills. keelson's
  default source is one curated catalog held to a stated quality bar
  ([ADR 0016](../adr/0016-curated-catalog-plus-git-sources.md)).

keelson's content hash reproduces the skills CLI's published test vectors, so
both tools agree on a skill's hash (see
[lockfile and updates](../spec/lockfile-and-updates.md)). Skills recorded in a
repository's `skills-lock.json` stay with the skills CLI; keelson leaves them
alone and only copies them during sync
([ADR 0027](../adr/0027-adapt-third-party-skills.md)).

### From gstack

gstack is the closest prior art for packs and for the quality bar. Its setup
installs a default core pack of ten skills and leaves the other 56 in opt-in
packs (`setup --pack design,release`). A user pays the session-start context
cost only for what they chose: about 2,200 tokens for the core against about
9,000 for all 66 skills. It publishes a per-skill context-cost table that a
script generates and CI checks. It runs its evals in public, wins and losses,
and keeps a cut list of skills it deleted because a plain prompt did as well
or better (two so far). Every remaining skill carries an evidence status, and
most are still marked untested.

- **Where it installs.** gstack is cloned into the user's home directory and
  links its skills and hooks into that person's agent config. Its default
  install commits nothing to a repository. keelson installs per repository, as
  committed files.
- **Which agents.** gstack fully supports Claude Code and Codex CLI. keelson
  packs are agent-neutral, with adapters per agent
  ([ADR 0008](../adr/0008-own-adapter-layer.md)).
- **Publishers.** gstack distributes its own skills, versioned as one
  repository. keelson has a catalog plus other sources, with a version per
  pack.

keelson adopts gstack's eval approach for later versions: a skill stays only
while it beats asking the agent plainly
([ADR 0030](../adr/0030-static-checks-now-evals-later.md)).

### From Ruler

Ruler concatenates the Markdown files in `.ruler/` into each agent's rules
file and propagates MCP config. Its skills and subagents support is marked
experimental. It has no fetching, lockfile or versions.

keelson's agent table is seeded from the rulesync, Ruler and skills CLI tables,
with attribution, and keelson keeps its own adapter layer
([ADR 0008](../adr/0008-own-adapter-layer.md)).

### From Agent OS

Agent OS keeps Markdown coding standards in named profiles under `~/agent-os/`
and copies a profile into a project on install. Profiles inherit from each
other, and a child's file replaces the parent's file of the same name. A
script copies standards refined in a project back into a profile, with
prompts for conflicts. Agent commands extract standards from an existing
codebase and ask spec-shaping questions in the agent's plan mode.

- **Inheritance leads to drift.** Because a project can override what it
  inherits, project and base diverge, and Agent OS needs a sync-back script
  with conflict handling. keelson's read-only packs plus a project layer avoid
  the override. The need behind the script is real: keelson's answer is fork,
  patch and release
  ([ADR 0025](../adr/0025-sending-improvements-upstream.md)).
- **Plan modes absorb planning.** In January 2026 Agent OS v3 retired its spec
  writing, task breakdown and orchestration, on the grounds that agents' plan
  modes now do them. The same pressure applies to kickoff's planning parts,
  which is why the first backlog is a separate, optional pack
  ([ADR 0026](../adr/0026-first-backlog-is-optional.md)).

### From Spec-Kit, BMAD and GSD Core

All three make an agent establish what is wanted before it writes code, on new
projects and existing codebases.

|            | Spec-Kit                                                                                                        | BMAD                                                                                              | GSD Core                                                                                                    | keelson kickoff                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Shape      | Three processes (spec-driven development, bug fixing, idea assessment), installed per agent with `specify init` | A method of agent skills: one agent clarifies, others plan, design and slice the work, one builds | Each phase driven through discuss, plan, execute, verify, ship, with heavy steps in fresh-context subagents | One interview skill, then scaffolding            |
| Scale      | Per process                                                                                                     | From a one-step fast lane to full planning, with coaching that adapts to the user                 | Separate entry commands for new and existing projects                                                       | Small or full depth; plain or technical audience |
| Overrides  | Presets and project-local overrides                                                                             | `_bmad/custom/` for project and personal overrides                                                | Not described                                                                                               | None; project layer instead                      |
| Afterwards | The team works inside the method                                                                                | The team works inside the method                                                                  | The team works inside the method                                                                            | Kickoff ends; the team works however it likes    |

The kickoff interview is the least novel part of keelson. Each of these tools
covers the same ground more thoroughly than one skill does. The difference is
what the team is left with: keelson's kickoff ends once the project brief, decisions,
glossary and optional backlog are written and the project is scaffolded. It
is in keelson because it shares the pack machinery and serves a user the pack
manager alone does not: someone who cannot yet specify what they want. See
[kickoff](kickoff.md).

Spec-Kit also overlaps on distribution. It has extensions, presets,
workflows, bundles, community and private catalogs, and an inventory command
that shows which layer supplies a file, but for its own component types
(commands, templates, workflows), not for general skills, rules and hooks.
BMAD installs modules through its own installer, the skills CLI, or native
plugin marketplaces, and ships an eval tool for skills.

### From native plugin marketplaces

A Claude Code plugin bundles skills with hooks, MCP config, commands and
subagents under one version, and can declare dependencies on other plugins. A
marketplace is a git repository, which may be private, that lists plugins. A
plugin source can be pinned to a ref or commit. Each teammate adds the
marketplace and installs the plugin, and the plugin serves that one agent.
Codex and Copilot CLI have marketplaces of the same shape. A plugin can also
declare `userConfig`, values Claude Code asks each user for when the plugin is
enabled: a per-person precedent for keeping a shared package generic and
supplying local values separately.

Marketplaces are per agent and per person, and the content lives outside the
repository. keelson puts the content in the repository once, for every agent.

### From scaffolders

create-t3-app and Yeoman generate a project from templates they ship. keelson
ships no templates. It runs each stack's official generator and applies pack
conventions on top, so it does not compete with them
([ADR 0004](../adr/0004-official-generators-for-scaffolding.md)).

## What is keelson's own

Already available elsewhere:

- Installing skills from git into a repository with a lockfile and content
  hashes (the skills CLI, and rulesync with the content gitignored).
- One source feeding many agents (rulesync, Ruler).
- Catalogs, bundles and private catalogs (Spec-Kit for its own component
  types, plugin marketplaces for one agent each).
- Asking before building, on new and existing repositories (BMAD, GSD Core,
  Spec-Kit, Agent OS).
- Bundling skills with hooks, MCP config, commands and subagents under one
  version (Claude Code plugins, for one agent).
- A small default set plus opt-in packs to control context cost, with a
  CI-checked cost table (gstack).
- Measuring whether a skill works and deleting the ones that do not (gstack's
  public evals and cut list; BMAD's eval tool).

Not found in any tool compared:

1. **A pack that works across agents and is committed in the repository.** A
   Claude Code plugin bundles the same content types under one version for
   one agent, installed per person. A keelson pack does the same bundling once
   for every supported agent, as committed files, with a semver version and a
   gate on major versions.
2. **Read-only as a rule.** Installed files cannot be edited in place, the
   lockfile hashes enforce it, and the only way to change one is to fork it.
3. **A project layer.** Shared content may not hard-code a stack, command or
   tracker, and a static check enforces that. Other tools handle project
   differences with override layers: Agent OS inheritance, Spec-Kit presets
   and project-local overrides, BMAD's `_bmad/custom/`.
4. **A quality bar for content that is agent-neutral and committed per
   repository.** gstack publishes a CI-checked context-cost table, public evals
   and a cut list, for skills installed per person and supported first on
   Claude Code and Codex CLI. keelson applies the same kind of bar to packs
   that work across agents and live in each repository, and runs its static
   checks on packs from other sources when they are installed.
5. **These four combined with a kickoff** for people who cannot yet specify
   what they want.

Each item is modest alone. What keelson offers is the combination, for a team
that uses several agents across several repositories.

## When to use something else

| Your situation                                                                               | Better choice                                                                                                                   |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Your team uses a single agent                                                                | That agent's plugin marketplace. It bundles skills, hooks and MCP config under one version and is the native way to share them. |
| A repository needs only a few third-party skills                                             | The skills CLI. It installs them with a lockfile and content hashes. keelson leaves those skills to it.                         |
| You want a structured method to work inside, with phases and commands                        | Spec-Kit, BMAD or GSD Core. Each covers planning and delivery more thoroughly than keelson's kickoff.                           |
| You want one source of rules regenerated for many agents, without committing fetched content | rulesync or Ruler.                                                                                                              |
| You want a project generated from a template                                                 | A scaffolder such as create-t3-app or Yeoman.                                                                                   |
| You want skills installed for yourself across all your projects, not per repository          | gstack's default install, or an agent's own marketplace. keelson installs nothing outside the repository.                       |

keelson fits when a team uses several agents across several repositories and
wants shared content updated in one place, committed, read-only, and kept
apart from each project's facts.
