# Roadmap

This page covers how v1 is built, when it is done, and the tests that prove it.
All nine stages are built, and keelson is published to npm. Stages 6, 8 and 9
are not closed: each waits on a real run by the maintainer.

| Stage                               | Where it stands                                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1 to 3                              | Built.                                                                                                                              |
| 4. Adapters for the first agents    | Closed: the real-session checklist passed on Claude Code, Codex CLI and Kimi Code.                                                  |
| 5. Hooks and checks                 | Closed.                                                                                                                             |
| 6. Project layer, adopt and forks   | Built. Closes when the maintainer's real runs pass on three real repositories, with `verify` in their CI and a teammate on Windows. |
| 7. The catalog                      | Closed.                                                                                                                             |
| 8. Kickoff                          | Built. Closes when the maintainer's own run, the shop website and the watched kickoff pass.                                         |
| 9. All known agents, and publishing | Built: 0.1.0 is published and works through `npx` on a clean Linux machine. Closes when the clean Windows run passes.               |

**Stage 4** closed with the real-session checklist passed on Claude Code and
Codex CLI ([ADR 0054](adr/0054-stage-4-closes-on-two-verified-agents.md)), and
Kimi Code passed it too
([ADR 0055](adr/0055-kimi-code-row-and-inherited-environment.md)).

**Stage 5** is closed. Tests show its done criteria as far as tests can:
`git-guard` blocks a destructive command through the hook line keelson writes
for each agent that maps the event, Claude Code, Codex CLI, Cursor's Agents
window and GitHub Copilot, and every fail-open case has a test. Items 5 to 7 of
the real-session checklist ([adapters](spec/adapters.md#real-session-results))
ran on Claude Code and Codex CLI: the git guard blocked `git reset --hard` on
both, and on Claude Code it also blocked `git push --force` and the edit
feedback reached the agent. On Codex the model declined the forced push after
the first block, and its sandbox keeps `.agents/` read-only, so the edit hook is
not reached. In a session started in a subfolder, Claude Code loads no project
hooks and Codex's relative line does not start, so neither blocks there. Kimi
Code has no project hooks, so `git-guard` does not protect its users; Cursor's
terminal UI and OpenCode map no hook event yet.

**Stage 6** is built: the facts file and the install-time facts check, `adopt`
with its detection, suggestions and packs, the sync of project-owned MCP
entries, hooks and checks, the runner's `sync`, and forks with `repair`. Tests
show its done criteria as far as tests can (`test/stage-6.test.ts`): a small
repo, a team repo and a monorepo with per-workspace commands are adopted in that
order from a git source, nothing they had is lost or silently replaced,
keelson's and the runner's `verify` pass, and a clone with `core.autocrlf=true`
passes the runner's `verify`. Stage 6 closes when the maintainer's real runs
pass on three real repositories, with `verify` in their CI and a teammate on
Windows.

**Stage 7** is closed: the catalog is on GitHub with green CI and tagged
releases.

**Stage 8** is built: `init` and the four kickoff packs in `core`; tests show
its done criteria as far as they can (`test/stage-8.test.ts`), and it closes
when the maintainer's own run, the shop website and the watched kickoff pass.

**Stage 9** is built: the seeded rows for every other known agent and the notice
crediting their lists are in, and tests show its first done criterion
(`test/stage-9.test.ts`,
[ADR 0080](adr/0080-seeded-rows-where-their-data-comes-from.md)); the README is
written, how the CLI is published and under which name is decided
([ADR 0081](adr/0081-publishing-the-cli.md),
[ADR 0087](adr/0087-the-scoped-package-name.md)), and the scope `@keelson-sh` is
reserved; 0.1.0 is published and works through `npx` on a clean Linux machine,
and the clean Windows run is not done.

The scope of v1 is set in [ADR 0010](adr/0010-v1-scope.md); what is out of scope
is listed in the [PRD](product/prd.md).

In this page, "the verified agents" means Claude Code, Codex CLI and Kimi Code,
the agents in the verified tier: the agents keelson is tested on in real
sessions, for v1 and every later stage
([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)). Cursor, GitHub
Copilot and OpenCode keep `checked` rows written from their documentation, and
keelson writes for them, but they are not tested in real sessions and v1 does
not wait on them.

## Build stages

Each stage ends in something that can be checked, and leaves a tool that works
as far as it goes.

| Stage                               | Scope                                                                                                                                                                                                                                                                                                                                    | Done when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Formats and validator            | The schemas for the manifest, bundle, keelson file, lockfile and facts file. The content hash. `validate`. A small fixture source kept in the CLI repository ([ADR 0015](adr/0015-separate-cli-and-catalog-repos.md)).                                                                                                                   | The validator passes and fails fixture packs as expected. The hash reproduces the skills CLI's published test vectors ([lockfile and updates](spec/lockfile-and-updates.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2. Install, lock, verify            | `add`, `remove`, `list` and `why` from a local folder into `.agents/`. `source add`, `remove` and `list` with local folders ([ADR 0038](adr/0038-resolve-apart-from-install.md)). The lockfile. The runner with `verify`.                                                                                                                | A fixture pack installs. An edited pack file fails `verify`. The same repository checked out with CRLF line endings still passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 3. Git sources and update           | Listing tags, fetching, `update`, `outdated`, the major-version gate, bundles as subscriptions, `requires` and `suggests`, `release`.                                                                                                                                                                                                    | A test source with two versions of a pack and one major bump works end to end. A moved tag is caught. A pack installs from a throwaway private repository.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 4. Adapters for the first agents    | The agent table, the generic writer, the second skills folder, the entry block and pointers, native rule copies, MCP config, `sync`, the agent report. Sync covers project-owned skills and rules as well as pack-owned ones ([ADR 0049](adr/0049-project-owned-skills-and-rules-in-stage-4.md)).                                        | Fixtures pass for each agent. The real-session checklist for skills, rules and MCP passes on the agents a maintainer can run: Claude Code and Codex CLI. Kimi Code passed it too ([ADR 0054](adr/0054-stage-4-closes-on-two-verified-agents.md), [ADR 0055](adr/0055-kimi-code-row-and-inherited-environment.md), [adapters](spec/adapters.md#real-session-results)). Cursor, GitHub Copilot and OpenCode are not tested in real sessions ([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 5. Hooks and checks                 | The runner's `hook` and `checks`. The two canonical events mapped for the agents of stage 4. The `git-guard` and `read-only-guard` packs.                                                                                                                                                                                                | The git guard blocks a destructive command on Claude Code and Codex ([ADR 0024](adr/0024-canonical-hook-events.md), [ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)). Every fail-open case has a test. A machine without Node, or with a Node older than the runner's floor, skips cleanly. Closed; the packs are in a local catalog folder until stage 7 ([ADR 0063](adr/0063-guard-packs-local-catalog-and-lose-work-set.md)). Tests show the git guard through every mapped agent's hook line; in real sessions it blocked `git reset --hard` on Claude Code and Codex, and on Claude Code also `git push --force`, with the edit feedback reaching the agent ([adapters](spec/adapters.md#real-session-results)). Kimi Code has no project hooks, and its real sessions cover skills, rules and MCP.                                                                                                                                                                                                                                                                                                                    |
| 6. Project layer, adopt and forks   | The facts file and the install-time facts check. `adopt` with its detection. Sync of project-owned MCP entries, hooks and checks, and the runner's `sync`. `fork`, `fork diff`, `fork upstream`, `repair`.                                                                                                                               | A small repo, a team repo and a large monorepo with per-workspace commands ([ADR 0020](adr/0020-one-install-per-monorepo.md)) are adopted, in that order ([adopting existing repositories](#adopting-existing-repositories)). A teammate on Windows pulls and works. Built; tests show this as far as they can, and the stage waits on the maintainer's real runs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 7. The catalog                      | The `keelson-catalog` repository with its CI: validator, version rules, automatic tags. The [launch packs](catalog.md#launch-set), adapted, with origins and license texts.                                                                                                                                                              | The catalog's CI is green. Every launch pack installs into a fixture repository. The context cost of each bundle is printed. The catalog repository is on GitHub with its rulesets and CI, and holds the stage's launch packs, all but the four stage 8 packs ([catalog](catalog.md#launch-set)). Each pull request validates the catalog, checks the version rules, installs each bundle from the checkout and prints its context cost ([ADR 0075](adr/0075-catalog-install-test-in-two-steps.md)). Closed: on the default branch the CI is green, the release job tagged the 17 packs and 5 bundles at 1.0.0 through its deploy key (renumbered to 0.1.0 on 2026-12-21, [ADR 0097](adr/0097-versions-below-1-0-0.md)), and every bundle installed from the official URL, hooks and MCP entries included, with verify passing. The passive context cost per bundle was then about 0 tokens for `backend`, 640 for `core`, 700 for `software-engineering`, 240 for `web-frontend` and 220 for `websites-marketing`; `backend` and `web-frontend` are now `python-django` and `typescript-react` ([ADR 0098](adr/0098-stack-bundles.md)). |
| 8. Kickoff                          | `init`. The `kickoff`, `grilling`, `first-backlog` and `discover` packs.                                                                                                                                                                                                                                                                 | A maintainer's own run passes. The [shop website](#shop-website-end-to-end) is built. The [watched kickoff](#watched-kickoff-with-a-non-technical-person) passes. Built; `init` installs the `core` bundle, which holds the `kickoff`, `grilling`, `first-backlog` and `discover` packs ([ADR 0077](adr/0077-what-init-checks-asks-and-writes.md)). Tests show this as far as they can (`test/stage-8.test.ts`): for each verified agent, `init` in an empty folder installs `kickoff` and `grilling` through the bundle, the kickoff skill and its phase files land in a skills folder the agent reads, the kickoff line names the agent, and `verify` passes. The stage waits on the maintainer's own run, the shop website and the watched kickoff.                                                                                                                                                                                                                                                                                                                                                                                   |
| 9. All known agents, and publishing | Seeded rows for every other known agent, with the notice crediting the three source lists. A README that says who keelson is the wrong tool for ([positioning](product/positioning.md)). The organization scope `@keelson-sh` reserved and the CLI published as `@keelson-sh/keelson` ([ADR 0087](adr/0087-the-scoped-package-name.md)). | Fixtures for skills and the entry pointer pass on every seeded row. `npx @keelson-sh/keelson` from the registry works on a clean Linux machine and a clean Windows machine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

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
3. The three verified agents, Claude Code, Codex CLI and Kimi Code, pass the
   real-session checklist ([ADR 0013](adr/0013-all-agents-in-two-tiers.md),
   [ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)). Kimi Code has
   no project hooks, so items 5 to 7 do not apply to it.
4. The git guard, as an official pack hook, blocks on Claude Code and Codex CLI
   ([ADR 0024](adr/0024-canonical-hook-events.md),
   [ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)).
5. A pack installs from a throwaway private repository
   ([ADR 0015](adr/0015-separate-cli-and-catalog-repos.md)).
6. A release in the catalog reaches a consuming repository through `update`,
   including one major version
   ([ADR 0018](adr/0018-per-pack-semver-and-tags.md)).
7. The shop website is built end to end through `init`.
8. One watched kickoff with a real non-technical person has been run, and the
   person confirmed the project brief.
9. Every other known agent has at least a seeded row, and keelson states each
   row's state ([ADR 0013](adr/0013-all-agents-in-two-tiers.md)).

## Test plan

The tests below feed the done criteria. Journeys referred to are in
[user journeys](product/user-journeys.md).

### Shop website, end to end

A brand-new shop website created through `npx @keelson-sh/keelson init`.

- **Who.** A maintainer, acting as the user, in an empty folder, on one of the
  three verified agents.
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

Whether Copilot and Cursor load a skill twice is not a v1 done criterion. It
stays an open question ([Risks](risks.md), [adapters](spec/adapters.md)), since
those agents are not tested in real sessions
([ADR 0064](adr/0064-three-agents-tested-in-real-sessions.md)).

### Smaller tests

| Test                                                                                                                   | What it shows                                                                             | ADR                                                      |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| The real-session checklist on each of the three verified agents ([adapters](spec/adapters.md))                         | Adapters work in real sessions, not only in fixtures                                      | [0064](adr/0064-three-agents-tested-in-real-sessions.md) |
| The git guard blocks a destructive command on Claude Code and Codex CLI                                                | One hook works across agents through the runner                                           | [0024](adr/0024-canonical-hook-events.md)                |
| A pack installed from a throwaway private repository                                                                   | The private-source path works without an existing user                                    | [0015](adr/0015-separate-cli-and-catalog-repos.md)       |
| A new version released in the catalog and picked up by `update` in a consuming repository, including one major version | The full publish, tag, fetch, plan, diff cycle, and the ask-before-major gate             | [0018](adr/0018-per-pack-semver-and-tags.md)             |
| A clone on Windows with default git settings                                                                           | Line endings do not break hashes; hooks and checks run under `node`; no symlink is needed | [0011](adr/0011-generated-copies-not-symlinks.md)        |
| A machine without Node, and one with a Node older than the runner's floor                                              | Hooks skip with one line and nothing blocks                                               | [0031](adr/0031-node-version-policy.md)                  |
