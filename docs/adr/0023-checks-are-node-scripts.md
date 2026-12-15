# ADR 0023: Checks are dependency-free Node scripts run by a committed runner

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Packs ship checks that enforce their rules, and hook scripts that run on agent
events. They must behave the same on Windows, macOS and Linux
([ADR 0010](0010-v1-scope.md)). Teammates and CI may never run keelson, and some
environments (an agent session, a Python-only developer) have no npm.

## Decision

- A pack ships its checks, and its hook scripts, as Node scripts that import
  only Node's built-in modules (`node:*`). The validator rejects a pack script
  that imports anything else. A minimum Node version for checks and hook scripts
  is stated.
- keelson commits a small runner into the repository as installed content: a
  single dependency-free file, `.agents/keelson/runner.mjs`, invoked as
  `node <path>`. Hooks, pre-commit and CI call the runner, never the keelson
  CLI. Teammates and CI then need Node only, never keelson, npm or the network.
- The same runner verifies the lockfile hashes, so the read-only check in CI
  needs no keelson install
  ([ADR 0002](0002-read-only-packs-and-project-layer.md)).
- Hooks fail open when Node is missing: they skip with one clear line and never
  block the agent or a commit. CI is where checks are enforced, and the
  consuming repository's CI needs Node for that step.
- Checks come only from the official catalog in v1, or are project-owned
  ([ADR 0017](0017-executable-content-official-only.md)).
- Lint presets, formatter config and CI workflows are not checks. They are
  conventions, applied by the agent following a skill, and the files they touch
  are project-owned.
- keelson's own files are JSON, because the runner has no dependencies and JSON
  is the only common format Node parses without one.

## Consequences

- Checks behave the same on every platform.
- Existing shell-script hooks must be rewritten in Node to become official
  packs.
- Scripts inside a skill folder, which the agent runs on instruction, may keep
  their original language ([ADR 0027](0027-adapt-third-party-skills.md)).
- keelson's JSON files cannot carry comments.

## Alternatives considered

- **Checks in any language.** Shell breaks on Windows, and every runtime must
  exist on every machine and in CI.
- **Native lint rules only.** A separate integration per stack, and the CLI
  would have to merge into project-owned config.
- **Hooks and pre-commit calling the keelson CLI.** Teammates and CI may never
  run keelson, and some environments have no npm.

## Related

- [ADR 0024](0024-canonical-hook-events.md),
  [ADR 0017](0017-executable-content-official-only.md)
- [Pack format](../spec/pack-format.md),
  [Lockfile and updates](../spec/lockfile-and-updates.md)
