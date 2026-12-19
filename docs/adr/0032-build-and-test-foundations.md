# ADR 0032: Build and test foundations for the CLI

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Building keelson needs a language, a build, a test setup and CI. Two constraints
shape them. The CLI runs on Node 24 or later, while the runner and pack scripts
run on Node 22 or later ([ADR 0031](0031-node-version-policy.md)). The runner is
one committed, dependency-free file that shares code with the CLI, the content
hash first among it ([ADR 0023](0023-checks-are-node-scripts.md)). That code
must have one implementation, never a copy.

## Decision

- **Language.** Strict TypeScript, ESM only. `tsc` type-checks everything and
  compiles the CLI file by file into `dist/`, targeting the CLI's Node floor.
  Sources use only erasable syntax (no enums, namespaces or parameter
  properties), so Node runs them directly in tests.
- **TypeScript 6.0.** typescript-eslint does not yet support TypeScript 7. The
  version moves when it does.
- **The runner bundle.** esbuild bundles `src/runner/main.ts` into one
  `dist/runner/runner.mjs`, ESM, targeting the runner's Node floor. Shared code,
  such as the content hash, is inlined from the same TypeScript source and uses
  only APIs that exist on that floor. The build fails if any package code would
  be bundled into the runner. Until the runner's commands are built (stage 2),
  the entry only re-exports the shared code, so the bundle and its tests exist
  from the start. esbuild is chosen because it is mature and does exactly this
  one job; the CLI itself is not bundled.
- **Package manager.** npm, which ships with Node. Versions are pinned exactly
  (`save-exact`) and `package-lock.json` is committed. Dev dependencies' install
  scripts are not run; esbuild works without its own.
- **Runtime dependencies.** None, unless agreed first. Each one is pinned and
  has no install script ([CLI](../spec/cli.md#requirements)). The package is
  `private` until the first publish (stage 9), so it cannot be published by
  mistake ([ADR 0081](0081-publishing-the-cli.md) says when it goes).
- **Tests.** Node's built-in `node:test`, running the `.ts` test files with
  Node's type stripping. Coverage of `src/` is enforced at 90% of lines, 85% of
  branches and 90% of functions. Validator output is checked with `node:test`
  snapshots, so a changed finding or message shows up in review. Every validator
  rule has a fixture that passes it and one that fails it.
- **The runner's floor is tested on that floor.** A plain-JavaScript test loads
  the built `runner.mjs`, checks with the validator's own import scanner that it
  imports only `node:*` modules, and reproduces the content hash's published
  vectors. CI runs it under Node 22.
- **Lint and format.** ESLint with typescript-eslint's strict type-checked
  rules, and Prettier for code, JSON, YAML and Markdown. Docs written before
  this tooling that are not yet Prettier-clean are listed in `.prettierignore`
  until each is formatted.
- **CI.** GitHub Actions, on push to `master` and on pull requests: format,
  lint, type check, build and tests with coverage on Node 24 on Linux, Windows
  and macOS, and the runner bundle test on Node 22. Actions are pinned by
  commit.
- **Layout.** `src/cli` (entry and commands), `src/formats` (one module per
  keelson file type, and the naming rules), `src/hash` (shared with the runner),
  `src/validator`, `src/runner` (the runner's entry), `schemas/` (JSON Schema
  files, shipped in the package), `scripts/` (build scripts), `test/` (tests),
  `test/fixtures/source/` (the fixture source of
  [ADR 0015](0015-separate-cli-and-catalog-repos.md)),
  `test/fixtures/invalid/<rule-id>/` (a pack or bundle that fails one rule) and
  `test/fixtures/files/` (keelson, lock and facts files).

## Consequences

- One implementation of the hash serves the CLI and the runner, and the runner
  is proven on its floor in CI rather than by reading code.
- No build step stands between editing a test and running it.
- Raising a Node floor means changing the esbuild target, the CI job, the
  `engines` field and the tsconfig target together.
- `npm test` needs a build first for the runner bundle test; `npm run check`
  runs everything in order.

## Alternatives considered

- **JavaScript with JSDoc types.** No build step and the runner could reuse
  files directly, but weaker type syntax for a codebase built around data
  formats.
- **Shipping TypeScript and relying on Node's type stripping.** Node does not
  strip types in files under `node_modules`, so a published CLI needs a build
  anyway.
- **tsup or tsdown for the runner.** tsup is in maintenance and points to
  tsdown, which sits on a much younger bundler; both do more than one
  single-file bundle needs.
- **pnpm or Bun.** pnpm needs a separate install now that Node no longer ships
  Corepack; Bun is a second runtime next to the one keelson targets.
- **Vitest.** Richer, but a large dependency tree and its own transform, and a
  second setup to run under Node 22.
- **Biome.** One fast tool, but limited Markdown support and less type-aware
  linting.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0031](0031-node-version-policy.md),
  [ADR 0015](0015-separate-cli-and-catalog-repos.md)
- [Roadmap](../roadmap.md)
