---
description:
  Where the project's documents go, and how they stay small. Read before you
  create, split or move a document under docs/.
applies-to: ["docs/**"]
---

# Documents layout

The project's documents are small files in folders under `docs/`. Each folder
has a `README.md` that lists what is in it, so a reader starts there and follows
links. The facts file's `docs` map names the main ones: `docs.index`,
`docs.brief`, `docs.brand`, `docs.decisions`, `docs.glossary` and
`docs.backlog`.

```
docs/
  README.md              what is where, and what to read first (docs.index)
  product/               what the product is and does now
    README.md            the project brief (docs.brief)
    brand.md             visual identity, tone and assets (docs.brand)
    scenarios/           one file per scenario
  decisions/             one file per decision; README.md is the index (docs.decisions)
  glossary.md            the project's terms (docs.glossary)
  work/
    planned/             work not started yet; the backlog (docs.backlog)
    in-progress/         work being built, one folder each
```

- **One topic per file,** about a page. When a file grows past two pages, split
  it into a folder whose `README.md` links the parts.
- **Keep every index current.** Add, rename or remove a file and its line in the
  folder's `README.md` in the same change, and the folder's line in
  `docs/README.md` when the folder is new.
- **Work moves forward.** A piece of work starts as a folder in `work/planned/`.
  It moves to `work/in-progress/` when building starts. When it ships, write
  what the product now does into `product/`, record its decisions, and delete
  its work folder.
- **A layout of the project's own wins.** When the `docs` map names other paths,
  use those, and add new documents in the same style.
