---
name: first-backlog
description:
  Writes a short ordered list of small tasks for a new project's first
  milestone, each sized for one session, with a one-line outcome and how to tell
  it is done. Use after the project brief is confirmed and the project is
  scaffolded, when the user wants a first backlog.
disable-model-invocation: true
metadata:
  opencode/autoinvoke: false
---

# First backlog

Turn the confirmed project brief into the next few steps: a short, ordered list
of small tasks that together reach the first milestone. Nothing more. There is
no tracking, no phases, no estimates and no assignment. After this list, the
team plans however it likes.

## Before you start

Read the project brief (`docs.brief`), the decision log (`docs.decisions`) and
the glossary (`docs.glossary`). If the brief is missing, or the user has not
said yes to it, stop: a backlog built on an unconfirmed brief plans the wrong
thing. Say what is missing and offer to come back once the brief is confirmed.

Look at the project as it is now. Do not plan a task the scaffold already did.

If the project already has a backlog (`docs.backlog`), show it and ask whether
to replace it, add to it or leave it. Do not overwrite it without a yes.

## The first milestone

Name the first milestone in one sentence: the smallest version a real person
could use for the first scenario in the brief. Take it from the brief's "What it
is" and its scenarios, not from your own idea of the product. Leave out
everything under "Not in the first version".

Play the sentence back to the user and wait for a yes before you list tasks.

## The tasks

- **Ordered.** Each task can start once the tasks above it are done. Put the
  task that makes the first scenario run end to end, however roughly, near the
  top.
- **Sized for one session.** A task an agent and the user can finish, review and
  commit in one sitting. If a task needs "and" to describe it, split it.
- **One outcome each.** One line saying what is true when the task is done, in
  the user's terms and the glossary's words, not in implementation steps.
- **Checkable.** One line saying how to tell it is done: what to run, open or
  click, and what to see. Prefer a check anyone can repeat.
- **Few.** Usually five to twelve tasks. More than that means the milestone is
  too big: say so, and propose a smaller one.
- **Decided only.** A task never settles an open decision. When a task needs a
  decision the decision log does not have, put the question to the user, or list
  the task last with the open question named.

## Write it down

Show the list and ask for a yes. Change it as the user asks.

Then write it to `docs/work/planned/first-milestone/README.md`, in the language
recorded as `language.prose`, in this shape:

```
# First milestone: <the sentence>

1. **<task title>**
   Outcome: <what is true when it is done>
   Done when: <how to tell>
2. ...
```

Register the file in the facts file's `docs` map as `backlog`, so other skills
find it as `docs.backlog`. Add its line to `docs/work/planned/README.md` and,
when that folder is new, the folder's line to the project's documents index
(`docs.index`), creating each index when it does not exist yet. When the first
task starts, the milestone's folder moves to `docs/work/in-progress/`. Leave the
brief, the decisions and the glossary as they are.

The skill ends here. Do not start the first task unless the user asks.
