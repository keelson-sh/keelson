---
description:
  How the design docs, questions and decisions work. Read before any change.
always: true
---

# The design docs are the spec

- `docs/` is the specification. Do not change what keelson does. Start at
  `docs/README.md` and read only the pages the task needs.
- When the docs are ambiguous, contradict each other, or are silent on something
  the task needs, ask the user. Never guess, and never pick a default the docs
  do not give.
- How to ask: first read the code, docs and git history, and never ask what they
  answer. Ask one question at a time, with options and your recommendation
  first, with its reason. Wait for the answer before work that depends on it;
  carry on with work no answer could change.
- Every decision the user makes becomes an ADR in `docs/adr/`, with the spec
  pages it affects updated, in the same commit as the code that depends on it.
  Use the `record-decision` skill. Change docs only after the user agrees.
- A question nobody has answered yet is written down, not filled in: in the
  "Open questions" section of the spec page it belongs to, or in
  `docs/risks.md`.
- When the user corrects how you work, record the correction in the matching
  rule or skill in the same change. The chat and an agent's memory are not the
  record.
- Work only inside the roadmap stage the user named (`docs/roadmap.md`). Do not
  start the next stage, even when it looks quick.
- Before you finish, compare the decisions made in the conversation with the
  diff: a decision that is not written down is unfinished work. Report what you
  ran and its output, and name any assumption that remains.
