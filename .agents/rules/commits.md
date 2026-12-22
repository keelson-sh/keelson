---
description:
  Branches, commits, privacy and when a change is done. Read before you commit.
always: true
---

# Commits and done

- Never commit on `master`. Work on a branch named `<type>/<topic>`, such as
  `feat/install`.
- Use Conventional Commits: `<type>(<scope>): <summary>`. Types: `feat`, `fix`,
  `docs`, `test`, `refactor`, `build`, `ci`, `chore`, `style`. Scopes follow the
  source folders (`cli`, `formats`, `hash`, `runner`, `validator`) or the area
  of docs (`adr`, `spec`). The summary is imperative ("add", not "added"),
  lowercase, at most 72 characters, with no full stop. The body says why, and
  states any breaking change.
- One logical change per commit, each one verified.
- A change is done when each acceptance criterion is checked and `npm run check`
  (format check, lint, type check, build, tests with coverage) passes. Report
  every check as passed, failed, blocked or not applicable, with the reason. A
  skipped check is not a pass.
- A change that touches only Markdown in `docs/` or at the repository root
  cannot change what lint, the type check, the build or the tests read. For such
  a change run `npm run format:check` and
  `node .agents/keelson/runner.mjs verify`, as CI does, and report the other
  checks as not applicable. Markdown anywhere else, such as `.agents/` or
  `test/fixtures/`, is not such a change: run `npm run check`.
- Before committing, read the staged diff: no unrelated edits, no secrets, no
  lockfile churn the change did not need. Never discard changes you did not
  make.
- Privacy: nothing in this repository may mention another project, team or
  person of the user's. Use neutral example names (`example-pack`, `acme`,
  `services/api`).
- Ask before anything destructive or hard to undo. Push, open a pull request,
  merge or publish only when the user asks for that action. Never touch the
  global git config.
