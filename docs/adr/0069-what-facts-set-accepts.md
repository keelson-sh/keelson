# ADR 0069: What `facts set` accepts

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

`keelson facts set <key> <value>` sets a fact in the facts file
([CLI](../spec/cli.md#facts)). The spec showed only a string fact at the root,
such as `facts set commands.test "npm test"`. The facts file also holds a list
(`stack.manifests`), the paths of long facts (`docs.<name>`) and per-workspace
values under `workspaces` ([Project layer](../spec/project-layer.md)). The spec
did not say whether `facts set` can write these, or how.

## Decision

"Any fixed short key or `docs.<name>`. A list key takes every argument after the
key as one item each
(`facts set stack.manifests package.json api/package.json`); other keys take
exactly one value. `--workspace <path>` sets the value under
`workspaces.<path>`, which must be a folder in the repository. `schema` and
`workspaces` themselves are refused, as are keys outside the fixed set."

- **Keys.** A key is a short fact key from the fixed set
  ([Short fact keys](../spec/project-layer.md#short-fact-keys)), or
  `docs.<name>` with a long-fact name. `schema`, `workspaces`, a group such as
  `commands` and every other key are refused.
- **Values.** `stack.manifests`, the one list key, takes every argument after
  the key as one item, and the list replaces the one in the file. Every other
  key takes exactly one value; more or fewer is a usage error. The value must be
  one the facts file's schema allows, such as a relative path for `docs.<name>`.
- **Workspaces.** `--workspace <path>` writes the value under
  `workspaces.<path>`. The path is from the repository root, with `/`
  separators, and must name a folder inside the repository.
- **Writing.** `facts set` is a writing command: it shows a plan and writes all
  or nothing ([ADR 0037](0037-no-terminal-runs-and-command-rule.md)). It creates
  the facts file with `schema: 1` when the file is missing, and keeps every
  other key of an existing file. A value that is already set changes nothing.

## Consequences

- Every fact keelson defines can be set from the command line, at the root and
  per workspace, without editing JSON by hand.
- A value with spaces is one argument, quoted in the shell. A list item cannot
  be given with a space-separated list in one argument.
- Keys outside the fixed set still load from a hand-edited file as a warning
  ([ADR 0033](0033-file-format-details.md)); `facts set` does not write them.

## Alternatives considered

- **Strings only at the root.** Lists, docs paths and workspaces would be edited
  by hand. Rejected: the facts that differ most across a monorepo are workspace
  values, and they would get no command.
- **JSON values with any path,** such as
  `facts set stack.manifests '["package.json"]'` or
  `facts set workspaces.services/api.commands.test "uv run pytest"`. Rejected:
  JSON in a shell argument is easy to get wrong, and a free path lets the
  command write keys outside the fixed set.

## Related

- [ADR 0009](0009-skills-read-facts-at-run-time.md): skills read facts at run
  time.
- [ADR 0020](0020-one-install-per-monorepo.md): one install per monorepo, with
  workspace facts.
- [ADR 0033](0033-file-format-details.md): the fixed set of short fact keys.
