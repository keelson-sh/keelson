# ADR 0082: A quiet install for packs that fill each other in

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Every fresh `keelson init` ended with four notes and three warnings that were
not true for the project.

- **The notes.** The install-time facts check notes each long fact a pack reads
  that has no entry in the facts file's `docs` map
  ([ADR 0070](0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)).
  The core bundle's packs read `brief`, `decisions`, `glossary` and `backlog`,
  and kickoff writes and registers exactly those documents
  ([kickoff](../product/kickoff.md#output-documents),
  [ADR 0078](0078-backlog-is-a-shared-document-name.md)). A manifest had only
  `facts.requires` and `facts.reads`, so keelson could not tell that a pack
  fills a name later.
- **The warnings.** Install validates each pack on its own, so a link into
  another pack cannot be checked and is reported as `link-unchecked`
  ([Validator](../spec/validator.md#triggers-and-links)). Kickoff links to
  grilling and first-backlog, and discover to grilling, which the same plan
  installs.

The watched kickoff with a non-technical person comes after the first release,
and this output is the first thing that person sees.

## Decision

Both are made quiet before 0.1.0.

- **`facts.writes`.** A manifest may list, under `facts.writes`, the long-fact
  names its skills create and register in the `docs` map. Only long-fact names
  are allowed there: a short fact key is a `manifest-field` error. The lockfile
  records `writes` in the pack's `facts`, next to `requires` and `reads`. A
  lockfile written before the field existed has no `writes` and stays valid.
- **The facts check.** A long fact that a pack in the same plan or in the
  lockfile, a fork included, lists in `facts.writes` is not reported missing. A
  pack the plan installs counts as the plan installs it, not as the lockfile had
  it. A long fact that no such pack writes is still reported.
- **Links at install.** A `link-unchecked` finding is not shown when the linked
  file belongs to a pack the finding names as a dependency and that pack is in
  the same plan or in the lockfile, with the file. A fork stands in for its
  pack. A link to a pack in neither, or to a file the pack does not have, is
  still reported. A `link-unchecked` finding carries the link's target and the
  dependencies it may belong to as `link`, so install can check this.
- The field works for forks and third-party packs as for official ones. The
  official catalog declares it later: kickoff, first-backlog and the setup packs
  that write `testing-conventions`.

## Consequences

- With kickoff and first-backlog declaring what they write, a fresh `init`
  prints neither the four notes nor the three warnings.
- Installing `first-backlog` alone in a repository without a backlog no longer
  notes that `docs.backlog` has no entry, as
  [ADR 0078](0078-backlog-is-a-shared-document-name.md) said: the pack declares
  that it writes it.
- `keelson validate --json` shows `link` on each `link-unchecked` finding.
- `keelson facts` still lists every long fact installed packs read, written or
  not.

## Alternatives considered

- **Quiet the links only.** Rejected: the four notes stay on every fresh `init`,
  and they tell a new user to set paths for documents kickoff is about to write.
- **Leave it as it is.** Rejected: seven lines that are not true for the project
  end the first command a new user runs.
- **Hard-code `official/kickoff` in the CLI.** Rejected: the CLI would name one
  pack, and a fork or a third-party pack could not say the same thing.
- **No long-fact notes on install.** Rejected: the note is true where no
  installed pack fills the name, and dropping it hides that case.

## Related

- [ADR 0070](0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)
- [ADR 0077](0077-what-init-checks-asks-and-writes.md)
- [ADR 0078](0078-backlog-is-a-shared-document-name.md)
- [Pack format](../spec/pack-format.md#fields)
- [Project layer](../spec/project-layer.md#install-time-facts-check)
- [Validator](../spec/validator.md#triggers-and-links)
