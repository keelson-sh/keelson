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

- **The CI workflow follows the files, then the remote, then asks.** The user
  decided (2026-12-20): "Files, then remote, then ask: the setup skill checks
  the CI files first, then the git remote's host (GitHub or GitLab), and asks if
  both tell it nothing. It writes files, so it can't fall back to printing
  commands the way adopt does. adopt stays as it is; ADR 0089 says the two
  differ and why." The order is:
  1. The CI files present: a GitHub Actions workflow when `.github/workflows/`
     exists, GitLab CI when `.gitlab-ci.yml` exists, and both when both exist,
     as adopt does.
  2. Without CI files, the git remote's host: GitHub Actions for GitHub, GitLab
     CI for GitLab.
  3. Otherwise, the skill asks the user.

  This differs from adopt's [CI step](../spec/cli.md#adopt), which looks only at
  the files and prints the plain commands when there are none. adopt prints and
  never writes a CI file, so the plain commands are a useful answer there; the
  setup skill writes a workflow file, so it needs a CI system. In a new project
  from kickoff there is no CI file yet, so the remote is what tells the skill
  the host. adopt does not change. This decision was first recorded the same day
  as "the same way adopt picks its CI step", and corrected because adopt looks
  at files only.

- **The skill writes the facts it made true.** The user decided (2026-12-20):
  "Write both; docs/testing.md: the skill sets the `commands` facts it made true
  with `keelson facts set`, after showing them. It writes testing-conventions to
  docs/testing.md, or keeps an existing file and registers its path." The
  [short fact keys](../spec/project-layer.md#short-fact-keys) it can set are
  `commands.lint`, `commands.format` and `commands.test`. The fixed set has no
  key for the type check; whether to add one is not decided.
- **No detect.** The user decided (2026-12-20): "No detect: the setup packs come
  with the bundle or by name; an existing repo already has its own lint and CI
  setup." `adopt` does not suggest them.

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
- **GitHub Actions only** for the CI workflow. Rejected: a project on GitLab
  would get a workflow its host does not run.
- **Ask every time** which CI system to write for. Rejected: the repository
  already says which host it uses in most cases.
- **Exactly adopt's rule**, files only. Rejected: in a new kickoff project there
  is no CI file yet, so the skill would ask every time.
- **Change adopt too**, so that it also reads the remote. Rejected: it is a code
  change to adopt, which prints rather than writes and does not need it.
- **`commands` facts written only by kickoff.** Rejected: the setup skill knows
  the commands it made true, and it can also run outside kickoff.
- **`testing-conventions` in `.agents/project/`.** Rejected: the file describes
  the project's tests for people as well as agents, so it lives with the
  project's docs.
- **Detect like the language pack**, so that `adopt` suggests the setup packs.
  Rejected: an existing repository already has its own lint and CI setup.
- **A `setup` field in the bundle manifest** naming the setup skill. Rejected:
  it changes the bundle format for something a naming convention settles, and
  the CLI has no use for the field.

## Related

- [ADR 0006](0006-small-packs-and-bundles.md)
- [ADR 0026](0026-first-backlog-is-optional.md)
- [ADR 0079](0079-kickoff-scratch-folder-resume-and-scaffold.md)
- [ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md)
- [ADR 0090](0090-testing-conventions-is-a-shared-long-fact.md)
- [CLI: adopt](../spec/cli.md#adopt)
- [Catalog](../catalog.md#bundle-setup-packs)
- [Kickoff](../product/kickoff.md#handoff-to-scaffolding)
- [Project layer](../spec/project-layer.md#short-fact-keys)
