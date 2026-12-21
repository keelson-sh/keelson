# ADR 0096: `init` lists the catalog's bundles

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

`init` asked one question with two answers: the recommended set (`core` and
`software-engineering`) or `core` only
([ADR 0091](0091-init-installs-the-recommended-set.md)). The official catalog
has more bundles: `web-frontend`, `backend` and `websites-marketing`, each with
its setup pack ([ADR 0089](0089-bundle-setup-packs.md)). A person who knew they
were building a website could not pick them at `init`; they had to wait for
kickoff's phase 6 to propose them, or run `keelson add`. The agents question
already lets the person tick what they use
([ADR 0092](0092-list-prompts-through-clack.md)); the maintainer asked for the
bundles to be picked the same way.

## Decision

- **`core` is always installed.** It is not in the list, so it cannot be
  unticked; the question names its packs: "Which other packs should keelson
  install? core is always installed: kickoff, grilling, …". The list library has
  no locked entry, so a fixed line in the question stands in for one.
- **The list is the official catalog's bundles but `core`**, each at its newest
  release that is not a pre-release, by name, with its description as the hint.
  A new bundle in the catalog shows up without a keelson release.
- **Nothing is ticked.** Enter installs `core` only. So does `--yes`, and the
  plan a run without a terminal shows. This supersedes ADR 0091's default, the
  recommended set.
- **`--bundles <names>`** takes `core` and the bundles named, separated by
  commas, with or without `official/`, without asking. A name the catalog does
  not have stops `init` before anything is written, naming the bundles it has.
  `--core-only` stays; giving both is a usage error.
- **Reading the list.** A git source's tags do not say which names are bundles,
  so `init` resolves each name's newest release, as `adopt`'s suggestions do,
  eight at a time, and prints "Reading the official catalog's bundles…" in a
  terminal. It reads the list only when it asks or `--bundles` is given.

## Consequences

- A person can start a website with `web-frontend` or `websites-marketing` from
  `init`, and kickoff's phase 6 proposes only the stack bundles not yet
  installed.
- `init --yes` installs six packs instead of twelve, and a script that wants the
  engineering packs passes `--bundles software-engineering`.
- Against the real catalog, `init --yes` took about 11 seconds and
  `init --yes --bundles web-frontend` about 25; resolving the names one at a
  time took about 50 seconds before the eight-at-a-time reading.
- A person who presses Enter gets no engineering packs. The
  `software-engineering` entry's description says what it has, and kickoff's
  phase 6 still proposes it.

## Alternatives considered

- **Tick `software-engineering` by default.** Rejected by the maintainer: the
  person chooses what to add beyond `core`.
- **A fixed list of bundles in keelson.** Rejected: a new catalog bundle would
  need a keelson release to appear.
- **Fetch the catalog's default branch once and read its `bundles/` folder.**
  Rejected for now: one fetch instead of one per name, but a second way of
  reading a source next to the resolver, and a bundle on the branch may not be
  released yet.
- **Keep only `--core-only` for scripts.** Rejected: a script could not install
  a stack bundle at `init`.

## Related

- [ADR 0077](0077-what-init-checks-asks-and-writes.md)
- [ADR 0088](0088-core-is-installed-by-init-only.md)
- [ADR 0091](0091-init-installs-the-recommended-set.md)
- [ADR 0092](0092-list-prompts-through-clack.md)
- [CLI](../spec/cli.md#init)
