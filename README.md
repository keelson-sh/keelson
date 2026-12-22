# keelson

keelson is an npm CLI that installs and updates versioned packs of agent skills,
rules, hooks, MCP config and checks in a repository, for every coding agent a
team uses. Packs are committed to the repository and pinned by a lockfile, so
teammates get them through git without installing keelson. One command updates
them, as one reviewable diff.

## Status

keelson 0.1.0 is published to npm as `@keelson-sh/keelson`. It is not yet 1.0.0:
commands and file formats may change before then. Every stage of the
[roadmap](docs/roadmap.md) is built, and CI runs the tests on Linux, macOS and
Windows. Some checks on real use are not done yet: `npx @keelson-sh/keelson` on
a clean Windows machine, real repositories adopted with a teammate on Windows,
and kickoff run end to end, once with a non-technical person. The roadmap says
where each stage stands.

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

The CLI needs Node 24 or later, and git for the commands that fetch packs. It
makes no model calls, sends no telemetry and keeps nothing outside the
repository: a download uses a temporary folder that is deleted when the command
ends.

```sh
npx @keelson-sh/keelson init                               # new project, no code yet: pick bundles, then kickoff
npx @keelson-sh/keelson adopt                              # existing repository: detect, suggest packs
npx @keelson-sh/keelson browse                             # list the packs the official catalog offers
npx @keelson-sh/keelson add official/software-engineering  # add a pack, or subscribe to a bundle
npx @keelson-sh/keelson update                             # show the update plan and apply it
npx @keelson-sh/keelson verify                             # check installed files against the lockfile
```

Every command that writes shows its plan first and asks to go ahead, and nothing
is committed for you. Without a terminal, as in CI or when an agent runs it, a
command prints its plan and changes nothing until it is run again with `--yes`.
Installed pack files are read-only: to change one, fork its pack with
`keelson fork <pack>`. What is specific to one repository, such as its commands
and stack, lives in the facts file `.agents/project/facts.json`, which skills
read. The [CLI reference](docs/spec/cli.md) lists every command.

### Install

The npm package is `@keelson-sh/keelson` and its command is `keelson`. To run
`keelson` without the scope, install it globally, or as a dev dependency of an
existing repository:

```sh
npm install -g @keelson-sh/keelson   # then: keelson init, keelson adopt
npm install -D @keelson-sh/keelson   # in an existing repository; then: npx keelson adopt
```

`init` runs only in a folder that holds no code yet, and a dev dependency adds
`package.json` and `node_modules/`, so start a new project with
`npx @keelson-sh/keelson init` or the global install. keelson's own messages
name commands as `keelson <command>`; without an install, run them as
`npx @keelson-sh/keelson <command>`, as a note at the end of such a run says. A
bare `npx keelson` does not run this CLI without one of these installs: the
unscoped name `keelson` on npm belongs to another account.

An unrelated npm package, `keelson-cli`, also installs a `keelson` command, so
the two cannot be installed globally side by side.

### Teammates and CI

Teammates need neither keelson nor any setup: once you commit them, the packs
and agent files come with the repository. keelson also writes a runner,
`.agents/keelson/runner.mjs`, to commit with them. It has no dependencies and
needs Node 22 or later. The packs' hooks run through it; where Node is missing
or older, hooks are skipped and block nothing.

```sh
node .agents/keelson/runner.mjs verify   # installed files match the lockfile
node .agents/keelson/runner.mjs checks   # the packs' checks
```

Run both in CI. `adopt` prints the step for GitHub Actions or GitLab CI; it
never edits a CI file. See [the runner](docs/spec/cli.md#the-runner).

## Agents

keelson writes each pack to the paths each agent already reads
([adapters](docs/spec/adapters.md)). Each agent's row in keelson's agent table
has one of three states:

- **Verified** in real sessions: Claude Code, Codex CLI and Kimi Code
  ([ADR 0064](docs/adr/0064-three-agents-tested-in-real-sessions.md)).
- **Checked** against their documentation, not tested in real sessions: Cursor,
  Cursor's terminal UI, GitHub Copilot and OpenCode. They get everything their
  rows map.
- **Seeded**: every other known agent. Its row is copied from other tools' agent
  lists and not yet checked, so it gets skills and the entry-file pointer only.

Hooks do not reach every agent. keelson writes hook config for Claude Code,
Codex CLI, Cursor and GitHub Copilot. Kimi Code has no project hooks, and
keelson does not yet write hook config for Cursor's terminal UI or OpenCode, so
the git guard does not protect their users. The agent report, which every
command that writes agent files prints, names what each agent did not get.

`keelson agents` shows the state of each agent the project uses, and
`keelson agents known` lists every agent keelson knows. The seeded rows come
from the agent lists of the skills CLI, rulesync and Ruler; [NOTICE](NOTICE)
credits them.

## The catalog

The official packs live in
[keelson-sh/keelson-catalog](https://github.com/keelson-sh/keelson-catalog), the
default source. `init`, and `adopt` when the repository has no keelson file, add
it to the keelson file under the name `official`, so its packs are named
`official/<pack>`. `adopt` suggests the packs and bundles that match what it
finds in the repository, and installs the ones you pick. Packs are grouped into
bundles ([catalog](docs/catalog.md)):

- `core`: kickoff, grilling, first backlog, discover, the read-only guard,
  working agreements and find-packs, a skill that finds more packs from the
  agent. `init` installs it.
- `software-engineering`: the git guard, fixing bugs, implementing features,
  TDD, code review and a definition of done. `init` lists it with the other
  bundles for you to tick, or installs it with `--bundles software-engineering`.
- `typescript-react` and `python-django`: stack bundles with their language and
  framework rules, testing, and a setup pack (ESLint, Prettier, strict `tsc` and
  CI; or ruff, pytest and CI). `init` does not offer them: kickoff proposes the
  one for the stack you decide on, and `adopt` finds it from your files.
- `websites-marketing`: copywriting, SEO audits and site architecture.

A pack can also be in no bundle, such as `persian-writing`. `keelson browse`
lists every pack the catalog has, with its description and the command that adds
it.

A team can add its own git repository as a source
([sources and trust](docs/spec/sources-and-trust.md)). In this version such a
source supplies skills and rules only: hooks, MCP config and checks install from
the official catalog, or are written in the project itself.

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
