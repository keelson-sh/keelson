# ADR 0067: Asking which to keep on a name collision with project-owned content

- **Status:** Superseded in part by
  [ADR 0107](0107-one-question-for-every-shared-name.md): `add` and `adopt`
  first ask one question for two or more names, and take `--collisions`
- **Date:** 2026-12-19

## Context

Skill and rule names are unique in a repository
([ADR 0007](0007-flat-native-layout.md)). Until now, a pack whose skill or rule
name was already used, by another pack or by project-owned content, was refused,
and the choice of which to keep was left to roadmap stage 6
([ADR 0040](0040-name-collisions.md)). Stage 6 meets the question three times:
`add` and `update` on a repository with its own skills, reinstalling a pack that
was forked ([ADR 0019](0019-fork-makes-a-pack-project-owned.md): "Installing the
original pack again meets the fork as a name collision, asks, and then replaces
the fork"), and adopt, for every skill a repository already has.

The docs did not say what the choices are, what keeping means for a pack with
several names, for a pack another pack requires, for a bundle's pack or for an
update, what replacing a fork deletes, or what a run without questions does.

## Decision

**Project-owned content** here is a skill folder or a rule file that no
installed pack owns: one the project wrote, one another tool installed, or one a
fork holds ([ADR 0071](0071-forks-entry-name-and-commands.md)).

**The question.** In a terminal, keelson asks per name: keep yours, and the pack
is not installed, or replace yours with the pack's. Keep is the default. The
question reads "The skill review of dev/example-pack is already used by your
project at .agents/skills/review/. Replace yours with the pack's?", a yes/no
question where no keeps. Before it, keelson lists the files replacing deletes or
writes over. It applies to `add`, `update`, adopt and reinstalling a fork.

- **One keep leaves the pack out.** A pack is installed whole, because its hash
  covers all its files. When the person keeps one name, the pack is not
  installed, and its remaining names are not asked.
- **A run without questions keeps yours.** With `--yes`, without a terminal or
  in CI, nothing is asked. `add` names each collision and exits non-zero,
  writing nothing. Adopt leaves the pack out and reports it.
- **Two packs sharing a name are still refused**, with no question, as
  [ADR 0040](0040-name-collisions.md) says.
- **Replacing** deletes the project's content at those paths, the whole
  `.agents/skills/<name>/` folder or the rule file, and installs the pack in the
  same plan, all or nothing. Git keeps the project's content. A
  `skills-lock.json` another tool wrote is left as it is.
- **Other paths.** A file in the pack's own folders under `.agents/keelson/`
  (`hooks`, `checks`, `licenses`) that is not the pack's, and not the replaced
  fork's, is still a `path-collision` refusal with no question.

**Required packs and bundles.**

- When a pack another pack in the plan requires is kept out, the pack that
  requires it is not installed either. In `update`, the whole unit, the pack
  with the packs it newly requires, stays at its installed version.
- A bundle's pack that is kept out is recorded under `declined` for the bundle,
  as a no to a newly offered pack is. The way back is `keelson add <pack>`.
- A bundle's pack that is left out because it requires a pack kept out is
  recorded under `declined` too, with a plan note saying why: "requires B, which
  you kept out". `keelson add <pack>` brings both back through the same
  question. This was confirmed by the user after the first build.

**`update`.** When a new version of an installed pack, or a pack it newly
requires, uses a name the project uses, an interactive run asks. Keep leaves the
pack at its installed version, named as declined in the plan, and is a decision:
it does not make the exit non-zero. A run without questions leaves it undone and
exits non-zero. `add` on an installed pack does the same.

**Exit codes.** An interactive `add` in which the person kept their content
exits 0, also when nothing is installed: keeping is a decision.

**Reinstalling a fork.** `add <from>` while a fork of that pack exists asks one
question for the fork as a whole: "dev/tdd was forked as tdd. Replace the fork
with the pack?". Before it, keelson says whether the fork is unmodified or has
changes of its own, lists each file that differs from the files recorded at fork
time, and lists every file replacing deletes or writes over. Replacing removes
the fork's lockfile `forks` entry and deletes the fork's files that the pack
does not install again: the paths its `files` records, the files added to its
skill folders, and the files in its folders under `.agents/keelson/`. The pack's
own files are written over the rest, and the pack goes back into `packs`. Git
keeps the fork's content. Keep is the default; a run without questions keeps the
fork, and `add` exits non-zero.

A fork of another pack that uses the same skill or rule name, such as the fork
`review-pack` from `other/review-pack` holding the rule a `dev` pack also has,
is project-owned content like any other. Replacing deletes only that name's
files and drops those paths from the fork's `files`; the fork stays.

**Output.** A keep shows as a plan note, such as "Kept your skill review at
.agents/skills/review/; dev/example-pack is not installed.", and a replace as a
note that git keeps the project's content. With `--json`, the report of `add`
and `update` holds `collisions: [{ pack, kind, name, path, choice }]`, where
`kind` is `skill`, `rule` or `fork`, and `choice` is `keep` or `replace`.

## Consequences

- No project-owned content is replaced without a yes in a terminal.
- A person who wants the pack's skill no longer removes their own by hand first.
- Adopt (stage 6) calls the same question, and in a run without questions leaves
  the pack out and reports it instead of exiting.
- `update` can leave a pack at an older version for as long as the project keeps
  its own content, without failing CI after an interactive keep.

## Alternatives considered

- **Only adopt and forks ask.** `add` and `update` keep refusing as
  [ADR 0040](0040-name-collisions.md) says, and the person removes or renames
  their own skill by hand first. Rejected: the same choice would work two ways.
- **Replace only with an explicit `--replace <name>` flag, nothing asked.**
  Scriptable, but adopt's journey would become a re-run with flags.
- **One question per pack, replace all or keep all.** Rejected: the decision is
  per name.
- **Install the pack without the names kept.** Rejected: the pack's hash covers
  all its files, so a partial install fails verify.
- **Ask about the other paths in `.agents/keelson/` too.** Rejected: those are
  keelson's own folders, and a stray file there is not the project's content.
- **In `update`, keep removes the pack.** Rejected: the person kept their own
  content, not asked to remove the pack.
- **Install the pack that requires a kept-out pack anyway.** Rejected: its
  requirement would be unmet.
- **Recording only the kept pack as declined, not a bundle's pack that requires
  it.** Rejected: later updates would offer that pack again, and in CI it would
  be left undone, exiting non-zero, every run.
- **Not recording a kept bundle pack as declined.** Rejected: every later update
  would offer it again, and every run without questions would exit non-zero.
- **An interactive `add` that kept something exits 1.** Rejected: keeping is a
  decision, as an interactive no to `update`'s questions is.
- **Ask per name when reinstalling a fork.** Rejected: the fork is replaced
  whole.
- **Refuse a fork of another pack that shares a name, as for two packs.**
  Rejected: a fork is project-owned.
- **Replacing a shared name removes the whole fork of another pack.** Rejected:
  only the name collides.
- **Notes only, with no `collisions` in `--json`.** Rejected: a script reading
  the report could not tell what was kept.

## Related

- [ADR 0007](0007-flat-native-layout.md),
  [ADR 0019](0019-fork-makes-a-pack-project-owned.md),
  [ADR 0021](0021-bundles-are-subscriptions.md),
  [ADR 0022](0022-dependencies-by-name.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md),
  [ADR 0040](0040-name-collisions.md),
  [ADR 0071](0071-forks-entry-name-and-commands.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#conflicts),
  [CLI](../spec/cli.md#add), [Pack format](../spec/pack-format.md#skills)
