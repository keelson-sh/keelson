# Architecture decision records

This folder holds keelson's architecture decision records (ADRs). Each ADR
records one significant decision about keelson's design: the problem, what
keelson does, the consequences, and the alternatives that were considered and
rejected. Product and spec docs state behavior and link here for the reasons.

ADRs are not rewritten when a decision changes. A new ADR records the new
decision, and the old one's status becomes `Superseded by ADR NNNN`.

## Proposing a new ADR

1. Copy the format of an existing ADR:

   ```
   # ADR NNNN: <Title>

   - **Status:** Proposed
   - **Date:** YYYY-MM-DD

   ## Context
   ## Decision
   ## Consequences
   ## Alternatives considered
   ## Related            (optional)
   ```

2. Use the next free number, zero-padded to four digits, and a short kebab-case
   slug: `0031-short-title.md`.
3. Keep the status `Proposed` while it is under discussion. Change it to
   `Accepted` when it is merged as a decision, and add it to the index below.
4. If it replaces an earlier decision, set the earlier ADR's status to
   `Superseded by ADR NNNN` and link both ways.

Write in the present tense about what keelson does. Record the reasons and the
rejected options, not who proposed what.

## Index

| ADR                                                                    | Title                                                                         | Status                           |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------- |
| [0001](0001-copy-packs-into-the-repo.md)                               | Copy pack files into the repository, pinned by a lockfile                     | Accepted                         |
| [0002](0002-read-only-packs-and-project-layer.md)                      | Installed pack files are read-only; project specifics live in a project layer | Accepted                         |
| [0003](0003-kickoff-runs-in-the-users-agent.md)                        | Kickoff runs inside the user's own agent; the CLI makes no model calls        | Accepted                         |
| [0004](0004-official-generators-for-scaffolding.md)                    | Scaffold with each stack's official generator                                 | Accepted                         |
| [0005](0005-pack-distribution-first.md)                                | Pack distribution is the core; kickoff is built on top                        | Accepted                         |
| [0006](0006-small-packs-and-bundles.md)                                | Small packs, grouped into bundles                                             | Accepted                         |
| [0007](0007-flat-native-layout.md)                                     | A flat layout at the paths agents read natively                               | Accepted                         |
| [0008](0008-own-adapter-layer.md)                                      | Own adapter layer, seeded from community agent tables                         | Accepted                         |
| [0009](0009-skills-read-facts-at-run-time.md)                          | Skills read project facts at run time                                         | Accepted                         |
| [0010](0010-v1-scope.md)                                               | v1 scope and done criteria, including a watched non-technical kickoff         | Accepted                         |
| [0011](0011-generated-copies-not-symlinks.md)                          | Generated copies instead of symlinks                                          | Accepted                         |
| [0012](0012-no-skill-loaded-twice.md)                                  | No agent loads a skill twice                                                  | Accepted                         |
| [0013](0013-all-agents-in-two-tiers.md)                                | Support all known agents, in verified and documented tiers                    | Accepted                         |
| [0014](0014-team-content-is-project-owned.md)                          | Team-specific content is project-owned, not a pack                            | Accepted                         |
| [0015](0015-separate-cli-and-catalog-repos.md)                         | Separate repositories for the CLI and the official catalog                    | Accepted                         |
| [0016](0016-curated-catalog-plus-git-sources.md)                       | A curated official catalog plus user-added git sources                        | Accepted                         |
| [0017](0017-executable-content-official-only.md)                       | Hooks, MCP config and checks only from the official catalog in v1             | Accepted                         |
| [0018](0018-per-pack-semver-and-tags.md)                               | Per-pack semantic versions, one git tag per pack version                      | Accepted                         |
| [0019](0019-fork-makes-a-pack-project-owned.md)                        | Forking a pack makes it project-owned                                         | Accepted                         |
| [0020](0020-one-install-per-monorepo.md)                               | One install per monorepo, with path-scoped facts                              | Accepted                         |
| [0021](0021-bundles-are-subscriptions.md)                              | Bundles are subscriptions, and update asks                                    | Accepted                         |
| [0022](0022-dependencies-by-name.md)                                   | Pack dependencies by name: requires and suggests                              | Accepted                         |
| [0023](0023-checks-are-node-scripts.md)                                | Checks are dependency-free Node scripts run by a committed runner             | Accepted                         |
| [0024](0024-canonical-hook-events.md)                                  | Canonical hook events, translated per agent by the runner                     | Accepted                         |
| [0025](0025-sending-improvements-upstream.md)                          | Sending improvements back: fork, patch, release                               | Accepted                         |
| [0026](0026-first-backlog-is-optional.md)                              | The first backlog is a separate, optional pack                                | Accepted                         |
| [0027](0027-adapt-third-party-skills.md)                               | Third-party skills are adapted to the bar, never mirrored                     | Superseded in part by 0076       |
| [0028](0028-write-rules-and-skills-fresh.md)                           | keelson's own rules and skills are written fresh                              | Accepted                         |
| [0029](0029-mcp-packages-as-dev-dependencies.md)                       | MCP servers that need a package are installed as project dev dependencies     | Accepted                         |
| [0030](0030-static-checks-now-evals-later.md)                          | Static checks now, behavior evals later                                       | Accepted                         |
| [0031](0031-node-version-policy.md)                                    | Node version floors follow Node's support schedule                            | Accepted                         |
| [0032](0032-build-and-test-foundations.md)                             | Build and test foundations for the CLI                                        | Accepted                         |
| [0033](0033-file-format-details.md)                                    | File format details for format 1                                              | Superseded in part by 0076       |
| [0034](0034-validator-rules.md)                                        | Validator rule ids and the details of its checks                              | Superseded in part by 0086       |
| [0035](0035-hash-inputs-consent-optional-facts.md)                     | Hash inputs, script consent in the lockfile, and optional short facts         | Accepted                         |
| [0036](0036-keelson-uses-its-own-layout.md)                            | keelson's own repository uses keelson's layout                                | Accepted                         |
| [0037](0037-no-terminal-runs-and-command-rule.md)                      | Writing commands without a terminal, and a rule for commands                  | Accepted                         |
| [0038](0038-resolve-apart-from-install.md)                             | Resolve apart from install, and local-folder sources first                    | Accepted                         |
| [0039](0039-install-layout.md)                                         | Install layout for upstream license files, and names they may not use         | Accepted                         |
| [0040](0040-name-collisions.md)                                        | Name collisions refuse the install until adopt settles the choice             | Superseded in part by 0067       |
| [0041](0041-keelsons-generated-files.md)                               | keelson's generated files                                                     | Accepted                         |
| [0042](0042-installed-path-names.md)                                   | Installed path names                                                          | Accepted                         |
| [0043](0043-remove-refuses-edited-files.md)                            | Remove refuses edited files                                                   | Accepted                         |
| [0044](0044-verify-below-the-node-floor.md)                            | Verify below the Node floor                                                   | Accepted                         |
| [0045](0045-required-packs-in-the-lockfile-and-packs.md)               | Required packs are recorded in the lockfile and added to `packs`              | Accepted                         |
| [0046](0046-add-on-an-installed-pack-and-unpinning.md)                 | Add on an installed pack, and unpinning                                       | Accepted                         |
| [0047](0047-remove-a-bundle.md)                                        | Removing a bundle removes the packs that came through it                      | Accepted                         |
| [0048](0048-release-from-a-source-repository.md)                       | Releasing from a source repository                                            | Accepted                         |
| [0049](0049-project-owned-skills-and-rules-in-stage-4.md)              | Stage 4's sync covers project-owned skills and rules                          | Accepted                         |
| [0050](0050-rule-copies-beside-terminal-ui.md)                         | No Claude Code rule copies beside Cursor's terminal UI                        | Accepted                         |
| [0051](0051-mcp-entries-in-the-lockfile.md)                            | A pack's MCP entries are recorded in the lockfile                             | Accepted                         |
| [0052](0052-keelson-runs-on-its-own-sync.md)                           | keelson's repository runs on keelson's own sync                               | Accepted                         |
| [0053](0053-cursor-name-and-agent-table-rows.md)                       | Cursor keeps its name, and the agent table's row format                       | Accepted                         |
| [0054](0054-stage-4-closes-on-two-verified-agents.md)                  | Stage 4 closes on two agents run in real sessions                             | Accepted                         |
| [0055](0055-kimi-code-row-and-inherited-environment.md)                | A Kimi Code row, and servers that inherit the agent's environment             | Accepted                         |
| [0056](0056-hooks-and-checks-in-the-lockfile.md)                       | A pack's hooks and checks are recorded in the lockfile                        | Accepted                         |
| [0057](0057-hook-lines-and-replies-in-agent-rows.md)                   | Hook lines and replies in the agent rows                                      | Accepted                         |
| [0058](0058-hook-limit-and-mismatch-record.md)                         | How the runner runs hooks: time limit, paths, several hooks, mismatches       | Accepted                         |
| [0059](0059-hook-config-writer.md)                                     | The hook config keelson writes                                                | Accepted                         |
| [0060](0060-how-the-runner-runs-checks.md)                             | How the runner runs checks: staged files, failures, limit, paths, order       | Accepted                         |
| [0061](0061-checks-below-the-node-floor.md)                            | Checks below the Node floor                                                   | Accepted                         |
| [0062](0062-runner-starts-on-node-12.md)                               | The runner starts on Node 12.20                                               | Accepted                         |
| [0063](0063-guard-packs-local-catalog-and-lose-work-set.md)            | The guard packs' local catalog folder, and git-guard's lose-work set          | Superseded in part by 0108       |
| [0064](0064-three-agents-tested-in-real-sessions.md)                   | Three agents tested in real sessions, and Kimi Code's hooks                   | Accepted                         |
| [0065](0065-project-owned-hooks-checks-and-mcp-entries.md)             | Project-owned hooks, checks and MCP entries                                   | Superseded in part by 0106       |
| [0066](0066-the-runners-sync.md)                                       | The runner's `sync`                                                           | Accepted                         |
| [0067](0067-asking-which-to-keep-on-a-name-collision.md)               | Asking which to keep on a name collision with project-owned content           | Superseded in part by 0107       |
| [0068](0068-what-adopt-detects-asks-and-writes.md)                     | What `adopt` detects, asks and writes                                         | Superseded in part by 0106, 0107 |
| [0069](0069-what-facts-set-accepts.md)                                 | What `facts set` accepts                                                      | Accepted                         |
| [0070](0070-facts-in-the-lockfile-and-the-install-time-facts-check.md) | Facts in the lockfile and the install-time facts check                        | Accepted                         |
| [0071](0071-forks-entry-name-and-commands.md)                          | Forks: the lockfile entry, the name, and the fork commands                    | Accepted                         |
| [0072](0072-repair.md)                                                 | What `repair` restores, and what it leaves                                    | Accepted                         |
| [0073](0073-licenses-of-the-anthropic-and-vercel-skills.md)            | Licenses of the Anthropic and Vercel skills in the launch set                 | Accepted                         |
| [0074](0074-catalog-ci-runs-the-cli-from-a-pinned-commit.md)           | The catalog's CI runs the CLI from a pinned commit                            | Accepted                         |
| [0075](0075-catalog-install-test-in-two-steps.md)                      | The catalog's install test runs in two steps                                  | Accepted                         |
| [0076](0076-notice-file-optional-for-apache-origins.md)                | The NOTICE file is optional for Apache origins                                | Accepted                         |
| [0077](0077-what-init-checks-asks-and-writes.md)                       | What `init` checks, asks and writes                                           | Superseded in part by 0091       |
| [0078](0078-backlog-is-a-shared-document-name.md)                      | `backlog` is a shared document name                                           | Accepted                         |
| [0079](0079-kickoff-scratch-folder-resume-and-scaffold.md)             | Kickoff's scratch folder, resuming, conventions and scaffolding               | Superseded in part by 0089       |
| [0080](0080-seeded-rows-where-their-data-comes-from.md)                | Seeded rows: where their data comes from                                      | Accepted                         |
| [0081](0081-publishing-the-cli.md)                                     | Publishing the CLI                                                            | Superseded in part by 0087       |
| [0082](0082-quiet-install-for-packs-that-fill-each-other.md)           | A quiet install for packs that fill each other in                             | Accepted                         |
| [0083](0083-shorter-agent-lists-and-agents-known.md)                   | Shorter agent lists and `agents known`                                        | Superseded in part by 0092       |
| [0084](0084-agent-row-names.md)                                        | Agent row names                                                               | Accepted                         |
| [0085](0085-seeded-skills-folders-in-dot-folders-only.md)              | Seeded skills folders in dot folders only                                     | Accepted                         |
| [0086](0086-product-names-in-their-own-casing.md)                      | Product names in their own casing                                             | Accepted                         |
| [0087](0087-the-scoped-package-name.md)                                | The scoped package name                                                       | Accepted                         |
| [0088](0088-core-is-installed-by-init-only.md)                         | The core bundle is installed by `init` only                                   | Accepted                         |
| [0089](0089-bundle-setup-packs.md)                                     | Bundle setup packs                                                            | Accepted                         |
| [0090](0090-testing-conventions-is-a-shared-long-fact.md)              | `testing-conventions` is a shared long fact                                   | Accepted                         |
| [0091](0091-init-installs-the-recommended-set.md)                      | `init` installs the recommended set, or core only                             | Superseded by 0096               |
| [0092](0092-list-prompts-through-clack.md)                             | List prompts through @clack/prompts                                           | Accepted                         |
| [0093](0093-skills-section-in-the-entry-block.md)                      | A skills section in the entry block                                           | Accepted                         |
| [0094](0094-untested-agents-notice.md)                                 | A notice for agents not tested in a real session                              | Accepted                         |
| [0095](0095-agents-add-takes-several-ids.md)                           | `agents add` and `agents remove` take several ids                             | Accepted                         |
| [0096](0096-init-lists-the-catalogs-bundles.md)                        | `init` lists the catalog's bundles                                            | Accepted                         |
| [0097](0097-versions-below-1-0-0.md)                                   | Versions below 1.0.0, and the catalog at 0.x                                  | Accepted                         |
| [0098](0098-stack-bundles.md)                                          | Stack bundles wait for the stack                                              | Accepted                         |
| [0099](0099-small-indexed-documents.md)                                | Small indexed documents                                                       | Accepted                         |
| [0100](0100-the-catalog-index.md)                                      | The catalog index                                                             | Accepted                         |
| [0101](0101-keelson-browse.md)                                         | `keelson browse`                                                              | Accepted                         |
| [0102](0102-find-packs.md)                                             | `find-packs`, finding packs from the agent                                    | Accepted                         |
| [0103](0103-minkeelson-is-enforced.md)                                 | `minKeelson` is enforced                                                      | Accepted                         |
| [0104](0104-a-closing-note-for-a-run-through-npx.md)                   | A closing note for a run through npx                                          | Accepted                         |
| [0105](0105-a-folder-at-a-pointers-path.md)                            | A folder at a pointer's path                                                  | Accepted                         |
| [0106](0106-a-project-mcp-entry-stands-in-for-a-packs.md)              | A project MCP entry stands in for a pack's                                    | Accepted                         |
| [0107](0107-one-question-for-every-shared-name.md)                     | One question for every shared name, then one by one                           | Accepted                         |
| [0108](0108-git-guard-blocks-a-push-to-the-default-branch.md)          | git-guard blocks a push to the default branch                                 | Accepted                         |
