# ADR 0100: The catalog index

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

People cannot find the skills that would help them, and the catalog's packs
carry no data for a browsable tree: no category, no role, nothing on language.
The [catalog review](../product/catalog-review.md) settled where that data lives
(Q10, Q26), which sources have it (Q27), how languages are shown (Q28) and how
outside skills appear (Q11, Q29). Adding fields to manifests would make every
change of category a release, since a manifest change counts as content
(`src/validator/version-checks.ts`).

## Decision

- **`catalog.json`** sits beside `packs/` in a source, under the content root
  when `keelson-source.json` names one. Format number 1. It holds only what a
  person decides:
  - `categories` and `roles`: name to a one-line description, so a source
    defines its own lists;
  - `packs`: per pack name, its `category`, its `roles` and, only for a pack
    whose craft is specific to some languages, `languages` (language tags);
  - `listed`: outside skills, each with `name`, `repository`, `path`, `commit`,
    `license`, `category`, `roles` and `description`; not installable with
    keelson.
- **Everything else comes from the packs.** Descriptions, bundles, stacks and
  invocation are read from the manifests at the same commit; versions and
  whether a pack can be installed come from the source's tags.
- **The project's language is derived:** a pack whose facts read `language.ui`
  or `language.prose` writes in the project's language. It needs no tag.
- **`keelson validate <source>` checks the file** when it exists: its format,
  that every pack has an entry, that every entry names a pack of the source,
  that every category and role an entry names is in its list, and the `listed`
  entries' fields. Unknown fields are warnings, as in the facts file, so that
  later data such as bench results does not break an older CLI.
- **A source without the file is valid.** Only `browse` needs it.

## Consequences

- A category or role changes with a commit to `catalog.json`, with no pack
  release.
- The catalog's CI checks the index through `validate . --strict`, as it checks
  the packs.
- A pack added without an entry fails the catalog's CI, so the index cannot fall
  behind the packs.

## Alternatives considered

- **Fields in each manifest.** Rejected (Q10): a release per category change.
- **Derived descriptions and versions in the file, checked for staleness.**
  Rejected (Q26): a generator and a staleness check, for data the packs and tags
  already hold.
- **A `["any"]` language value.** Rejected (Q28): a sentinel inside a list of
  tags, and derivable from facts.

## Related

- [ADR 0027](0027-adapt-third-party-skills.md)
- [ADR 0033](0033-file-format-details.md)
- [ADR 0101](0101-keelson-browse.md)
- [Pack format](../spec/pack-format.md#the-catalog-index)
