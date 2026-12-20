# ADR 0087: The scoped package name

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

[ADR 0081](0081-publishing-the-cli.md) kept the unscoped npm name `keelson` for
the CLI and reserved the organization scope for later packages. On 2026-12-20 a
publish of `keelson` was refused with `E403`: the account that published and
unpublished a pre-release of `keelson` in 2024 is still listed as its
maintainer, so no other account can publish under the name.

The same account publishes `keelson-cli` (0.4.0 and 0.5.0, May 2026), an
unrelated, small, active project also named Keelson, for Claude Code and Codex.
Its bin is also `keelson`. The npm organization `keelson-sh` exists and is ours.

A scoped package is published with restricted access unless the publish says
otherwise, and a free organization cannot publish restricted packages.

## Decision

- **The name.** The CLI is published as `@keelson-sh/keelson`. Its bin stays
  `keelson`, so a person runs `npx @keelson-sh/keelson init`, or `keelson init`
  after `npm install -g @keelson-sh/keelson`.
- **No request for the unscoped name.** Neither the holder of `keelson` nor npm
  support is asked for it.
- **Public access.** `package.json` sets
  `"publishConfig": { "access": "public" }`, so the maintainer's publish command
  stays `npm publish`, as [ADR 0081](0081-publishing-the-cli.md) gives it, with
  no `--access` flag to forget.
- **The docs.** Every `npx` command in the README and the docs uses the scoped
  name. The README says in one sentence that an unrelated package,
  `keelson-cli`, also installs a `keelson` command.
- **The tool's name.** The product and its command are still `keelson`. The
  lockfile's `writtenBy` records the tool and its version, such as
  `keelson 0.1.0`, not the package name, and does not change
  ([Lockfile and updates](../spec/lockfile-and-updates.md#the-lockfile)).
- **The repository.** The repository stays `keelson-sh/keelson`; it matches the
  package's scope and name.

## Consequences

- `@keelson-sh/keelson` and `keelson-cli` both install a `keelson` bin, so they
  cannot be installed globally side by side: the second global install fails or
  replaces the other's command. npm search shows both.
- `npx keelson` without a local or global install does not run this CLI: it asks
  the registry for the unscoped `keelson`, which another account controls. The
  docs therefore never show bare `npx keelson` as a first command; after
  `npm install -D @keelson-sh/keelson` in a repository, `npx keelson` runs the
  local copy.
- The stage 9 done criterion reads `npx @keelson-sh/keelson` from the registry
  on clean machines ([roadmap](../roadmap.md#build-stages)).
- The first publish of a new version needs no extra flag; a later private
  package of the scope would set its own `publishConfig`.

## Alternatives considered

- **Waiting for the unscoped name.** Rejected: the holder keeps it, and the
  release would wait on someone else with no date.
- **`keelson-cli`.** Rejected: the same account already publishes it.
- **`keelson-sh`, unscoped.** Rejected: a second unscoped name beside a scope we
  own, and it reads as a different project from `@keelson-sh`.
- **Renaming the product.** Rejected: the name, the repositories, the command
  and every doc use `keelson`, and the scope already tells the two packages
  apart.
- **`npm publish --access public` instead of `publishConfig`.** Rejected: one
  missed flag fails the first publish, or, on a paid organization, publishes a
  private package.

## Related

- [ADR 0081](0081-publishing-the-cli.md)
- [CLI reference](../spec/cli.md), [Risks](../risks.md)
