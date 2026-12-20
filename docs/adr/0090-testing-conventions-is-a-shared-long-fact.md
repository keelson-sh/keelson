# ADR 0090: `testing-conventions` is a shared long fact

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The `testing` pack's rule says what to test and how coverage is judged, in
general terms. A project also has its own way of testing: where tests live, the
framework and runner, how tests are named, how fixtures and factories are made,
and what is mocked. The [pack format](../spec/pack-format.md#fields) already
uses `testing-conventions` as its example of a long fact in `facts.reads` and
`facts.writes`, and
[ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md) names setup
packs that write it, but the [shared names](../spec/project-layer.md#long-facts)
did not list it, and nothing said what it holds or which side wins when it and
the rule differ.

## Decision

- `testing-conventions` joins the shared long-fact names. It holds where tests
  live, the framework and runner, naming, fixtures and factories, and what is
  mocked.
- The bundle setup packs, `web-frontend-setup` and `backend-setup`, write it
  when they set up the test runner and list it in `facts.writes`
  ([ADR 0089](0089-bundle-setup-packs.md)). The user decided (2026-12-20): "It
  writes testing-conventions to docs/testing.md, or keeps an existing file and
  registers its path." The path goes into the `docs` map with
  `keelson facts set`.
- A person or an agent can write or edit it at any time, as any long fact.
- The `testing` rule lists it in `facts.reads` and reads it when it is present.
  Where the project's file and the generic rule differ, the project's file wins.
- A missing `testing-conventions` is only a note at install, as for other long
  facts ([Project layer](../spec/project-layer.md#install-time-facts-check)),
  and no note when a pack in the plan or the lockfile writes it.

## Consequences

- Official packs that touch tests agree on one name for the project's testing
  conventions.
- A project without the file still gets the generic rule.
- The validator and the CLI do not change: long-fact names are free, and the
  shared list is a convention in the docs.

## Alternatives considered

- **Required by `testing`: install warns and the rule asks for it first.**
  Rejected: the rule is useful without the file, and a repository that has not
  written it yet would get a warning and a question on every change that touches
  tests.
- **Only a registered name**, with no pack writing it. Rejected: the file would
  stay empty in most projects, and the setup packs already know the framework
  and runner they set up.
- **The file in `.agents/project/`.** Rejected (2026-12-20): the conventions are
  for people as well as agents, so the file lives at `docs/testing.md`.

## Related

- [ADR 0035](0035-hash-inputs-consent-optional-facts.md)
- [ADR 0078](0078-backlog-is-a-shared-document-name.md)
- [ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md)
- [ADR 0089](0089-bundle-setup-packs.md)
- [Project layer](../spec/project-layer.md#long-facts)
