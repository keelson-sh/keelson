# ADR 0099: Small indexed documents

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Kickoff wrote three documents, `docs/brief.md`, `docs/decisions.md` and
`docs/glossary.md`, and the decision log grew by one entry per decision. In the
maintainer's kickoff run on Codex, the log held a dozen decisions before
phase 3. For a small project that is fine; as a project grows, one long file per
document is a file nobody reads. A layout the maintainer uses elsewhere keeps
the living product docs as a book of small pages in folders, each folder with an
index, and moves work from plans to in-progress to the book when it ships.

The same run showed three more gaps: questions with options were asked as text
to type an answer to, no question was asked about the brand before the mocks,
and the interface language did not lead to any proposal of language packs.

## Decision

- **Documents are small files in indexed folders.** The official packs write:

  ```
  docs/
    README.md            the map of the documents (docs.index)
    product/
      README.md          the project brief (docs.brief)
      brand.md           assets, colours, type, images, tone (docs.brand)
      scenarios/         one file per scenario
    decisions/           one file per decision; README.md is the index (docs.decisions)
    glossary.md          (docs.glossary)
    work/
      planned/           work not started; the backlog (docs.backlog)
      in-progress/       work being built, one folder each
  ```

- **One file per decision.** `docs.decisions` names the index; each decision is
  `docs/decisions/<nnnn>-<slug>.md`, never rewritten, with a row in the index.
- **Work moves forward:** `work/planned/` to `work/in-progress/` when building
  starts, and into `product/` when it ships, when its folder is deleted.
- **A layout of the project's own wins:** paths in the `docs` map are used as
  they are.
- **The CLI does not change.** A long fact is still a Markdown file; it may be a
  folder's index. Two shared names join the table: `index` and `brand`.
- **In the catalog:** `working-agreements` gets a scoped `docs-layout` rule for
  `docs/**` and writes decisions one per file; kickoff writes the layout and
  asks about the brand in phase 3 before the mocks; phase 6 proposes packs for
  the interface language and other facts as well as the stack; `grilling` uses
  the agent's question tool with choices to pick from when it has one;
  `first-backlog` writes into `work/planned/`; the skills run
  `npx --yes @keelson-sh/keelson`, so npx does not stop to ask.

## Consequences

- No document grows without bound; a reader starts at `docs/README.md`.
- Every pack that reads `docs.decisions` reads the index, then the decisions it
  needs.
- `core`'s passive context cost rises from about 640 to about 716 tokens, for
  the `docs-layout` line in the rule index.
- A project kickoff set up before this keeps its single files; the `docs-layout`
  rule leaves a layout of the project's own as it is.

## Alternatives considered

- **Keep single files.** Rejected: they grow into files nobody reads.
- **One decision log, split by year or by topic.** Rejected: a file per decision
  is easier to link from code, reviews and other decisions, and never needs
  splitting.
- **Put the work lifecycle off.** Rejected by the maintainer: the backlog is the
  first piece of work, and it needs a home in the layout from the start.

## Related

- [ADR 0078](0078-backlog-is-a-shared-document-name.md)
- [ADR 0082](0082-quiet-install-for-packs-that-fill-each-other.md)
- [ADR 0090](0090-testing-conventions-is-a-shared-long-fact.md)
- [Project layer](../spec/project-layer.md#long-facts)
