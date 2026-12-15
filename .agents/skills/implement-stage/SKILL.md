---
name: implement-stage
description:
  Builds one stage of keelson's roadmap, from reading the docs to a stopped,
  verified branch. Use when the user asks to start or continue a roadmap stage.
disable-model-invocation: true
metadata:
  opencode/autoinvoke: false
---

# Implement a roadmap stage

Build exactly the stage the user names, and stop at its end.

## 1. Read

1. Find the stage's row in `docs/roadmap.md`: its scope and its "done when".
2. Read the spec pages that scope needs, and the ADRs they link where a reason
   matters. Read nothing else yet.
3. List what the stage needs that the docs do not fix: missing formats,
   contradictions, open questions, tooling choices.

## 2. Ask

Ask the user about each item on that list, one question at a time. Give options,
say which you recommend and why, and wait for the answer. Record each answer
with the `record-decision` skill when the code that depends on it is committed.

## 3. Build

1. Create a branch from an up-to-date `master`.
2. For each piece: write the failing test, make it pass, run `npm run check`,
   and commit with a Conventional Commit message.
3. Keep the spec and the code in step: a behaviour change and its doc change go
   in the same commit.
4. If something new comes up that the docs do not settle, go back to step 2.

## 4. Stop

When the "done when" holds, stop and report:

- each done criterion, with the command you ran and its output;
- the list of commits;
- everything that differs from the docs or still needs the user's decision.

Do not start the next stage. Do not push or open a pull request unless the user
asks.
