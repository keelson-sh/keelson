# Kickoff's documents

Every document is written in the language recorded as `language.prose`, however
the interview is held. Read this file before you write any of them.

The documents are small files in folders under `docs/`, each folder with a
`README.md` index, so that none of them grows into one long file. A project that
already registers other paths in the facts file's `docs` map keeps them.

| File                              | Name in `docs` | Written                                                  |
| --------------------------------- | -------------- | -------------------------------------------------------- |
| `docs/README.md`                  | `index`        | With the first document; one line per folder or file     |
| `docs/glossary.md`                | `glossary`     | From phase 2, as domain words come up                    |
| `docs/product/scenarios/<n>.md`   |                | Phase 2, one file per confirmed scenario                 |
| `docs/decisions/README.md`        | `decisions`    | With the first decision; the index of the decision files |
| `docs/decisions/<nnnn>-<slug>.md` |                | One file per decision, from the first decision on        |
| `docs/product/brand.md`           | `brand`        | Phase 3, before the mocks                                |
| `docs/product/README.md`          | `brief`        | Phase 5: the project brief                               |
| `.agents/project/facts.json`      |                | Phase 0 (`language.prose`), phase 5 and phase 6          |
| `.kickoff/progress.md`            |                | At the end of every phase; deleted when kickoff ends     |

## Registering a document

When you first write a document that has a name, register it in the facts file's
`docs` map so other skills find it: the index as `docs.index`, the glossary as
`docs.glossary`, the decision index as `docs.decisions`, the brand as
`docs.brand` and the project brief as `docs.brief`. Use keelson's `facts set`
command:

```
keelson facts set docs.glossary docs/glossary.md
```

If a document already exists, add to it. Do not replace it without a yes.

## The indexes

`docs/README.md` says in one line each what every folder and top-level file
holds, in reading order: the brief first. Each folder's `README.md` lists its
files the same way. Add a file's line in the same step as the file.

## `docs/glossary.md`

A heading with the project's name, then one entry per domain term:

```
**Order** — a customer's confirmed purchase. Not a cart, which is unconfirmed.
Avoid: "transaction".
```

The definition says what the word means in this project and what it is not.
"Avoid" names the words that mean the same thing and should not be used. Use the
glossary's words in every question and document from then on.

## `docs/product/scenarios/`

One file per confirmed scenario, named for it, such as `buying.md`: a heading,
the numbered steps the user said yes to, and the edges decided for it with a
link to each decision. Its `README.md` lists the scenarios in order.

## `docs/decisions/`

One short file per decision, never rewritten: a changed decision is a new file
that names the one it replaces. Number the files in order, with a slug:

```
# 0007: payments go through the provider's hosted checkout

Date: 2027-01-12
Status: decided
Why: no card data touches our server, and the shop is small.
Rejected: a custom payment form (compliance work), cash on delivery only.
```

`docs/decisions/README.md` is the index: a table with the number, linked to the
file, the title, the date and the status (decided, deferred, replaced by
<number>). A decision deferred on purpose is a file too: what was deferred, why,
and until when.

## `docs/product/brand.md`

What the product looks and sounds like, from phase 3: the assets that exist and
where they are, the colours, the type for the interface language and its script,
the style of images, the tone of voice, and the sites the user likes, with what
they like in each. An answer the user did not give is listed as open, not
invented.

## `docs/product/README.md`: the project brief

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
- **Scenarios:** one line each, linked to its file in `scenarios/`.
- **Not in the first version:** everything deferred on purpose.
- **Chosen look and flow:** the chosen mock or mix from phase 3, described in
  words, with each rejected variant and why, and a link to `brand.md`. When
  phase 3 built no mocks, say why.
- **Assumed:** every answer you took without asking, for the user to confirm or
  correct.
- **Open questions:** what is still undecided, and who decides it.

Length follows depth mode: one page for small, two pages for full. The detail
lives in the linked files, not in the brief.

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
