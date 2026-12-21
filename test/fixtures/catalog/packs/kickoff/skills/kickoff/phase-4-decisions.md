# Phase 4: Decisions

Settle everything an engineer settles before starting: the stack, hosting, data,
sign-in, payments, languages and the rest. Read
[decision-checklist.md](decision-checklist.md) and take the section for every
project plus the section for this kind of project. Drop an item only when the
brief makes it not apply, and say which ones you dropped and why.

## Facts first

Look up what can be looked up before you ask: which official generator a stack
has and what it sets up, what a hosting option costs, what runs where the user
wants it to. Never ask the user for a fact. Choices are the user's: never settle
one yourself.

## How to ask

- **Depth mode small:** propose a default for every item, each with its reason
  in one sentence, as one list to accept. The user says yes to the list, or
  names the items to change, and you discuss only those.
- **Depth mode full:** discuss each item.
- **Plain mode:** give a recommended default with a one-sentence reason, in
  everyday words. The user says yes or asks why. Do not list options the user
  has no way to weigh.
- **Technical mode:** give direct choices with their trade-offs, as numbered
  rounds of the open set.

Prefer what fits the scenarios and the user's size: the smallest setup that
serves the first version, mainstream tools with an official generator, and as
few running costs as the project allows.

## Recording

Each item ends in one of three states: decided, defaulted with the user's
agreement, or deferred with a reason. Write each as a decision file with its row
in the decision index as it is settled, in the form in
[documents.md](documents.md); a deferred item names why and until when. The
stack's choices (its language and framework, the package manager and the
official generator) are needed in phases 5 and 6, so make sure they are decided
or explicitly defaulted.

## Complete when

No checklist item is unanswered: each is decided, defaulted with the user's
agreement, or deferred with a reason. Write the progress file, then read
[phase-5-write-up.md](phase-5-write-up.md).
