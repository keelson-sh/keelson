---
description: "TypeScript conventions for source, scripts and tests. Read before writing TypeScript."
paths:
  - "src/**/*.ts"
  - "scripts/**/*.ts"
  - "test/**/*.ts"
---

# TypeScript

- Strict TypeScript, ESM. Only erasable syntax: no `enum`, `namespace` or
  parameter properties, because tests run the `.ts` files directly.
- Import relative files with their `.ts` extension, and Node built-ins with the
  `node:` prefix.
- No `any`. Take `unknown` and narrow it. Mark interface fields `readonly`.
- Runtime dependencies: only `yaml` and `@clack/prompts`, which draws the
  terminal questions. Ask the user before adding any other
  ([ADR 0032](../../docs/adr/0032-build-and-test-foundations.md),
  [ADR 0092](../../docs/adr/0092-list-prompts-through-clack.md)).
- Code under `src/hash/` and `src/runner/` is bundled into the runner. It
  imports only `node:*` modules and uses only APIs that exist on the runner's
  Node floor, Node 22 ([ADR 0031](../../docs/adr/0031-node-version-policy.md)).
  The runner starts on Node 12.20: its imports, and the code that runs before
  its floor check, use only what Node 12.20 has
  ([ADR 0062](../../docs/adr/0062-runner-starts-on-node-12.md)).
- Library code does not print. Output goes through the command's `io`.
- A user-facing message is one sentence saying what is wrong; a fix is one
  sentence saying what to do.

## Clarity

- Write plain, linear code a new reader can follow. One responsibility per
  function and per file. Name things for what they do.
- Extract an abstraction at its second real use, not for a future one.
- Before writing new code, look for an existing helper or a similar feature and
  follow its pattern. Say which one you followed.
- Give every exported function a doc comment that states its contract, and an
  explicit return type.
