# ADR 0101: `keelson browse`

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

With an index of categories, roles and languages
([ADR 0100](0100-the-catalog-index.md)), people need a way to see it: a tree
they can filter, and a document an agent can read for them. The catalog review
settled its scope (Q12, Q27) and a review of its design found the questions
below (Q20 to Q24).

## Decision

- **The command:**
  `keelson browse [--category <name>] [--role <name>] [--language <tag>] [--json]`.
  It reads and prints; it never writes, asks or plans, so `--yes` has no effect,
  as with `list` and `outdated`.
- **Sources (Q27):** the official catalog and local-folder sources. Without a
  keelson file it reads the official catalog. Another source is named, with no
  index.
- **Reading a git source:** one shallow fetch of the source's `HEAD` into a
  temporary bare repository, read from git's object store as a tag is, so no
  branch name is needed. The index and the manifests are read at that commit;
  versions and whether a pack can be installed come from the tags, as `add`
  reads them. A pack or version on the branch but not yet tagged is shown as not
  yet released. Nothing is cached.
- **Output:** the tree by category, then each pack with its description, its
  bundles, its roles, whether it writes in the project's language or its
  language tags, its state in this repository (installed with version and the
  bundle it came through, forked, declined, or not installed), and the command
  that adds it, `keelson source add` first when there is no keelson file. Then
  the listed outside skills, as a link with their licence. A "reading" line goes
  to standard error, in a terminal only.
- **Filters:** `--category` and `--role` must name an entry of a list; an
  unknown name is refused, naming the known ones. `--language <tag>` shows packs
  tagged with it and packs that write in the project's language.
- **`--json`:** one document, as `list --json`: arrays, names with their
  namespace, a `source` with name, location and kind, `unverified`, and
  `unreachable` entries as `adopt` reports them.
- **Exit codes:** `2` for a positional argument or an unknown option; `1` when
  no source can be read, with nothing on standard output under `--json`; a
  source that cannot be read among others gets a line and changes nothing.
- **Untrusted text.** Every string from an index or a manifest is cleaned before
  it is printed or put in the JSON document: control characters, terminal escape
  sequences and bidirectional-override characters are removed, and lengths are
  capped. Identifiers, URLs, commits and licences must match their patterns or
  the entry is left out with a note. Each entry carries `unverified` for a
  source that is not official.

## Consequences

- A second way of reading a git source, from its branch, which
  [ADR 0096](0096-init-lists-the-catalogs-bundles.md) declined for `init`. It is
  acceptable here because `browse` only displays: installing still resolves tags
  and checks hashes, and what is on the branch but not tagged is marked.
- `browse` is the third command that needs network and git, after `add`,
  `update`, `repair` and `outdated`.

## Alternatives considered

- **Read the newest tag of every name, as `init` does.** Rejected: one fetch per
  name does not scale past a few dozen packs.
- **A cache under the home folder.** Rejected: keelson stores nothing outside
  the repository.

## Related

- [ADR 0016](0016-curated-catalog-plus-git-sources.md)
- [ADR 0037](0037-no-terminal-runs-and-command-rule.md)
- [ADR 0102](0102-find-packs.md)
- [CLI](../spec/cli.md#browse)
