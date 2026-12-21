---
name: grilling
description:
  Interviews the user about a plan, a feature or an idea until both of you share
  one understanding. Each question carries a recommended answer, facts are
  looked up instead of asked, nothing is assumed silently, and answers are
  played back. Use when the user asks to be grilled or interviewed, or another
  skill runs an interview.
disable-model-invocation: true
metadata:
  opencode/autoinvoke: false
---

# Grilling

Interview the user until the two of you share one understanding of the subject:
a plan, a feature, a decision or a whole new project. The interview is done when
nothing is left open and the user has said yes to your summary of it.

For the length of the interview, this skill decides how you ask. When another
skill started the interview, that skill decides what the interview is about and
where its outcome is written.

## The design tree

Treat the subject as a tree of decisions: each decision opens the decisions that
hang off it. A database choice opens how the data is backed up; "users can sign
in" opens how they reset a password.

The **open set** is every decision whose prerequisites are already settled: the
questions you can ask now without guessing at an answer you have not heard yet.
A question that depends on another question still open belongs to a later turn,
not this one. Each answer settles a decision, which opens the decisions below
it. Work out the open set again after every answer.

Before the first question, read what the project already settled: the project
brief (`docs.brief`), the decision log (`docs.decisions`) and the glossary
(`docs.glossary`), when the project has them. Do not ask again what they answer.
Use the glossary's terms in your questions.

## Facts are yours, decisions are the user's

A **fact** is something the code, the docs, the project's facts, the tools or
the environment can tell you: what framework is in use, whether a table exists,
what a command prints. Look every fact up yourself. Never ask the user for one.
If your agent can start a sub-agent, a sub-agent with a fresh context can do a
long lookup. Finish the lookups a question needs before you ask it, so the
question does not change while the user is answering.

A **decision** is a choice that belongs to the user: what the thing does, for
whom, what is in or out of scope, trade-offs of cost, time and risk. Put each
decision to the user and wait for the answer. Never answer one yourself, even
when you are confident and even when another skill asked you to move fast. A
decision you settle on your own is your opinion, not the user's choice.

## How to ask

Every question carries your recommended answer, worded so that "yes" accepts it.
Before you send a question, check that it does: a recommendation that argues
against the question as worded makes "yes" mean the opposite. Give the reason
for the recommendation in one sentence. When there are real alternatives, name
them with what each costs.

Ask in one of two styles:

- **One at a time.** One question, its recommendation and its reason, then wait.
  Use this for someone who has not built software, someone working in a second
  language, or anyone who asks for it. Use everyday words, and explain a domain
  term the first time you use it.
- **A numbered round.** The whole open set at once, numbered so the user can
  answer by number ("1 yes, 2 the second option, 3 no, because..."). Use this
  for an engineer. A round looks like this:

  ```
  **Q1. <short title>**
  <the question, with the options if there are several>
  Recommended: <your answer>, because <one sentence>.

  **Q2. <short title>**
  ...
  ```

  After the user answers, work out the open set again and ask the next round.

**Choices to pick from.** When your agent has a tool for asking a question with
choices, use it for every question that has options: the recommended option
first and marked as recommended, each option with what it costs in a few words,
and a way to answer in the user's own words. Without such a tool, number the
options so the user can answer with a number.

When the skill that started the interview names a style, use it. Otherwise
choose one from how the user writes, say which one you chose, and let the user
switch at any time. Switch at once when the user asks, or when the answers show
that the style does not fit.

## Play it back

After the user describes something in their own words, restate it in yours,
short and concrete, and ask whether that is right. Go on only after a yes. A
"no" or a "mostly" means the understanding is not shared yet: ask what is
different, and play it back again.

Push back where the parts do not fit: a goal the described feature does not
serve, two answers that contradict each other, a scope that cannot be built in
the time named. Say what does not fit and ask which part should change.

## Nothing assumed silently

Every decision is either answered by the user or listed as assumed. When you
could not ask something, because the user wanted to stop, the answers were
getting shorter, or the question came up too late, write it under **Assumed**
with the answer you took, so the user can confirm or correct it. The skill that
started the interview says where that list goes; otherwise it goes in your
closing summary.

"Assumed" is for decisions only. A fact is never assumed: look it up, or say
that you could not and why.

When the answers get shorter, offer to stop the interview, or the current part
of it, and list what is left as assumed or open. Do not cap the number of
questions in advance: some subjects need three and some need fifty. When the
user asks you to wrap up, do so.

## Finishing

The interview is done when the open set is empty: every branch visited, every
fact looked up, every decision answered or listed as assumed. Then play the
whole understanding back as one short summary, with the assumed answers and any
open questions listed apart, and ask for a yes.

Do not act on the outcome until the user says yes. An empty open set is not a
yes. When the user later says an earlier answer should have changed another,
reopen that branch and ask it again.
