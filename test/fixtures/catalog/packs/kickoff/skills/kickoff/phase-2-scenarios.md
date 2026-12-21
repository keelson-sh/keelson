# Phase 2: Scenarios

Turn the paragraph into concrete stories. A scenario is one person doing one
thing, step by step: who they are, what they want, what they see, what they do,
and what happens.

## How many

Follow depth mode: two or three for small; for full, as many as the product has
distinct uses, usually five to ten. Start with the most common use, then the
person who runs the thing (an owner, an admin), then the rest.

## Each scenario

1. Propose the scenario as a short numbered story, using the user's own words
   from phase 1, and ask for corrections. Plain mode: one scenario at a time.
   Technical mode: the open scenarios as one numbered round.
2. Walk the edges. For each step, ask what happens when:
   - it fails: no connection, a wrong input, a payment declined, a crash;
   - there is no data yet: the first visit, an empty list, a new account;
   - two people do it at once: the last item bought twice, one edit over
     another;
   - the person stops halfway, comes back later, or wants to undo it.

   Ask only the edges that matter for this scenario. Each edge you raise is
   either decided, or deferred on purpose: deferred edges go into the brief
   under "Not in the first version" or "Open questions".

3. Play the finished scenario back and ask for a yes. Then write it to its own
   file in `docs/product/scenarios/`, in the form in
   [documents.md](documents.md), and add it to that folder's index.

## Words and decisions

- **Glossary.** When a domain word appears, such as a name the user gives to a
  thing in their world, add it to the glossary at once, in the entry form in
  [documents.md](documents.md). Register the glossary as `docs.glossary` when
  you create it. In plain mode, explain a domain term the first time you use it.
  When the user uses two words for one thing, ask which one to keep, and list
  the other under "Avoid".
- **Decisions.** When an edge case is decided, write it as a decision file in
  `docs/decisions/`, in the form in [documents.md](documents.md), and add its
  row to the decision index. Register the index as `docs.decisions` when you
  create it.

## Complete when

Each scenario has a yes, and every edge case raised is decided or deferred on
purpose. Write the scenarios and what was deferred into the progress file, then
read [phase-3-show.md](phase-3-show.md).
