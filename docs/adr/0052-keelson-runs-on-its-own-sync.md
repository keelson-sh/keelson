# ADR 0052: keelson's repository runs on keelson's own sync

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

[ADR 0036](0036-keelson-uses-its-own-layout.md) gave keelson's repository
keelson's layout before keelson could install into it, with a script,
`npm run agents`, that wrote the keelson block in `AGENTS.md` and the copy of
`.agents/skills/` in `.claude/skills/`, and a test that failed when either was
stale. It said the script is replaced by keelson's own `sync` once stage 4
exists, and [ADR 0049](0049-project-owned-skills-and-rules-in-stage-4.md) put
project-owned skills and rules into stage 4's sync so that it could be. Stage 4
now has `sync`, so the repository can run on it.

The repository's `AGENTS.md` is checked by Prettier with `proseWrap: always`,
and keelson writes the block's lines unwrapped.

This decision was taken by the coordinator of the stage 4 work on the
maintainer's behalf, while the maintainer was away, and is to be reviewed by the
maintainer.

## Decision

This supersedes the part of ADR 0036 that has `npm run agents` write the keelson
block and the skill copies with its own script, and the test that compares them
with that script's output. The rest of ADR 0036 stands.

- **keelson's repository has its own keelson file,**
  `.agents/keelson/config.json`, listing ADR 0036's agents: `claude-code`,
  `codex`, `cursor`, `copilot` and `opencode`. It has no sources and no packs.
- **`npm run agents` builds keelson and runs the built CLI's `sync --yes`.** The
  script and its helper are removed. The `.claude/skills/` copy the script wrote
  is removed and written again by sync, with the same bytes. What sync writes is
  committed: the lockfile, the runner, the keelson block in `.gitattributes`,
  the keelson block in `AGENTS.md`, `CLAUDE.md`, the skill copies, and the
  native rule copies for Claude Code, Cursor and GitHub Copilot
  ([Adapters](../spec/adapters.md#entry-files-and-rules)).
- **The agent-setup test checks that the repository is in sync:** the committed
  runner's `verify` passes, and the plan `sync` would show is empty. A change to
  a skill, a rule, the agent table or `src/runner/` without `npm run agents`
  fails it.
- **CI runs `node .agents/keelson/runner.mjs verify`,** the step keelson prints
  for other repositories
  ([Lockfile and updates](../spec/lockfile-and-updates.md#where-verify-runs)).
- **Prettier keeps checking the rest of `AGENTS.md`.** The keelson block is
  wrapped in `<!-- prettier-ignore-start -->` and `<!-- prettier-ignore-end -->`
  outside its markers, in the part the project owns. keelson's output is not
  changed for Prettier. The files sync writes as a whole, the lockfile, the
  runner, the keelson file and the copies, are in `.prettierignore`, and the
  runner is left out of ESLint.

## Consequences

- keelson is used on its own repository every day, as a team would use it, and
  the generated files are the ones keelson writes, not a lookalike.
- A contributor runs `npm run agents` after changing a skill, a rule or the
  runner's sources, as a team runs `keelson sync`. The committed runner is a
  build of `src/runner/`, so every change to it is followed by `npm run agents`
  in the same commit.
- The native rule copies are new in the repository: Claude Code, Cursor and
  Copilot attach the scoped rules by themselves.
- Cursor and Copilot may still load a skill twice, as ADR 0036 says; sync's
  agent report names them.

## Alternatives considered

- **Keep the script until stage 6.** It would keep a second writer of the same
  files that can drift from keelson's, which ADR 0049 set out to avoid.
- **Let Prettier format the block.** keelson's output would then change for one
  formatter, or Prettier would rewrap the block after every sync and verify
  would fail on its hash.

## Related

- [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0036](0036-keelson-uses-its-own-layout.md),
  [ADR 0041](0041-keelsons-generated-files.md),
  [ADR 0049](0049-project-owned-skills-and-rules-in-stage-4.md)
- [Adapters](../spec/adapters.md), [CLI](../spec/cli.md#sync)
