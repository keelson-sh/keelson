# keelson

keelson is an npm CLI that installs and updates versioned packs of agent skills,
rules, hooks, MCP config and checks in a repository, for every coding agent a
team uses. Packs are committed to the repository and pinned by a lockfile, so
teammates get them through git without installing keelson. One command updates
them, as one reviewable diff.

## Status

keelson is not yet published to npm. Until it is, the `npx @keelson-sh/keelson`
commands below do not work; run keelson from a checkout instead
([Running from a checkout](#running-from-a-checkout)). The
[roadmap](docs/roadmap.md) shows what is built.

## Who it is for

keelson fits a team that uses several agents across several repositories and
wants shared content updated in one place, committed, read-only, and kept apart
from each project's facts ([PRD](docs/product/prd.md)).

It also serves a person starting a new project who cannot yet say what they
want: the kickoff skill lets their own agent interview them before any code
exists, writes the brief into the repository, then scaffolds the project
([kickoff](docs/product/kickoff.md)).

## When keelson is the wrong tool

| Your situation                                                                               | Better choice                                                                                                                   |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Your team uses a single agent                                                                | That agent's plugin marketplace. It bundles skills, hooks and MCP config under one version and is the native way to share them. |
| A repository needs only a few third-party skills                                             | The skills CLI. It installs them with a lockfile and content hashes.                                                            |
| You want a structured method to work inside, with phases and commands                        | Spec-Kit, BMAD or GSD Core. Each covers planning and delivery more thoroughly than keelson's kickoff.                           |
| You want one source of rules regenerated for many agents, without committing fetched content | rulesync or Ruler.                                                                                                              |
| You want a project generated from a template                                                 | A scaffolder such as create-t3-app or Yeoman.                                                                                   |
| You want skills installed for yourself across all your projects, not per repository          | gstack's default install, or an agent's own marketplace. keelson installs nothing outside the repository.                       |

[Positioning](docs/product/positioning.md) compares keelson with these tools and
says what is its own.

## First steps

The CLI needs Node 24 or later. It makes no model calls, sends no telemetry and
writes nothing outside the repository.

```sh
npx @keelson-sh/keelson init                               # new project: pick packs, then kickoff
npx @keelson-sh/keelson adopt                              # existing repository: detect, suggest packs
npx @keelson-sh/keelson add official/software-engineering  # add a pack, or subscribe to a bundle
npx @keelson-sh/keelson update                             # show the update plan and apply it
npx @keelson-sh/keelson verify                             # check installed files against the lockfile
```

Every command that writes shows its plan first and asks to go ahead, and nothing
is committed for you. Installed pack files are read-only: to change one, fork
its pack with `keelson fork <pack>`. What is specific to one repository, such as
its commands and stack, lives in the facts file `.agents/project/facts.json`,
which skills read. The [CLI reference](docs/spec/cli.md) lists every command.

### Install

The npm package is `@keelson-sh/keelson` and its command is `keelson`. To run
`keelson` without the scope, install it globally or as a dev dependency of the
repository:

```sh
npm install -g @keelson-sh/keelson   # then: keelson init
npm install -D @keelson-sh/keelson   # then: npx keelson init
```

An unrelated npm package, `keelson-cli`, also installs a `keelson` command, so
the two cannot be installed globally side by side.

### Teammates and CI

Teammates need neither keelson nor any setup: the packs and agent files are
committed. keelson also commits a runner, which needs Node 22 or later and no
dependencies:

```sh
node .agents/keelson/runner.mjs verify   # installed files match the lockfile
node .agents/keelson/runner.mjs checks   # the packs' checks
```

Run both in CI. `adopt` prints the step for GitHub Actions or GitLab CI; it
never edits a CI file. See [the runner](docs/spec/cli.md#the-runner).

## Agents

keelson writes each pack to the paths each agent already reads
([adapters](docs/spec/adapters.md)). Agents are in three tiers:

- **Verified** in real sessions: Claude Code, Codex CLI and Kimi Code
  ([ADR 0064](docs/adr/0064-three-agents-tested-in-real-sessions.md)).
- **Checked** against their documentation, not tested in real sessions: Cursor,
  Cursor's terminal UI, GitHub Copilot and OpenCode. They get everything the
  table maps.
- **Seeded**: every other known agent. Its row is copied from other tools' agent
  lists and not yet checked, so it gets skills and the entry-file pointer only.

`keelson agents` and the agent report say which tier each agent is in. The
seeded rows come from the agent lists of the skills CLI, rulesync and Ruler;
[NOTICE](NOTICE) credits them.

## The catalog

The official packs live in
[keelson-sh/keelson-catalog](https://github.com/keelson-sh/keelson-catalog), the
default source. `init`, and `adopt` when the repository has no keelson file, add
it to the keelson file under the name `official`, so its packs are named
`official/<pack>`. `adopt` suggests the packs and bundles that match what it
finds in the repository, and installs the ones you pick. Packs are grouped into
bundles ([catalog](docs/catalog.md)):

- `core`: kickoff, grilling, first backlog, discover, the read-only guard and
  working agreements. `init` installs it.
- `software-engineering`: the git guard, fixing bugs, implementing features,
  TDD, code review and a definition of done. `init` lists it with the other
  bundles for you to tick, or installs it with `--bundles software-engineering`.
- `typescript-react` and `python-django`: stack bundles with their language and
  framework rules, testing, and a setup pack (ESLint, Prettier, strict `tsc` and
  CI; or ruff, pytest and CI). `init` does not offer them: kickoff proposes the
  one for the stack you decide on, and `adopt` finds it from your files.
- `websites-marketing`: copywriting, SEO audits and site architecture.

A team can add its own git repository as a source
([sources and trust](docs/spec/sources-and-trust.md)).

## Running from a checkout

```sh
git clone https://github.com/keelson-sh/keelson.git
cd keelson
npm ci
npm run build
node dist/cli/bin.js --help
```

In another repository, run `node <path-to-checkout>/dist/cli/bin.js` wherever
this README says `npx @keelson-sh/keelson`.

## Contributing

[AGENTS.md](AGENTS.md) has the working rules and
[docs/README.md](docs/README.md) the design, with the reasons in
[the ADRs](docs/adr/). `npm run check` runs the format check, lint, type check,
build and tests, as CI does.

## License

MIT. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
