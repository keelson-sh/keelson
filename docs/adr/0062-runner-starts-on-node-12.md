# ADR 0062: The runner starts on Node 12.20

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The runner needs Node 22 or later ([ADR 0031](0031-node-version-policy.md)).
Below that floor it prints one line: `verify` and `checks` then fail only in CI
([ADR 0044](0044-verify-below-the-node-floor.md),
[ADR 0061](0061-checks-below-the-node-floor.md)), and `hook` allows. That line
is printed by the runner's own floor check, so the runner file must parse and
start on the old Node first. ADR 0044 says the floor check uses only syntax and
APIs that older Node lines have, but no decision named the oldest line.

The runner is one ES module, built by esbuild. Node parses the whole file and
links its imports before any of its code runs. Built for Node 22, it used syntax
that Node 14 and 12 cannot parse (`??=`, `??`, `?.`), so there the runner
crashed with exit code 1 instead of printing its line, and a pre-commit run of
`verify` or `checks` blocked the commit. Node older than 12.20 cannot load the
runner at all: Node 10 has no ES modules without a flag, and Node before 12.20
does not resolve `node:` imports.

The default `nodejs` packages of Ubuntu and Debian LTS releases still in support
include Node 12, so a teammate who installed Node from the system's packages can
have it.

## Decision

This supersedes the part of ADR 0031 that has `runner.mjs` target the runner's
floor. The rest of ADR 0031 stands, the floor of Node 22 included.

- **The runner starts on Node 12.20 or later.** On any Node from 12.20 up to the
  floor it prints its one line and behaves as ADR 0031, ADR 0044 and ADR 0061
  say.
- **The bundle's syntax targets Node 12.20.** esbuild lowers newer syntax for
  it. The runner's API floor stays Node 22: the floor check comes first, and
  only the code it runs uses nothing newer than Node 12.20. Everything after it
  may use Node 22's APIs.
- **The bundle imports only exports that Node 12.20's built-in modules have,**
  because the imports are linked before the floor check runs.
- **CI runs the bundle on Node 12, 16, 18 and 20,** checking `verify`, `checks`
  and `hook` below the floor. The test runs without `node:test` where Node has
  none.

## Consequences

- A teammate or a CI image on any Node from 12.20 up gets the runner's line, not
  a crash. That covers the default `nodejs` packages of every Ubuntu and Debian
  LTS release still in support.
- On Node older than 12.20, the runner cannot start. Hooks then behave as
  without Node; a pre-commit run of `verify` or `checks` fails.
- The committed runner holds lowered code, such as `??` written as a comparison.
  It behaves the same and is about 2 KB larger.
- A change that uses newer syntax needs nothing, since esbuild lowers it. A
  change that adds an import of a newer built-in export, or uses a newer API
  before the floor check, fails the CI job on Node 12.

## Alternatives considered

- **Node 16:** target `node16`. A teammate on Node 12 or 14 sees a crash instead
  of the line.
- **Node 14.13:** target `node14`. A teammate on Node 12 still sees a crash.
- **Node 18:** no build change. Node 16 stays untested, and older lines crash.

## Related

- [ADR 0031](0031-node-version-policy.md),
  [ADR 0044](0044-verify-below-the-node-floor.md),
  [ADR 0061](0061-checks-below-the-node-floor.md)
- [CLI](../spec/cli.md#requirements)
