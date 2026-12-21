# ADR 0103: `minKeelson` is enforced

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

[ADR 0015](0015-separate-cli-and-catalog-repos.md) names the format number and
`minKeelson` as the contract between the CLI and the catalog: a pack that needs
a newer CLI says so, and an older CLI tells its user to update. The manifest
schema accepted `minKeelson`, but nothing read it. A pack that used a newer
field failed on that field instead, with a message telling the user to fix the
pack's source, which a catalog user cannot do. The maintainer decided that
keelson is not published until the catalog review's first slice is built, and
that `minKeelson` is enforced before then (Q9).

## Decision

- **Checked first.** When a manifest names a `minKeelson` above the running
  CLI's version, the manifest is not checked further: one error, `min-keelson`,
  says which version the pack needs and that keelson must be updated.
- **Bundles too.** `bundle.json` accepts `minKeelson` and is checked the same
  way.
- **A pack that cannot be read from a source** gets a fix a consumer can act on:
  update keelson, and if that does not help, report the pack to its source. The
  pack author still sees each finding from `validate`.

## Consequences

- A later format addition sets `minKeelson`, and older CLIs say what to do.
- `validate` in a source with an older CLI reports `min-keelson` and nothing
  else for that pack.

## Alternatives considered

- **Tolerate unknown fields.** Rejected (Q9): it fails open; a typo such as
  `requries` would install without its dependency.

## Related

- [ADR 0015](0015-separate-cli-and-catalog-repos.md)
- [ADR 0033](0033-file-format-details.md)
- [Pack format](../spec/pack-format.md#fields)
