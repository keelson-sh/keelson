# ADR 0091: `init` installs the recommended set, or core only

- **Status:** Superseded by [ADR 0096](0096-init-lists-the-catalogs-bundles.md):
  `init` lists the catalog's bundles to tick, none ticked, and `--yes` takes
  core only; the set question was a list before that
  ([ADR 0092](0092-list-prompts-through-clack.md))
- **Date:** 2026-12-20

## Context

keelson's purpose for a new project is an environment that is ready to use, also
for a person who is not an engineer and does not yet know which packs to pick.
`init` installed only the `core` bundle
([ADR 0077](0077-what-init-checks-asks-and-writes.md)): the process packs
`kickoff`, `grilling`, `first-backlog`, `discover`, `read-only-guard` and
`working-agreements`. The everyday engineering packs of `software-engineering`
(`git-guard`, `fix-bug`, `implement-feature`, `tdd`, `code-review`,
`engineering-quality`) came only when kickoff proposed the bundle and the person
said yes, or through `keelson add`. A person who skipped kickoff, or said no in
phase 6, had no engineering packs at all.

## Decision

- **The question.** In a terminal, `init` asks after the agents question and
  before the git question: "Install the recommended set (core +
  software-engineering) or core only? 1 for the recommended set, 2 for core
  only, Enter for 1." Enter or `1` picks the recommended set, `2` core only. Any
  other answer is named and the question is asked again, as `adopt` asks again
  for a suggestion number that does not exist.
- **The recommended set** is `official/core` and
  `official/software-engineering`. The keelson file subscribes to both bundles,
  as [`add`](../spec/cli.md#add) subscribes to a bundle.
- **`--yes` takes the recommended set.** A run without a terminal and without
  `--yes` shows the plan for the recommended set and writes nothing
  ([ADR 0037](0037-no-terminal-runs-and-command-rule.md)).
- **`--core-only`** installs `core` only and skips the question, for a script
  that wants core only. It is a boolean option of `init`, as `--staged` is of
  `checks`.
- **No script consent is asked.** `git-guard`'s hook comes from the official
  catalog, which needs no script consent, so it installs under `--yes` as
  `read-only-guard`'s does.

"Non-interactive runs take no decisions"
([ADR 0021](0021-bundles-are-subscriptions.md)) still holds. The recommended set
is `init`'s stated default, what it installs when nobody chooses, as core was
before. It is not a pack a bundle newly offers to a repository that already
subscribes, which is the case that rule covers.

## Consequences

- A new project gets the engineering packs without kickoff or `keelson add`.
  Kickoff's phase 6 still proposes the stack bundles.
- `init --yes` stays quiet: the only long facts `software-engineering`'s packs
  read are `decisions` and `glossary`, which kickoff writes, so the plan notes
  no missing long fact and no unchecked link
  ([ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md)).
- `init --yes` in a script now installs twelve packs instead of six; a script
  that wants the old result passes `--core-only`.
- `core` is still installed by `init` only
  ([ADR 0088](0088-core-is-installed-by-init-only.md)). `adopt` does not change:
  it offers neither bundle, because none of their packs has a `detect`.
- The CLI's test fixture catalog holds `software-engineering` and its packs.

## Alternatives considered

- **Always install core and software-engineering, with no question.** Rejected:
  a person who wants only the process packs, such as for a project with no code,
  could not say so without removing six packs afterwards.
- **Kickoff always adds software-engineering.** Rejected: a person who skips
  kickoff, or stops before phase 6, still gets no engineering packs, and kickoff
  is the wrong place for a default every project with code needs.
- **Keep core only.** Rejected: the environment is not ready to use for the
  person who does not know which bundle to add.
- **No flag for core only.** Rejected: a scripted run could then not get core
  only, and a boolean option is how other commands take such a choice.

## Related

- [ADR 0021](0021-bundles-are-subscriptions.md)
- [ADR 0037](0037-no-terminal-runs-and-command-rule.md)
- [ADR 0077](0077-what-init-checks-asks-and-writes.md)
- [ADR 0088](0088-core-is-installed-by-init-only.md)
- [CLI](../spec/cli.md#init)
- [Catalog](../catalog.md#software-engineering)
