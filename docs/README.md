# keelson documentation

keelson is an npm CLI (`npx @keelson-sh/keelson`) that installs and updates
versioned packs of agent skills, rules, hooks, MCP config and checks in a
repository, for every AI coding agent the team uses. It also installs a kickoff
skill that interviews a user before a new project's code exists. The CLI is
plain code and makes no model calls. Stages 1 to 9 of the [roadmap](roadmap.md)
are built: the file formats and `validate`; installing packs with a lockfile and
`verify`; git sources, `update` and `release`; the adapters for every known
agent; hooks and checks; the project layer, `adopt` and forks; the catalog;
kickoff and `init`. Version 0.1.0 is published to npm. Stages 6, 8 and 9 are not
closed: each waits on a real run by the maintainer, which the roadmap names.

## Where to start

- **Using keelson:** start with the [README](../README.md), then read
  [user journeys](product/user-journeys.md) for each flow step by step, and the
  [CLI reference](spec/cli.md) for every command.
- **Evaluating keelson:** read the [PRD](product/prd.md), then
  [positioning](product/positioning.md) to see how it compares with existing
  tools and when to use something else.
- **Implementing keelson:** read [concepts](spec/concepts.md), then the
  [roadmap](roadmap.md) for the build order, then the spec pages each stage
  needs. The [ADRs](adr/README.md) explain why the design is what it is.
- **Writing a pack:** read [concepts](spec/concepts.md),
  [pack format](spec/pack-format.md) and the [validator](spec/validator.md),
  then [catalog](catalog.md) for how third-party content is adapted and
  licensed.

## Product

| Document                                    | What it covers                                                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [PRD](product/prd.md)                       | Problem, users, goals, non-goals, requirements and success metrics                                                            |
| [User journeys](product/user-journeys.md)   | Starting a project, adopting a repository, updating, sharing and contributing packs                                           |
| [Kickoff](product/kickoff.md)               | The interview that runs before any code exists, and what it writes                                                            |
| [Positioning](product/positioning.md)       | How keelson relates to prior art, and who should use another tool                                                             |
| [Catalog review](product/catalog-review.md) | Proposal, partly built: the catalog index, `browse` and `find-packs` are in; two tiers and keelson-bench are under discussion |

## Specification

| Document                                             | What it covers                                                                                           |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Concepts](spec/concepts.md)                         | Vocabulary: packs, bundles, sources, the project layer, agents                                           |
| [Pack format](spec/pack-format.md)                   | Source layout, the manifest, skills, rules, hooks, MCP config, checks, bundles and versioning rules      |
| [Project layer](spec/project-layer.md)               | The facts file, how skills read facts, and project-owned content                                         |
| [Adapters](spec/adapters.md)                         | What keelson writes for each agent, the agent table and its row states                                   |
| [Lockfile and updates](spec/lockfile-and-updates.md) | keelson's files in a repository, the content hash, read-only enforcement, versions, update and conflicts |
| [Sources and trust](spec/sources-and-trust.md)       | Git sources, naming, what makes a source official, script consent and integrity                          |
| [Validator](spec/validator.md)                       | The static checks every pack passes, and the later eval approach                                         |
| [CLI](spec/cli.md)                                   | Commands, shared behavior and supported platforms                                                        |

## Planning

| Document              | What it covers                                                                   |
| --------------------- | -------------------------------------------------------------------------------- |
| [Catalog](catalog.md) | The official catalog: bundles, the v1 launch set, adaptation and licensing rules |
| [Roadmap](roadmap.md) | Build stages, v1 done criteria and the test plan                                 |
| [Risks](risks.md)     | Risks and mitigations, open questions and validation experiments                 |

## Decisions

| Document                   | What it covers                                                         |
| -------------------------- | ---------------------------------------------------------------------- |
| [ADR index](adr/README.md) | Architecture decision records: the reasoning behind each design choice |
