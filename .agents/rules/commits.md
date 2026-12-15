---
description:
  Branches, commits, privacy and what must pass before a commit. Read before you
  commit.
always: true
---

# Commits

- Never commit on `master`. Work on a branch named `<type>/<topic>`, such as
  `feat/install`.
- Use Conventional Commits: `<type>(<scope>): <summary>`, lowercase, no full
  stop. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `build`, `ci`,
  `chore`, `style`. Scopes follow the source folders: `cli`, `formats`, `hash`,
  `runner`, `validator`, or the area of docs, such as `adr` or `spec`. The body
  says why, not how.
- One logical change per commit, each one verified. Before committing, run
  `npm run check` (format check, lint, type check, build, tests with coverage)
  and show its result.
- Privacy: nothing in this repository may mention another project, team or
  person of the user's. Use neutral example names (`example-pack`, `acme`,
  `services/api`). Check the staged diff for such names before every commit.
- Push, open a pull request, merge or publish only when the user asks for that
  action. Never touch the global git config.
