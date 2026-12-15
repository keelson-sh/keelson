# ADR 0009: Skills read project facts at run time

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Shared skills need project specifics: the test command, the stack, the issue
tracker, the prose language. Those values differ per repository. The skill
text must stay identical across repositories for hashes and update diffs to
stay simple ([ADR 0002](0002-read-only-packs-and-project-layer.md)).

## Decision

- Facts live at fixed paths in the project layer. A skill names the fact it
  needs where it needs it (for example, "run the project's test command
  (`commands.test`)"), and the agent reads it.
- **Short facts** go in a small machine-readable file,
  `.agents/project/facts.json`, with a fixed set of keys defined by keelson
  (`project`, `language`, `stack`, `commands`, `tracker`; the set grows with
  CLI releases). **Long facts** (tracker conventions, glossary) are Markdown
  files anywhere in the repository, registered by name and path in the facts
  file's `docs` map.
- Each pack lists the facts it requires (`facts.requires`) and the long facts
  it reads (`facts.reads`). Install compares these with the facts file and
  reports missing ones by name, offering to ask for them. A missing fact does
  not stop the install.
- The keelson block in the entry file tells every agent, once, where facts
  live. When a fact is missing at run time, the agent asks the user, writes the
  answer into the facts file and continues. It never guesses.
- The entry file is project-owned. In v1 it carries no fact values, only that
  fixed text.
- Stack versions are not copied into the facts file. `stack` names the package
  manager and points at the manifests, which stay authoritative.
- The validator holds packs to this: a skill may not state a command, stack or
  tracker itself, and every fact named in a pack's text must be in its
  manifest and the other way round.

## Consequences

- Installed files stay byte-identical in every repository.
- A skill costs one small file read when it names a fact. If real sessions show
  agents skipping that read, inlining a few facts into the entry file can be
  added later without a format change.
- The facts file is committed, so it must hold no secrets. `verify` warns on
  a value that looks like a token.
- Install can check a pack's needs against a repository because the short-fact
  keys are fixed.

## Alternatives considered

- **Facts always in context.** Every session pays for them, and long material
  does not fit.
- **Filling values in at install time.** Each repository's copy differs from
  the catalog, the hash must cover rendered text, a changed fact means
  re-running keelson, and update diffs mix content with values.
- **Inlining universal facts (test and lint commands) into the entry file,
  generated from the facts file.** A generated copy goes stale as soon as the
  facts file changes, agents edit that file at run time, and regenerating the
  copy needs keelson, which teammates must never need.
- **Copying stack versions into the facts file.** A version written in two
  places drifts.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0020](0020-one-install-per-monorepo.md)
- [Project layer](../spec/project-layer.md), [Validator](../spec/validator.md)
