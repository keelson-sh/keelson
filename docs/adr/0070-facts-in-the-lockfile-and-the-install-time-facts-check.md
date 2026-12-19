# ADR 0070: Facts in the lockfile and the install-time facts check

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

A pack names the facts it needs in its manifest: `facts.requires` for short
facts it cannot work without, and `facts.reads` for long facts and optional
short facts ([Pack format](../spec/pack-format.md#fields),
[ADR 0035](0035-hash-inputs-consent-optional-facts.md)). When a pack is added or
updated, keelson compares its needs with the facts file, and `keelson facts`
shows the facts file against what installed packs need at any time
([Project layer](../spec/project-layer.md#install-time-facts-check)).

The docs left five things open:

1. `keelson facts` must know each installed pack's needs, but the lockfile did
   not record them and `pack.json` is not installed.
2. A monorepo can set a fact only under a workspace
   ([ADR 0020](0020-one-install-per-monorepo.md)). Whether such a fact counts as
   set was not said.
3. The spec said only that keelson "offers to ask for the value there and then,
   with a plain prompt".
4. Which missing facts `update`'s plan names: all of them, or only those a new
   version newly requires.
5. What counts as a missing long fact.

## Decision

**Facts in the lockfile.** "Each pack's lockfile entry gets an optional
`facts: { requires, reads }`, written by `add` and `update`, as MCP entries
(ADR 0051) and hooks and checks (ADR 0056) already are. Everything stays
offline. Packs locked before this change show no needs until their next update."

- The entry records the manifest's `facts` as it gives them, each list only when
  it is not empty, and the field only when one list is present.

**Set means set at the root.** "A fact counts as set only when the root has it,
since files outside every workspace fall back to the root. The plan reports it
as missing at the root, and the prompt writes the root value."

**The prompt.** "One yes/no question, \"Enter the missing facts now?\", then a
plain text prompt per missing short fact. An empty answer leaves that fact
unset. For `stack.manifests`, the answer is split on spaces into items, as
`facts set` does. The answers are written in the same plan."

- Only an interactive run asks. With `--yes`, without a terminal or in CI, the
  plan reports each missing fact, and the exit code does not change for it: a
  missing fact never stops the install.
- An answer the facts file does not allow leaves that fact unset, with a
  warning.

**Which packs update checks.** "Every missing required fact of each pack whose
version or content the plan changes, including facts a new version newly
requires. Packs the plan leaves alone are not checked."

**Missing long facts.** "Missing means the name has no entry in the root `docs`
map. It is reported and never prompted for. The file the entry points at isn't
checked in v1."

- `keelson facts` exits 0 in every case where it only reports, as `agents` does.
- With `--json`, the plan of `add` and `update` holds the facts that stay
  missing as `missingFacts`, each with its `key` (`docs.<name>` for a long
  fact), the `packs` that need it and `long`.

## Consequences

- `keelson facts` and the install-time check read only the repository, and work
  offline.
- A lockfile written before this change has no `facts` in its entries, so those
  packs show no needs until they are next updated.
- A fact a monorepo sets only per workspace is reported at every install, until
  the root has a value.
- A missing short fact can be filled in during an install without a second
  command, and a facts file that is not valid is not checked, with a warning,
  rather than stopping the install.

## Alternatives considered

- **Read the manifests from the sources.** Rejected: it needs git or the
  network, and `keelson facts` would fail offline.
- **Show the facts file only.** Rejected: `keelson facts` could not say what the
  installed packs need, which is its purpose.
- **A fact is set if the root or any workspace has it.** Rejected: files outside
  that workspace fall back to the root, which has no value.
- **Report per workspace.** Rejected: a workspace that does not set a fact uses
  the root value, so the root is the one place that must have it.
- **A text prompt per fact with no yes/no first.** Rejected: a person who does
  not have the values at hand would have to answer every prompt.
- **On update, only facts the new version newly requires.** Rejected: a fact
  still missing from an earlier install would go unmentioned.
- **Also report a `docs` entry whose file does not exist.** Rejected for v1: the
  entry is what keelson can check without judgment.

## Related

- [ADR 0009](0009-skills-read-facts-at-run-time.md): skills read facts at run
  time and ask for a missing one.
- [ADR 0037](0037-no-terminal-runs-and-command-rule.md): non-interactive runs
  take no decisions.
- [ADR 0069](0069-what-facts-set-accepts.md): what `facts set` accepts.
