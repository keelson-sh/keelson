# ADR 0071: Forks: the lockfile entry, the name, and the fork commands

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Forking makes an installed pack project-owned, in place
([ADR 0019](0019-fork-makes-a-pack-project-owned.md)), and `fork diff` prints
its changes as a patch for its source
([ADR 0025](0025-sending-improvements-upstream.md)). The lockfile's `forks`
entry held only `from`, `version`, `commit` and `hash`. The docs said the fork's
hooks, checks and MCP entries become project-owned and keep working, and that "a
fork needs neither file, because its lockfile entry keeps its lists"
([ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md)), but not where
those lists go.

The docs also did not say:

- what "no longer carries its source's namespace" means for the fork's name and
  files;
- how a fork's hooks and checks are named and ordered in the runner's output;
- what `fork` does to the keelson file, and to a pack that is pinned, came
  through a bundle, is required by another pack, or has edited files;
- where an unmodified fork and a newer upstream version are reported;
- what `fork diff` and `fork upstream` print, how they flag lines, and their
  exit codes;
- how a fork is removed, and whether `source remove` waits for forks.

## Decision

**The fork entry.** A fork's lockfile entry is a full copy of its pack entry at
fork time: `from`, `version`, `commit` and `hash`, then the pack entry's
`requires`, `mcp`, `hooks`, `checks`, `facts` and `files`, each present when the
pack entry had it. It has no `via` and no `consent`: a fork is project-owned and
needs no script consent. `files` maps each installed path to its file hash at
fork time. Verify never checks it; it records which paths belong to the fork,
for `fork diff` and the unmodified test. Sync, the agent report, the runner,
`keelson facts` and the facts check read the lists as they read a pack's. The
hook modules and check scripts stay in `.agents/keelson/hooks/<name>/` and
`.agents/keelson/checks/<name>/`, which hold them "from installed packs and
forks".

**The name.** The fork's key in `forks` is the pack's name without its
namespace, such as `tdd`; `from` keeps the namespaced name, such as
`official/tdd`. No file moves: installed paths never hold the namespace.
`fork <pack>` takes the namespaced name. `fork diff` and `fork upstream` take
the fork's name, and also accept its `from` name. `fork` refuses, writing
nothing, when a fork of that name already exists, as when two sources each have
a pack of the name.

**Names in output.** A fork's hooks and checks are named by the fork's name:
`tdd/<id>` in text, and `"pack": "tdd"` in `checks --json`. Forks come after all
packs and before the project's own hooks and checks, sorted by name, in block
reasons, feedback messages and check findings. `fork` refuses a pack whose name
without namespace is `project`, so a fork never reads as the project's label.

**What `fork` does.**

- The name leaves the keelson file's `packs` and `pinned`.
- A forked member of a subscribed bundle counts as installed for its bundle:
  update and `add <bundle>` never offer it again, and nothing is written to
  `declined`.
- A pack another installed pack requires can be forked
  ([ADR 0022](0022-dependencies-by-name.md)). The plan notes that the dependant
  was written against the pack and that the fork stands in for it. `add` and
  `update` treat a fork's `from` as installed when they read a `requires`, and
  never install the original beside it.
- A pack with an edited or missing file, or a file added to one of its skill
  folders, can be forked, as verify's way out says. The recorded `hash` is the
  locked pack hash, the base, so those edits count as the fork's changes.
- A name that is not installed, or is already a fork, is refused with exit 1.
- `fork` is a writing command: it shows a plan, asks, and takes `--yes`. The
  pack's files are not changed. The lockfile, the runner, the AGENTS.md block,
  `.gitattributes`, the agents' config and the agent report are written again as
  sync writes them. A fork's MCP server with the name of an installed pack's
  server or of the project's is refused, as for two packs
  ([ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md)).

**`remove` and a fork's `requires`.** `remove` refuses a pack while a fork's
recorded `requires` names it, and names the fork, exactly as for an installed
pack that requires it. `remove <bundle>` refuses the same way for each of the
bundle's packs.

**Reports.** `update` and `outdated` list each fork's source, the namespace of
its `from`, and report as a note the newest version that is not a pre-release,
of any major, when it is newer than the fork's base. They report a fork whose
content hash still equals the recorded `hash` as unmodified, with the suggestion
`keelson add <from>`. `list` shows "unmodified" too, offline. Neither note
changes `outdated`'s exit code. `--json` holds
`forks: [{ name, from, version, newer?, unmodified }]`. Update never checks a
fork's base tag for having moved, because a fork is not locked. A fork whose
source is no longer in the keelson file gets a note, not an error.
`update <fork name>` and `update <from>` say it is a fork and leave it alone,
with exit 0. `update`'s usage shows it: `update [<source>/<name> | <fork>]`.

**`fork diff` and `fork upstream`.**

- Standard output is a unified patch that `git apply` takes in the source
  repository: headers `--- a/<path>` and `+++ b/<path>`, where the path is the
  source's content root, `packs/<name>/` and the path inside the pack, with
  three lines of context and line endings compared as for update's diffs. A new
  file is `--- /dev/null`, a deleted file `+++ /dev/null`, and a binary file one
  line saying that it changed.
- `fork diff` compares the fetched base version, whose commit must equal the
  recorded commit or it exits 1 showing both, with the fork's files on disk: the
  paths in `files`, and any file now in one of its skill folders.
- `fork upstream` compares the base with the newest version that is not a
  pre-release.
- Flags, in `fork diff` only: the validator's generic-content rules
  (`stated-command`, `stack-name`, `fact-unknown`, `fact-unlisted`,
  `product-name`) and `secret` run on the added lines only, with the base
  manifest's `stack` and `facts`. Each flag is printed on standard error as
  `<path>:<line> warning <rule>: <message>`, so `> tdd.patch` stays clean.
  `<path>` and `<line>` are the fork's installed file and its line, such as
  `.agents/rules/notes.md:8`, not the path in the patch. Exemption comments are
  honoured. Flags do not change the exit code.
- `--json` prints `{ patch, flags }`; `fork upstream --json` has the same shape,
  with no flags.
- No change: nothing on standard output, one line on standard error, exit 0.
  `fork upstream` with no newer version: one line saying the fork is at the
  newest version, exit 0.
- Exit 1 when the source is not in the keelson file, cannot be reached, or its
  tag is gone or moved, or when the name is not a fork. Exit 2 on bad arguments.
- A fork from a local folder reads its base from the folder only when the folder
  holds the base version with the recorded hash; otherwise exit 1.

**Removing a fork** is not built in roadmap stage 6. It is an open question
([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).
Installing the pack again, which section 5 of stage 6 settles, covers the main
journey.

**`source remove`.** Forks do not block removing their source, because they are
project-owned. `fork diff` and `fork upstream` then exit 1 saying the source is
not named, and `update` and `outdated` print a note.

## Consequences

- A fork's hooks, checks and MCP entries keep working with no file of the
  project's own, and the runner reads them offline from the lockfile.
- A fork's skills and rules are project-owned like any other: sync copies them,
  verify checks only their copies, and their `.gitattributes` lines leave the
  block.
- Until section 5 of stage 6 adds the question, `add <pack>` on a forked pack
  refuses with the name collision of [ADR 0040](0040-name-collisions.md), naming
  the fork's files.
- After a fork's files are deleted by hand, its lockfile entry still lists its
  hooks, which then allow with a warning each.

## Alternatives considered

- **A fork entry with only the hooks, checks and MCP entries, its files found by
  scanning its folders.** Rejected: rules and license files cannot be found that
  way, `keelson facts` loses the fork's facts, and the `requires` note has
  nothing to read.
- **The label `project` for a fork's hooks and checks, before or after the
  project's files.** Rejected: ids are unique only within one owner, so two
  `project/tests-exist` could print.
- **Forks sorted in among the packs by name.** Rejected: a name without
  namespace sorts in an arbitrary place among namespaced names.
- **Recording a forked bundle member as declined.** Rejected: it would hide the
  pack from its bundle for good, also after the fork is gone.
- **Reporting an unmodified fork as a verify warning.** Rejected: noise in CI.
- **Flags inline in the patch, as comments.** Rejected: `git apply` would not
  take the patch.
- **Exit 1 when a line is flagged.** Rejected: the patch is still for a person
  to review.
- **`remove` going ahead with a note that a fork requires the pack, or ignoring
  a fork's `requires`.** Rejected: a fork stands in for its pack, so its needs
  count as a pack's do.
- **`remove <fork name>`, dropping the entry and its agent config lines and
  leaving the files.** Rejected for stage 6; it stays an open question.

## Related

- [ADR 0019](0019-fork-makes-a-pack-project-owned.md),
  [ADR 0022](0022-dependencies-by-name.md),
  [ADR 0025](0025-sending-improvements-upstream.md),
  [ADR 0040](0040-name-collisions.md),
  [ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#forks),
  [CLI](../spec/cli.md#fork)
