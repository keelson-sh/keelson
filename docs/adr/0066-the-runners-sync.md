# ADR 0066: The runner's `sync`

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

A teammate without keelson can write a skill for one repository
([User journeys](../product/user-journeys.md#write-a-skill-for-one-repository)).
Agents such as Claude Code read skills from a second skills folder, such as
`.claude/skills`, which holds generated copies
([ADR 0011](0011-generated-copies-not-symlinks.md)). The CLI spec gave the
committed runner a `sync` that "only copies project-owned skills to the second
skills folder", but that alone does not leave a repository that passes verify:
each copy's hash is in the lockfile's `adapters`, and the keelson block in
`.gitattributes` holds a line per copy, with its hash in `adapters` too
([ADR 0041](0041-keelsons-generated-files.md)).

Building it raised more questions. The runner must know which second folders the
agents need, but the lockfile names none before the first copy, or after the
agents changed. The user journey said that verify names a forgotten copy, but
verify checked only project skills that already had copies in `adapters`, so a
new skill with no copy passed. The docs also did not say whether the runner asks
before it writes, what it does below the Node floor and on a missing or invalid
file, how it exits and prints, or how large the runner may grow.

## Decision

**What it writes.** "It writes the skill copies, their hashes in the lockfile's
`adapters`, and the .gitattributes block with its hash. That is exactly what
verify needs for skills, and nothing else: no rule index, MCP or hooks. The
result passes verify."

- It writes a copy of every project-owned skill in each second skills folder the
  keelson file's agents need, and deletes the copies of project-owned skills
  that are gone, with the folders that leaves empty. The result is what
  `keelson sync` writes for those files.
- It never touches a copy of a pack-owned skill. Pack-owned files that fail
  verify are left as they are, and verify reports them.
- The rest of the lockfile stays as it is, `writtenBy`, `agentTable` and
  `notInstalled` included.

**The folders.** The runner chooses the second skills folders from the agent
table and the keelson file's agents, exactly as `keelson sync` does
([Adapters](../spec/adapters.md#skills-folders)). The runner bundle holds each
row's skills folders for that, beside its id and hooks.

**Verify catches a missing copy.** Verify, in keelson and in the runner, also
reports each file of a skill under `.agents/skills/` that no pack owns and that
has no copy in a second skills folder the keelson file's agents need, chosen as
sync chooses them, under `skill-copy-stale`. The finding's fix names both
`keelson sync` and `node .agents/keelson/runner.mjs sync`.

**It just writes.** The runner's `sync` does not show a plan or ask. It writes
all or nothing, then prints one line per file created, changed or deleted, such
as `create  .claude/skills/notes/SKILL.md`, one `remove-folder <path>` line per
folder it removes, and a summary such as
`sync: 1 file created, 2 changed, 2 deleted.` With nothing to change it prints
"Nothing to change.".

**Missing or invalid files.** When the lockfile or the keelson file is missing
or not valid, it refuses, names the file, says to run `keelson sync`, writes
nothing and exits `1`. The runner never creates either file.

**Below the Node floor** it prints one line saying sync needs Node 22 or later,
writes nothing and exits `0`, in CI too
([ADR 0031](0031-node-version-policy.md)).

**Refusals.** As `keelson sync` does, it refuses, writing nothing, when the
keelson file names an agent the agent table does not have, when a second skills
folder holds a file keelson did not write, and when a project skill it would
copy has a path that is not plain
([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)). With
such an unknown agent, verify skips only its check for project skills that have
no copy, because sync chooses no folders then; its other checks run.

**Exit codes and output.** `0` when it wrote or had nothing to change; `1` on a
refusal, printed as keelson prints an error: the message, any detail lines and
the fix; `2` for any argument. It takes no `--json`: `--json` is a usage error.

**Size.** The runner bundle may grow by about 15 KB for this.

## Consequences

- A teammate without keelson adds, changes or removes a project skill, runs
  `node .agents/keelson/runner.mjs sync`, and commits a repository that passes
  verify.
- CI fails when a project skill has no copy where an agent needs one, and the
  finding names the missing copy.
- The runner holds the code that chooses the skills folders, the all-or-nothing
  writer and the lockfile writer. `keelson sync` and the runner share the folder
  choice and the refusals, so they cannot drift apart.
- A rule, MCP entry or hook added without keelson still needs `keelson sync`.
- The runner bundle grows from about 112 KB to about 130 KB, 18.6 KB more, above
  the 15 KB first estimated.

## Alternatives considered

- **Copies only**, as the spec's wording said. Rejected: verify fails until
  someone runs `keelson sync`, so a teammate without keelson cannot finish the
  change.
- **A full project sync**: also the rule index, rule copies, project MCP entries
  and hook lines. Rejected: the runner bundle would gain the entry-file, MCP and
  hook writers.
- **Only the folders the lockfile's `adapters` lists.** Rejected: it finds no
  folder before the first copy, or after the agents changed.
- **Leave verify as it is and correct the journey.** Rejected: a forgotten copy
  would then pass CI.
- **Show a plan and ask, with a new `--yes`.** Rejected: running the command is
  the consent, and it rewrites only generated copies.
- **Exit `1` below the floor when `CI` is set**, as verify and checks do.
  Rejected: sync is a teammate's command, not CI's.
- **Create a lockfile when there is none, treating every skill as
  project-owned.** Rejected: the runner never writes the lockfile from nothing.

## Related

- [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0041](0041-keelsons-generated-files.md),
  [ADR 0049](0049-project-owned-skills-and-rules-in-stage-4.md),
  [ADR 0031](0031-node-version-policy.md),
  [ADR 0062](0062-runner-starts-on-node-12.md)
- [CLI](../spec/cli.md#the-runner),
  [Lockfile and updates](../spec/lockfile-and-updates.md#what-verify-checks)
