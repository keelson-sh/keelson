---
description:
  Where and when to write down decisions made with the user. Read before you
  finish any task in which the user decided something.
always: true
---

# Write decisions down

A decision is any choice the user makes or approves: what the project does, how
it is built, how the team works, and corrections to how you work. The chat and
your own memory are not the record. The repository is.

- Write each decision into the project's decision log (`docs.decisions`). When
  the project has none, write it into the doc that describes what the decision
  changes. When no doc fits, ask the user where decisions belong, then record
  the answer as `docs.decisions` in the facts file.
- Write it in the same change as the work that depends on it, not later.
- Each entry says what was decided, the date, why, and the options the user
  turned down. Keep it to a few lines.
- Do not rewrite an earlier decision. Add a new entry that replaces it, and say
  which one it replaces.
- When the user corrects how you work, update the rule or skill that covers it
  in the same change. If the rule or skill is read-only, write the correction
  where the project keeps its own rules.
- Write an unanswered question down as open. Do not fill it in with your own
  answer.
- Before you finish, compare the decisions in the conversation with your change.
  A decision that is not written down is unfinished work.
