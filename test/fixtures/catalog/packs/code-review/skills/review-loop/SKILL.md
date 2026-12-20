---
name: review-loop
description:
  Asks for a review of finished work and acts on review feedback. Briefs a
  reviewer with the requirements and the commit range, then checks each comment
  against the code before changing anything, and pushes back with reasons when
  one is wrong. Use after finishing a feature, before a merge, or when review
  comments arrive.
---

# Code review

This skill has two parts: asking for a review, and acting on one. Feedback from
any reviewer, a person or an agent, goes through the second part.

## Asking for a review

Ask for a review after you finish a feature, before a merge, and after a hard
bug fix. A review also helps when you are stuck, or before a large refactor, to
check the starting point.

1. **Fix the range.** Note the commit the work started from and the last commit
   of the work, for example the merge base with the main branch and `HEAD`.
2. **Brief the reviewer.** Fill in [reviewer-brief.md](reviewer-brief.md): what
   you built, what it should do (the requirements, the task text or the plan),
   and the two commits. Give the reviewer this brief and nothing more, not the
   history of your session, so that it judges the work and not your reasoning.
3. **Choose the reviewer.** If your agent can start a separate agent, give it
   the brief: the diff and the review stay in its context, and only the findings
   come back. Otherwise ask the user who should review. When the user asks you
   to review it yourself, read the diff again from the start with the brief, as
   if someone else wrote it.
4. **Act on the findings** as the next part describes. Fix critical issues
   before anything else, and important ones before you go on. Write minor ones
   down for later. Never skip a review because the change looks simple.

## Acting on feedback

Review feedback is a claim to check, not an order and not a compliment to
return. Check it against the code, then answer with a fix or with reasons.

1. **Read all of it** before you answer any of it.
2. **Restate each item** in your own words, as a technical requirement. If you
   cannot, ask.
3. **Check it against the code.** Is it correct for this codebase? Does it break
   something that works? Is there a reason for the current code? Does it hold on
   every platform and version the project supports? Did the reviewer see the
   whole context?
4. **Decide:** fix it, or push back with reasons.
5. **Fix one item at a time,** and run the tests after each.

### Unclear items

If any item is unclear, ask about it before you change anything. Items are often
related, and a partial reading leads to a wrong fix. Say which items you
understood and which you need explained: "Items 1, 2, 3 and 6 are clear. What do
4 and 5 mean?"

### Whose feedback it is

- **The user's.** Trusted: act once you understand it. Still ask when the scope
  is unclear.
- **Another reviewer's.** Check it carefully before acting. If you cannot check
  it, say what you would need, and ask whether to investigate, ask the reviewer,
  or go ahead. If it contradicts a decision the user made, recorded in the
  decision log (`docs.decisions`) or in the conversation, stop and ask the user
  first.

### A request for a "proper" feature

When a reviewer asks to build something out properly, search the code for what
uses it first. If nothing does, ask whether to remove it instead: "Nothing calls
this endpoint. Remove it?" If something does, build it properly.

### Order of fixes

1. Clear up every unclear item first.
2. Then fix blocking issues (breakage, security), then simple fixes (typos,
   imports), then complex ones (refactoring, logic).
3. Test each fix on its own, then check that nothing else broke.

### Pushing back

Push back when a suggestion breaks working behavior, the reviewer lacks context,
it adds a feature nobody uses, it is wrong for this stack, compatibility
requires the current code, or it conflicts with the user's design decisions.

Push back with technical reasons, not defensiveness. Ask specific questions.
Point to working tests or code. Bring in the user when the question is about the
design.

### Answering

- When an item is right, fix it and say what changed: "Fixed: the date is now
  checked before the query." The fix shows you heard it.
- Leave out praise and thanks, such as "Great point!" or "You're absolutely
  right!", and do not announce a change before you checked the item.
- When you pushed back and were wrong, say so in one line and fix it: "Checked
  it, you are right: the call does run twice. Fixing." Skip long apologies and
  defending the earlier answer.
- When you answer an inline comment on a pull request, reply in that comment's
  thread, not as a new top-level comment.

### Mistakes to avoid

| Mistake                                | Instead                                   |
| -------------------------------------- | ----------------------------------------- |
| Agreeing for the sake of it            | Restate the requirement, or just fix it.  |
| Changing code without checking         | Check the item against the code first.    |
| Several fixes at once, untested        | One fix at a time, tests after each.      |
| Assuming the reviewer is right         | Check whether the change breaks anything. |
| Avoiding pushback                      | Give the technical reason.                |
| Fixing the clear items, asking later   | Ask about unclear items first.            |
| Going ahead with what you cannot check | Say what is missing and ask.              |
