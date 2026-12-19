# keelson

keelson is an npm CLI for starting and running projects with AI coding agents.
It keeps a repository's agent setup engineered and current, for every agent the
team uses, across every repository the team works in.

> **Status: in development.** Stages 1 to 3 of the [roadmap](docs/roadmap.md)
> are built: keelson's file formats and `keelson validate`; installing packs
> with `add`, `remove`, `list`, `why` and `source`, with a lockfile and
> `verify`; and git sources, with versioned packs, `update` and `outdated`,
> bundles as subscriptions, required and suggested packs, and `release`. Stage
> 4, the adapters for the first agents, is built: `sync`, `agents`, the agent
> report, the `AGENTS.md` block and pointers, skill copies, native rule copies
> and MCP config. Its real-session checks passed on Claude Code, Codex CLI and
> Kimi Code. Stage 5, hooks and checks, is built: the runner's `hook` and
> `checks`, each agent's hook config, and the `git-guard` and `read-only-guard`
> packs. In real sessions the git guard blocked a destructive command on Claude
> Code and Codex CLI. Stage 6 is built: the facts file, `adopt` for existing
> repositories with pack suggestions, the project's own hooks, checks and MCP
> entries, and forks; it waits on the maintainer's real adopt runs. Nothing is
> published to npm.

## The problem

Teams that use several AI coding agents across several repositories carry skills
and rules in each repository. Sharing them fails in two ways:

- Kept in one person's agent setup, the skills never reach teammates.
- Copied into every repository, each change has to be repeated by hand, and the
  copies drift apart.

A second problem starts before any code exists. People who start a project with
an agent often describe something other than what they want, and the agent
builds what was described.

## What keelson does

keelson does two jobs.

- **Packs.** keelson installs versioned packs of skills, rules, hooks, MCP
  config and checks into a repository, for every supported agent at once, and
  keeps them updated with one command and one reviewable diff.
- **Kickoff.** A skill that keelson installs lets your own agent interview you
  like a product manager before any code exists. It writes the project brief,
  decisions and glossary into the repository, then scaffolds the project with
  the stack's official generator.

## How it works

- **Installed into the repository.** Packs are copied in and committed, pinned
  by a lockfile. Teammates get everything through git, with no keelson and no
  setup.
- **Read-only packs plus a project layer.** Installed pack files are never
  edited in place. What is specific to one repository, such as its commands,
  stack, tracker and language, lives in a project layer that skills read at run
  time. Changing a pack's wording means forking it.
- **All agents.** Content lands at the paths agents already read. Claude Code,
  Codex CLI and Kimi Code are verified in real sessions. Every other known
  agent, Cursor, GitHub Copilot and OpenCode included, is supported from its
  documentation, and keelson states which tier each agent is in.
- **No hidden parts.** The CLI makes no model calls, sends no telemetry, runs no
  background process and writes nothing outside the repository.

The main commands. `init` is planned and not yet available, and `adopt` does not
yet suggest or install packs:

```sh
npx keelson init      # new project: install the core packs, then start kickoff
npx keelson adopt     # existing repository: detect, ask, install packs
npx keelson update    # show the update plan and apply it as a diff
```

## Developing keelson

keelson needs Node 24 or later. From a checkout:

```sh
npm ci
npm run check                              # format, lint, types, build, tests
node dist/cli/bin.js validate <pack-or-source>
```

`npm run check` is what CI runs. `test/fixtures/source/` is a small source of
example packs, and `test/fixtures/invalid/` holds one pack or source per
validator rule that fails it. `test/fixtures/adapters/` holds a sample pack and,
for each agent table row, the files keelson writes for it, which
`test/stage-4.test.ts` compares byte for byte. The build and test setup is
described in [ADR 0032](docs/adr/0032-build-and-test-foundations.md).

## Documentation

Start at [docs/README.md](docs/README.md). The product requirements are in
[docs/product/prd.md](docs/product/prd.md).

The official packs will live in
[keelson-sh/keelson-catalog](https://github.com/keelson-sh/keelson-catalog).

## License

MIT. See [LICENSE](LICENSE).
