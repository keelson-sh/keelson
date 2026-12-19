# Kickoff's documents

Every document is written in the language recorded as `language.prose`, however
the interview is held. Read this file before you write any of them.

| File                         | Name in `docs` | Written                                                     |
| ---------------------------- | -------------- | ----------------------------------------------------------- |
| `docs/glossary.md`           | `glossary`     | From phase 2, as domain words come up                       |
| `docs/decisions.md`          | `decisions`    | From the first decision on, one entry appended per decision |
| `docs/brief.md`              | `brief`        | Phase 5                                                     |
| `.agents/project/facts.json` |                | Phase 0 (`language.prose`), phase 5 and phase 6             |
| `.kickoff/progress.md`       |                | At the end of every phase; deleted when kickoff ends        |

## Registering a document

When you first write a document, register it in the facts file's `docs` map so
other skills find it: the glossary as `docs.glossary`, the decision log as
`docs.decisions`, the project brief as `docs.brief`. Use keelson's `facts set`
command, run the way the user ran keelson before:

```
keelson facts set docs.glossary docs/glossary.md
```

If a document already exists, add to it. Do not replace it without a yes.

## `docs/glossary.md`

A heading with the project's name, then one entry per domain term:

```
**Order** — a customer's confirmed purchase. Not a cart, which is unconfirmed.
Avoid: "transaction".
```

The definition says what the word means in this project and what it is not.
"Avoid" names the words that mean the same thing and should not be used. Use the
glossary's words in every question and document from then on.

## `docs/decisions.md`

Append-only. Number the entries in order, date them, and never rewrite one: a
changed decision is a new entry that names the one it replaces.

```
## D7 (2027-01-12): payments go through the provider's hosted checkout
Why: no card data touches our server, and the shop is small.
Rejected: a custom payment form (compliance work), cash on delivery only.
```

A decision deferred on purpose is an entry too: what was deferred, why, and
until when.

## `docs/brief.md`

```
# <name>
## What it is
## Who it is for
## Scenarios
## Not in the first version
## Chosen look and flow
## Assumed
## Open questions
```

- **What it is:** the paragraph the user said yes to in phase 1, as agreed.
- **Who it is for:** the people who use it, in the user's words.
- **Scenarios:** numbered, each a short story from phase 2.
- **Not in the first version:** everything deferred on purpose.
- **Chosen look and flow:** the chosen mock or mix from phase 3, described in
  words, with each rejected variant and why. When phase 3 built no mocks, say
  why.
- **Assumed:** every answer you took without asking, for the user to confirm or
  correct.
- **Open questions:** what is still undecided, and who decides it.

Length follows depth mode: one page for small, two to three pages for full.

## `.kickoff/progress.md`

Rewrite it at the end of every phase. It is what a later session resumes from.

```
# Kickoff progress
Phase reached: 3 (Show) complete; next: 4 (Decisions)
Audience mode: plain    Depth mode: full
Interview language: <language>

## Agreed
- Phase 1: <the confirmed paragraph>
- Phase 2: scenario 1 <one line>, ...
- Phase 3: chose variant B (<what it is>); rejected A (<why>), C (<why>)

## Open
- <question>, deferred until <when>

## Assumed
- <answer taken without asking>
```
