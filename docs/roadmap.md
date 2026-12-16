# Roadmap

This page covers how v1 is built, when it is done, and the tests that prove it.
Stages 1 to 5 are built. Stage 4 closed with the real-session checklist passed
on Claude Code and Codex CLI; Cursor, GitHub Copilot and OpenCode, and the
duplicate-skill observation, still have to pass before v1 is done
([ADR 0054](adr/0054-stage-4-closes-on-two-verified-agents.md)). Stage 5 is
built and not yet closed. Tests show its done criteria as far as tests can:
`git-guard` blocks a destructive command through the hook line keelson writes
for each agent that maps the event, Claude Code, Codex CLI, Cursor's Agents
window and GitHub Copilot, and every fail-open case has a test. It closes when
items 5 to 8 of the real-session checklist have run on the five verified agents
([adapters](spec/adapters.md#real-session-results)), which is pending; Cursor's
terminal UI and OpenCode map no hook event yet. The later stages are not built.
The scope of v1 is set in [ADR 0010](adr/0010-v1-scope.md); what is out of scope
is listed in the [PRD](product/prd.md).

In this page, "the five verified agents" means Claude Code, Codex CLI, Cursor,
GitHub Copilot and OpenCode, the agents in the verified tier
([ADR 0013](adr/0013-all-agents-in-two-tiers.md)).

## Build stages

Each stage ends in something that can be checked, and leaves a tool that works
as far as it goes.

| Stage                                    | Scope                                                                                                                                                                                                                                                                                             | Done when                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Formats and validator                 | The schemas for the manifest, bundle, keelson file, lockfile and facts file. The content hash. `validate`. A small fixture source kept in the CLI repository ([ADR 0015](adr/0015-separate-cli-and-catalog-repos.md)).                                                                            | The validator passes and fails fixture packs as expected. The hash reproduces the skills CLI's published test vectors ([lockfile and updates](spec/lockfile-and-updates.md)).                                                                                                                                                                                                                                                                                            |
| 2. Install, lock, verify                 | `add`, `remove`, `list` and `why` from a local folder into `.agents/`. `source add`, `remove` and `list` with local folders ([ADR 0038](adr/0038-resolve-apart-from-install.md)). The lockfile. The runner with `verify`.                                                                         | A fixture pack installs. An edited pack file fails `verify`. The same repository checked out with CRLF line endings still passes.                                                                                                                                                                                                                                                                                                                                        |
| 3. Git sources and update                | Listing tags, fetching, `update`, `outdated`, the major-version gate, bundles as subscriptions, `requires` and `suggests`, `release`.                                                                                                                                                             | A test source with two versions of a pack and one major bump works end to end. A moved tag is caught. A pack installs from a throwaway private repository.                                                                                                                                                                                                                                                                                                               |
| 4. Adapters for the five verified agents | The agent table, the generic writer, the second skills folder, the entry block and pointers, native rule copies, MCP config, `sync`, the agent report. Sync covers project-owned skills and rules as well as pack-owned ones ([ADR 0049](adr/0049-project-owned-skills-and-rules-in-stage-4.md)). | Fixtures pass for each agent. The real-session checklist for skills, rules and MCP passes on the agents a maintainer can run: Claude Code and Codex CLI. The other three, and the duplicate-skill observation, wait for v1 ([ADR 0054](adr/0054-stage-4-closes-on-two-verified-agents.md), [adapters](spec/adapters.md#real-session-results)).                                                                                                                           |
| 5. Hooks and checks                      | The runner's `hook` and `checks`. The two canonical events mapped for the five agents. The `git-guard` and `read-only-guard` packs.                                                                                                                                                               | The git guard blocks a destructive command on all five agents ([ADR 0024](adr/0024-canonical-hook-events.md)). Every fail-open case has a test. A machine without Node, or with a Node older than the runner's floor, skips cleanly. Built; the packs are in a local catalog folder until stage 7 ([ADR 0063](adr/0063-guard-packs-local-catalog-and-lose-work-set.md)). Tests show the git guard through every mapped agent's hook line; the real sessions are pending. |
| 6. Project layer, adopt and forks        | The facts file and the install-time facts check. `adopt` with its detection. Sync of project-owned MCP entries, hooks and checks, and the runner's `sync`. `fork`, `fork diff`, `fork upstream`, `repair`.                                                                                        | A small repo, a team repo and a large monorepo with per-workspace commands ([ADR 0020](adr/0020-one-install-per-monorepo.md)) are adopted, in that order ([adopting existing repositories](#adopting-existing-repositories)). A teammate on Windows pulls and works.                                                                                                                                                                                                     |
| 7. The catalog                           | The `keelson-catalog` repository with its CI: validator, version rules, automatic tags. The [launch packs](catalog.md#launch-set), adapted, with origins and license texts.                                                                                                                       | The catalog's CI is green. Every launch pack installs into a fixture repository. The context cost of each bundle is printed.                                                                                                                                                                                                                                                                                                                                             |
| 8. Kickoff                               | `init`. The `kickoff`, `grilling`, `first-backlog` and `discover` packs.                                                                                                                                                                                                                          | A maintainer's own run passes. The [shop website](#shop-website-end-to-end) is built. The [watched kickoff](#watched-kickoff-with-a-non-technical-person) passes.                                                                                                                                                                                                                                                                                                        |
| 9. All known agents, and publishing      | Seeded rows for every other known agent, with the notice crediting the three source lists. A README that says who keelson is the wrong tool for ([positioning](product/positioning.md)). The npm name `keelson` and an organization scope re-checked and reserved, then the first publish.        | Fixtures for skills and the entry pointer pass on every seeded row. `npx keelson` from the registry works on a clean Linux machine and a clean Windows machine.                                                                                                                                                                                                                                                                                                          |

Ordering:

- Stage 4 comes before stage 5, because hooks are written through the adapter
  writer.
- Stage 7 can start as soon as stage 1 exists, since adapting packs needs only
  the validator. It runs alongside stages 2 to 6.

The minimum versions of git and Node on Windows, macOS and Linux are fixed by
tests during the build. The current floors are Node 24 for the CLI and Node 22
for the runner and pack scripts. Each moves up when its Node line reaches
end-of-life ([ADR 0031](adr/0031-node-version-policy.md), [CLI](spec/cli.md)).

## v1 done criteria

v1 is done when all of these hold ([ADR 0010](adr/0010-v1-scope.md)):

1. Existing repositories run on keelson: a small repo, a team repo and a large
   monorepo with per-workspace commands are adopted, and `verify` passes in
   their CI ([ADR 0020](adr/0020-one-install-per-monorepo.md)).
2. It works on Windows, for a teammate with a default git install and no keelson
   ([ADR 0011](adr/0011-generated-copies-not-symlinks.md)).
3. The five verified agents pass the real-session checklist
   ([ADR 0013](adr/0013-all-agents-in-two-tiers.md)).
4. The git guard, as an official pack hook, blocks on all five agents
   ([ADR 0024](adr/0024-canonical-hook-events.md)).
5. The duplicate-skill question for Copilot and Cursor is answered. If either
   loads a skill twice, a fix is in place
   ([ADR 0012](adr/0012-no-skill-loaded-twice.md)).
6. A pack installs from a throwaway private repository
   ([ADR 0015](adr/0015-separate-cli-and-catalog-repos.md)).
7. A release in the catalog reaches a consuming repository through `update`,
   including one major version
   ([ADR 0018](adr/0018-per-pack-semver-and-tags.md)).
8. The shop website is built end to end through `init`.
9. One watched kickoff with a real non-technical person has been run, and the
   person confirmed the project brief.
10. Every other known agent has at least a seeded row, and keelson states each
    row's state ([ADR 0013](adr/0013-all-agents-in-two-tiers.md)).

## Test plan

The tests below feed the done criteria. Journeys referred to are in
[user journeys](product/user-journeys.md).

### Shop website, end to end

A brand-new shop website created through `npx keelson init`.

- **Who.** A maintainer, acting as the user, in an empty folder, on one of the
  five verified agents.
- **What happens.** The new-project journey in full: `init`, the kickoff
  interview at full depth, the project brief and decisions written, the official
  generator run, bundles added, conventions applied, the optional backlog, and a
  first commit.
- **Recorded.** The transcript; every point where the user had to step outside
  the flow to make it work; how long each phase took; and the repository as it
  stood at the end.
- **Passes when:** the project's dev command runs; `verify` and the checks pass
  in CI; the project brief says what the user meant; and nothing that keelson is
  supposed to handle was installed or configured by hand.

### Watched kickoff with a non-technical person

A maintainer's own run cannot show whether kickoff works for the person it is
for ([ADR 0010](adr/0010-v1-scope.md)).

- **Who.** One non-technical person, chosen by the maintainers: someone who has
  not built software and has an idea of their own they want built. Not an
  engineer, and not someone who has followed keelson's design. The agent is
  chosen at test time.
- **Setup.** A maintainer prepares the machine and runs `init`. The person does
  the interview themselves, in plain mode, in their own language. The maintainer
  watches and does not help, except to unblock a technical failure.
- **Recorded.** Every question the person did not understand; every place they
  answered with something other than what they meant; every time the maintainer
  stepped in, and why; whether the mocks changed what they asked for; how long
  it took and where they tired; the agent and model used.
- **Afterwards.** The person reads the project brief, on a later day if
  possible, and says whether it describes what they want.
- **Passes when:** the person confirms the project brief; the scaffold runs; and
  the maintainer stepped in only for technical failures, not to explain a
  question.
- **Limits.** One person, on one agent and one model. It shows whether kickoff
  can work, not how often it does.

### Adopting existing repositories

The adopt journey, on repositories that already exist, from simplest to hardest:

1. **A small repo.**
2. **A team repo.**
3. **A large monorepo with per-workspace commands**
   ([ADR 0020](adr/0020-one-install-per-monorepo.md)). This is the hardest case:
   many existing skills of mixed origin, an existing `skills-lock.json`
   ([ADR 0027](adr/0027-adapt-third-party-skills.md)), symlinks where keelson
   needs real files ([ADR 0011](adr/0011-generated-copies-not-symlinks.md)), its
   own validation tooling, and teammates on Windows.

**Passes when,** for each repository:

- `adopt` proposes facts that only need confirming;
- nothing the repository already had is lost or silently replaced;
- `verify` passes in CI;
- a teammate on Windows, with a default Git for Windows install and no keelson,
  pulls and finds their agent working as before.

If the monorepo already has skills in both the Copilot and Cursor folders, it is
also where the duplicate-skill question is answered by observation
([adapters](spec/adapters.md)).

### Smaller tests

| Test                                                                                                                   | What it shows                                                                             | ADR                                                |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------- |
| The real-session checklist on each of the five verified agents ([adapters](spec/adapters.md))                          | Adapters work in real sessions, not only in fixtures                                      | [0013](adr/0013-all-agents-in-two-tiers.md)        |
| The git guard blocks a destructive command on all five agents                                                          | One hook works across agents through the runner                                           | [0024](adr/0024-canonical-hook-events.md)          |
| A pack installed from a throwaway private repository                                                                   | The private-source path works without an existing user                                    | [0015](adr/0015-separate-cli-and-catalog-repos.md) |
| A new version released in the catalog and picked up by `update` in a consuming repository, including one major version | The full publish, tag, fetch, plan, diff cycle, and the ask-before-major gate             | [0018](adr/0018-per-pack-semver-and-tags.md)       |
| A clone on Windows with default git settings                                                                           | Line endings do not break hashes; hooks and checks run under `node`; no symlink is needed | [0011](adr/0011-generated-copies-not-symlinks.md)  |
| A machine without Node, and one with a Node older than the runner's floor                                              | Hooks skip with one line and nothing blocks                                               | [0031](adr/0031-node-version-policy.md)            |
