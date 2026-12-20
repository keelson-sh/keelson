# ADR 0089: Bundle setup packs

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Phase 6 of [kickoff](../product/kickoff.md#handoff-to-scaffolding) applies the
conventions of the bundles it added "by following their skills".
[ADR 0079](0079-kickoff-scratch-folder-resume-and-scaffold.md) found that no
bundle has a skill that sets up lint, format or CI, so until now a new project
got only the generator's own setup and the CI step that runs `verify`. It left
writing such skills to the catalog, without saying where they live or how
kickoff finds them.

Of the five bundles, two set up tools: `web-frontend` (TypeScript and React) and
`backend` (Python and Django). `core`, `software-engineering` and
`websites-marketing` hold practices and writing, not tool conventions.

## Decision

- **Own packs.** A bundle's setup lives in its own pack, named `<bundle>-setup`,
  with one `manual` skill of the same name. The bundle lists the pack.
- **Two setup packs.** The official catalog adds:
  - `web-frontend-setup`: sets up ESLint, Prettier and `tsc` in strict mode, and
    a CI workflow that runs the project's check and keelson's `verify`.
  - `backend-setup`: sets up ruff and pytest, and the same CI workflow.

  Each writes the `testing-conventions` long fact
  ([ADR 0090](0090-testing-conventions-is-a-shared-long-fact.md)) and lists it
  in `facts.writes`
  ([ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md)).

- **No setup for the other bundles.** `core`, `software-engineering` and
  `websites-marketing` have no tool conventions, so they get no setup pack.
- **Kickoff follows the convention.** In phase 6, for each bundle it added,
  kickoff follows the `<bundle>-setup` skill when that skill is installed. When
  it is not, kickoff does what ADR 0079 says: the generator's own setup stays,
  kickoff writes the `commands` facts from what the generator produced, and it
  adds the CI step that runs `verify` after a yes.
- **No format change.** The convention is a naming rule that the
  [catalog](../catalog.md#bundle-setup-packs) records. The bundle manifest and
  the pack manifest do not change, and the CLI does not know about setup packs.

This supersedes in part ADR 0079's consequence that bundles have no setup skills
yet.

## Consequences

- A new web frontend or Python backend gets its lint, format, type check, test
  runner and CI from the bundle's setup skill, not only from the generator.
- Each setup pack can be measured, forked and removed on its own, as
  `first-backlog` can ([ADR 0026](0026-first-backlog-is-optional.md)). Removing
  it leaves the files it set up, which belong to the project.
- A setup pack is manual, so installing its bundle in an existing repository
  changes no file until someone runs the skill.
- A third-party or forked bundle gets the same behavior from kickoff by naming
  its setup pack `<bundle>-setup`.
- The two packs are written in the catalog repository, not here.

## Alternatives considered

- **One generic `project-setup` pack.** Rejected: it would hold every stack's
  tools in one skill, load them all for any project, and could not be removed or
  measured per stack.
- **The setup skill inside the language packs**, such as `typescript` or
  `python-django`. Rejected: those packs hold rules and skills that apply on
  every change, while setup runs once; a team that only wants the rule would get
  the setup too.
- **A `setup` field in the bundle manifest** naming the setup skill. Rejected:
  it changes the bundle format for something a naming convention settles, and
  the CLI has no use for the field.

## Related

- [ADR 0006](0006-small-packs-and-bundles.md)
- [ADR 0026](0026-first-backlog-is-optional.md)
- [ADR 0079](0079-kickoff-scratch-folder-resume-and-scaffold.md)
- [ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md)
- [ADR 0090](0090-testing-conventions-is-a-shared-long-fact.md)
- [Catalog](../catalog.md#bundle-setup-packs)
- [Kickoff](../product/kickoff.md#handoff-to-scaffolding)
