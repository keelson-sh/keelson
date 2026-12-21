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

- Write each decision as a file of its own in the project's decision folder.
  `docs.decisions` names the folder's index, by default
  `docs/decisions/README.md`. Name the file with the next number and a short
  slug, such as `docs/decisions/0007-hosted-checkout.md`, and add a row to the
  index with its number, title, date and status. When `docs.decisions` names a
  single log file instead, add an entry to it. When the project has neither, ask
  the user where decisions belong, then record the answer as `docs.decisions` in
  the facts file.
- Write it in the same change as the work that depends on it, not later.
- Each decision says what was decided, the date, why, and the options the user
  turned down. Keep it to a few lines.
- Do not rewrite an earlier decision. Add a new one that replaces it, say which
  one it replaces, and mark the earlier one as replaced in the index.
- When the user corrects how you work, update the rule or skill that covers it
  in the same change. If the rule or skill is read-only, write the correction
  where the project keeps its own rules.
- Write an unanswered question down as open. Do not fill it in with your own
  answer.
- Before you finish, compare the decisions in the conversation with your change.
  A decision that is not written down is unfinished work.
