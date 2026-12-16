# Concepts

This page defines the terms used across the keelson docs. Each term has one
meaning, and every other page uses it in that meaning. Terms are ordered so that
each builds on the ones before it.

## How the pieces relate

```mermaid
flowchart LR
  subgraph S["Source (git repository)"]
    B["Bundle<br/>(list of packs)"]
    P["Pack<br/>manifest + skills, rules,<br/>hooks, MCP config, checks"]
    B -- names --> P
  end

  subgraph R["Repository that uses keelson"]
    KF["keelson file<br/>(what the repo wants)"]
    LF["Lockfile<br/>(what is installed)"]
    CF["Canonical folder .agents/<br/>pack-owned + project-owned content"]
    PL["Project layer<br/>facts file, long facts,<br/>project-owned content"]
    EF["Entry file AGENTS.md<br/>(keelson block)"]
    AF["Adapter files<br/>(per-agent copies and config)"]
    RU["Runner"]
  end

  AT["Agent table<br/>(one row per agent)"]
  AG["Agents"]

  P -- "add / update (version tag)" --> CF
  B -- "subscription" --> KF
  KF --> LF
  CF -- "paths + hashes" --> LF
  AT -- "sync" --> AF
  CF -- "sync" --> AF
  CF -- "rule index" --> EF
  PL -- "facts read at run time" --> AG
  CF --> AG
  AF --> AG
  EF --> AG
  RU -- "verify against" --> LF
```

In words: a source publishes packs and bundles. keelson copies a pack's files
into the repository's canonical folder and records them in the lockfile. Skills
in a pack read the project layer for anything specific to the repository. The
agent table tells keelson which adapter files each agent needs, and the runner
checks the whole result against the lockfile without keelson installed.

## What is published

**Pack.** The unit keelson installs and versions. A pack is small and
all-or-nothing: one skill, or a tight group of skills that only work together,
with the rules, hooks, MCP config and checks that belong to it. It has a
manifest and a semantic version.
([ADR 0006](../adr/0006-small-packs-and-bundles.md),
[ADR 0018](../adr/0018-per-pack-semver-and-tags.md))

**Manifest.** The `pack.json` file in a pack. It states the pack's name, version
and contents, the facts it needs, and the packs it requires or suggests.
Reference: [Pack format](pack-format.md#the-manifest).

**Bundle.** A named list of packs with no content of its own. Installing a
bundle subscribes the repository to it: when the bundle later gains a pack,
update offers that pack and installs it only if the user agrees.
([ADR 0006](../adr/0006-small-packs-and-bundles.md),
[ADR 0021](../adr/0021-bundles-are-subscriptions.md))

**Source.** A git repository that publishes packs and bundles. A repository adds
a source by its URL and gives it a short name. Reference:
[Sources and trust](sources-and-trust.md).

**Official catalog.** The source at `github.com/keelson-sh/keelson-catalog`. A
source is official only when its normalised URL matches the one built into the
CLI, so a fork or mirror of the catalog is not official. In v1 only the official
catalog may supply hooks, MCP config and checks. Other sources supply skills and
rules. ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md),
[ADR 0017](../adr/0017-executable-content-official-only.md))

**Namespace.** The source's short name in front of a pack's name, as in
`official/grilling`. It appears in the lockfile and in commands, never in a file
path. ([ADR 0007](../adr/0007-flat-native-layout.md))

**Version tag.** The git tag that publishes one version of one pack or bundle,
in the form `keelson/<pack>/v<version>`.
([ADR 0018](../adr/0018-per-pack-semver-and-tags.md))

**Requires, suggests.** The two ways a pack names another pack. A required pack
is installed with it and cannot be removed while it is needed. A suggested pack
is only offered. ([ADR 0022](../adr/0022-dependencies-by-name.md))

## What a pack contains

**Skill.** A folder holding a `SKILL.md` file in the Agent Skills format, which
an agent loads when a task calls for it. Each skill is `auto` (the agent may
load it on its own) or `manual` (it runs only when the user calls it).

**Rule.** Markdown guidance that applies whenever the agent works, or whenever
it works on files that match a pattern.

**Hook.** Code an agent runs when something happens, such as before it runs a
shell command or after it edits a file. A pack ships a hook as a Node module
written against keelson's own event names, and the runner translates for each
agent. ([ADR 0024](../adr/0024-canonical-hook-events.md))

**MCP config.** The description of an MCP server that agents start for the
repository.

**Check.** A Node script with no dependencies that enforces one rule in code and
fails when the rule is broken.
([ADR 0023](../adr/0023-checks-are-node-scripts.md))

**Convention.** Lint presets, formatter config, CI workflows and similar files
for a stack. The CLI does not install a convention. A skill tells the agent how
to apply it, and the files it touches belong to the project.
([ADR 0023](../adr/0023-checks-are-node-scripts.md))

## What is in a repository that uses keelson

**Canonical folder.** `.agents/`, where installed and project-owned content
lives at the paths agents already read, such as `.agents/skills/` and
`.agents/rules/`. ([ADR 0007](../adr/0007-flat-native-layout.md))

**Pack-owned.** Content that came from a pack. It is read-only, its hash is
pinned in the lockfile, and only keelson changes it.
([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md))

**Project-owned.** Content the repository's own team wrote, or a fork. keelson
never overwrites it and never pins it to a hash. Every content type a pack can
carry can also be project-owned.
([ADR 0014](../adr/0014-team-content-is-project-owned.md),
[ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md))

**Project layer.** The project-owned place for what is specific to this
repository: its commands, stack, tracker, writing language and domain terms.
Skills read it and never state such things themselves. Reference:
[Project layer](project-layer.md).
([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md),
[ADR 0009](../adr/0009-skills-read-facts-at-run-time.md))

**Fact.** One piece of project-specific information that a skill needs. A short
fact, such as a command or the tracker type, lives in the facts file. A long
fact, such as tracker conventions or the glossary, is a Markdown file.

**Facts file.** `.agents/project/facts.json`, the small machine-readable file of
short facts. In a monorepo it can hold a section per workspace path.
([ADR 0020](../adr/0020-one-install-per-monorepo.md))

**Entry file.** The file an agent reads at the start of every session. For most
agents this is `AGENTS.md` at the repository root. It is project-owned: keelson
writes only a marked block inside it, and for an agent that reads a different
file it writes a pointer to this one.
([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md))

**Adapter file.** A file keelson generates so that one particular agent finds
the installed content: a copy of the skills at the path that agent reads, a
pointer to the entry file, a native copy of a scoped rule, or hook and MCP
config in that agent's format. Adapter files are committed and hash-checked.
([ADR 0011](../adr/0011-generated-copies-not-symlinks.md))

**Runner.** `.agents/keelson/runner.mjs`, a single dependency-free Node file
that keelson commits into the repository. It runs checks and hooks and verifies
hashes, so teammates and CI need Node but not keelson.
([ADR 0023](../adr/0023-checks-are-node-scripts.md))

**keelson file.** `.agents/keelson/config.json`, the repository's own settings
for keelson: which agents, sources, bundles and packs it uses, and which packs
are pinned. It states intent. Reference:
[Lockfile and updates](lockfile-and-updates.md#the-keelson-file).

**Lockfile.** `.agents/keelson/lock.json`, the committed record of exactly what
is installed: for every pack its source, version, commit and content hash, and
for every installed path the pack that owns it. It states fact.
([ADR 0001](../adr/0001-copy-packs-into-the-repo.md))

## Agents

**Agent.** An AI coding tool that works in the repository, such as Claude Code,
Codex CLI or Cursor.

**Agent table.** keelson's data about each agent: the paths it reads, the
formats it expects, the content types it supports and its entry file. One
generic writer turns a row into adapter files, so supporting a new agent means a
new row and a fixture test. Reference: [Adapters](adapters.md).
([ADR 0008](../adr/0008-own-adapter-layer.md),
[ADR 0013](../adr/0013-all-agents-in-two-tiers.md))

**Verified tier.** The agents keelson is tested on in real sessions, for v1 and
every later stage: Claude Code, Codex CLI and Kimi Code
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).

**Written-from-docs tier.** Every other known agent. Its adapter is written from
documentation and fixture-tested, but has not been run in a real session.

**Row state.** The finer status of one row in the agent table: `verified`,
`checked` (read from the agent's own documentation) or `seeded` (copied from
another tool's table and not yet checked). The state decides what keelson writes
for that agent. See [Adapters](adapters.md#row-states).

## What people do

**Kickoff.** Starting a new project with an interview, run by the user's own
agent using a skill that keelson installs. See [Kickoff](../product/kickoff.md).
([ADR 0003](../adr/0003-kickoff-runs-in-the-users-agent.md))

**Adopt.** Bringing an existing repository under keelson: detecting what can be
detected, asking for the rest, and installing packs.

**Update.** Moving installed packs to newer versions. Minor and patch versions
apply freely, and a major version asks first.

**Fork.** Turning an installed pack into project-owned content, in place, so
that it can be edited. keelson remembers what the fork came from.
([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md))

**Sync.** Regenerating the adapter files from the canonical content, for example
after someone adds a project-owned skill.
([ADR 0011](../adr/0011-generated-copies-not-symlinks.md))

**Verify.** Confirming that every pack-owned file and adapter file matches the
hash in the lockfile. This is how read-only is enforced. ("Check" is not used
for this, because it names a content type.)

**Validate.** Running the validator: static checks on a pack's own content, such
as description length, context budget and hard-coded stack names. It runs in a
source's CI and when a pack from a non-official source is installed. Reference:
[Validator](validator.md).
