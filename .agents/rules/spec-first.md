---
description:
  How the design docs, open questions and decisions work. Read before any
  change.
always: true
---

# The design docs are the spec

- `docs/` is the specification. Do not change what keelson does. Start at
  `docs/README.md` and read only the pages the task needs.
- When the docs are ambiguous, contradict each other, or are silent on something
  the task needs, stop and ask the user: one question at a time, with options
  and a recommendation. Never guess, and never pick a default the docs do not
  give.
- Every decision the user makes becomes an ADR in `docs/adr/`, with the spec
  pages it affects updated, in the same commit as the code that depends on it.
  Use the `record-decision` skill. Change docs only after the user agrees.
- Work only inside the roadmap stage the user named (`docs/roadmap.md`). Do not
  start the next stage, even when it looks quick.
- Report outcomes as they are: show the commands you ran and their output, and
  say plainly what failed or was skipped.
