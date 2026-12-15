---
name: record-decision
description:
  Records a design decision as an ADR in docs/adr and updates the spec pages it
  affects. Use when the user settles a question the docs left open, or agrees to
  change the design.
---

# Record a decision

1. Find the next free number in `docs/adr/` and name the file
   `NNNN-short-title.md`.
2. Copy the template from `docs/adr/README.md`: Context, Decision, Consequences,
   Alternatives considered, Related. Set the status to `Accepted` and the date
   to today.
3. Write the context as the problem, the decision in the present tense as what
   keelson does, and every option the user turned down under "Alternatives
   considered", with the reason.
4. Add a row to the index table in `docs/adr/README.md`.
5. Update every spec page the decision changes, and link the new ADR from each.
6. If the decision replaces an earlier ADR, set that ADR's status to
   `Superseded by ADR NNNN` and link both ways. Otherwise leave accepted ADRs as
   they are.
7. Commit the ADR, the spec changes and the code that depends on them together.

Write only what the user decided. If writing it raises a new question, ask the
user before recording an answer.
