# Sources and trust

keelson installs packs from one curated official catalog and from any git source
a repository adds ([ADR 0016](../adr/0016-curated-catalog-plus-git-sources.md)).
This page is the reference for sources, namespaces, what makes a source
official, what each kind of source may supply, validation, script consent,
integrity, private and local sources, and publishing. Terms are defined in
[Concepts](concepts.md).

## Sources and namespaces

A source is a git repository laid out as in
[Pack format](pack-format.md#source-layout). A repository adds one by URL and
gives it a short name, which becomes the namespace of its packs:

```
keelson source add myteam git@git.example.com:team/agent-packs.git
keelson add myteam/release-notes
```

- The name is the consuming repository's choice. A source may suggest one in its
  `keelson-source.json`.
- The name `official` is reserved for the official catalog. A different URL
  cannot be given that name.
- Pack names are unique within a source. Skill and rule names are unique within
  a repository, whatever source they came from, because the folders are flat
  ([ADR 0007](../adr/0007-flat-native-layout.md)).
- The namespace appears in the lockfile and in commands, never in a file path.
- A source's value in the keelson file decides its kind: a git URL is a git
  source, official when it is the official catalog's
  ([below](#the-official-source)); any other value is a local folder
  ([below](#local-folder-sources)). The kind decides how keelson reads a pack
  from the source: by fetching it, or from the folder. Installing works on the
  pack as read, whatever its source
  ([ADR 0038](../adr/0038-resolve-apart-from-install.md)).

## The official source

The official catalog is an ordinary git source, so "official" is something the
CLI checks by URL ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md),
[ADR 0017](../adr/0017-executable-content-official-only.md)):

- A source is official when its URL, once normalised, equals
  `github.com/keelson-sh/keelson-catalog`.
- Normalising covers the HTTPS and SSH forms and a trailing `.git`, so the same
  repository is recognised either way.
- A fork or a mirror of the catalog is not official. It can still be added as an
  ordinary source.
- The CLI ships that URL as its default and writes it into the keelson file at
  init, so the repository records where its packs came from.

## What each kind of source may supply

| Source                             | Skills and rules      | Hooks, MCP config and checks                                          |
| ---------------------------------- | --------------------- | --------------------------------------------------------------------- |
| Official catalog                   | yes                   | yes                                                                   |
| Any other git source               | yes, after validation | no, in v1                                                             |
| A local folder                     | yes                   | yes, with a prompt; the result never passes verify on another machine |
| The project itself (project-owned) | yes                   | yes                                                                   |

Hooks and MCP servers run on every teammate's machine after a pull, and the one
person who agreed at install time is not all of them. The v1 limit on other git
sources follows from that
([ADR 0017](../adr/0017-executable-content-official-only.md)). It is a
postponement, not a principle. The lockfile already has a place for a consent
entry per executable part, so lifting the limit later needs no format change.

## Validation and the unverified label

- **Non-official packs** are run through the [validator](validator.md) when
  added and each time they are updated. An error stops the install. A warning is
  shown and does not.
- **Official packs** were validated by the catalog's CI before their tag
  existed. At install keelson checks the manifest format and the hashes, and
  runs the validator in report-only mode, which catches a CLI and a catalog that
  have drifted apart.
- **The unverified label.** Everything from a non-official source is labelled
  unverified wherever keelson lists it: in the update plan, in the agent report
  and in listings. The label states a fact about review, not a judgment of
  quality: the keelson project has not reviewed that content.

## Script consent

keelson requires explicit consent before a script from a non-official source
runs. In v1 the only executable content such a source can carry is a script
inside a skill folder ([ADR 0027](../adr/0027-adapt-third-party-skills.md)),
which the agent runs when the skill tells it to.

| When     | What happens                                                                                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install  | keelson lists every script file in the pack, with its path, size and language, and asks for a yes for the pack as a whole. Without it the pack is not installed, because a skill without its scripts is broken. |
| Lockfile | The pack's entry records the consent: the date and the hash of each script agreed to, as `consent` ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)).                                              |
| Update   | A script that is new, or whose hash changed, needs a new yes. The update plan shows its diff.                                                                                                                   |
| Run time | The keelson block in the entry file names the unverified packs and tells the agent to ask the user before running a script from one.                                                                            |

Non-interactive runs never give script consent ([CLI](cli.md#common-behavior)).

**Limits.** keelson cannot stop an agent from running a file. The run-time line
is an instruction to the agent. The control each person really has is their own
agent's permission prompt. keelson does not provide a sandbox.

## Integrity

What protects a repository from a source that changes under it:

- **Pinned commit and content hash.** The lockfile pins both for every pack, so
  what is installed cannot change without a diff
  ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)).
- **A moved tag is an error.** If a version's tag points at a different commit
  than the lockfile recorded, keelson stops, writes nothing and shows both
  ([Lockfile and updates](lockfile-and-updates.md#fetch-mechanics)).
- **Updates are reviewed as diffs,** and the plan calls out every executable
  change by name.

**No signatures in v1.** Tags are not signed, because verifying a signature
needs key setup on every machine that updates. Whoever controls the catalog
repository controls what `official` means. See [Risks](../risks.md). The
lockfile has room to record a verification result later.

### Recommended protections for the catalog repository

These cost nothing and belong to the catalog repository, not the CLI:

1. Two-factor authentication on the GitHub accounts that control the catalog
   repository.
2. Branch protection on the main branch.
3. A tag ruleset so that only the release job can create or move `keelson/*`
   tags.

The official catalog applies the second and third as follows:

- A branch ruleset on the default branch, `master`, blocks deleting it and force
  pushes, requires a pull request, and requires the check `Check (pinned CLI)`
  ([ADR 0074](../adr/0074-catalog-ci-runs-the-cli-from-a-pinned-commit.md)).
- A tag ruleset on `refs/tags/keelson/*` blocks creating, updating and deleting
  a tag, except through a deploy key.
- The release job pushes the tags with a deploy key that has write access. The
  key is a secret of a `release` environment that only the default branch can
  use. A deploy key is used because the GitHub Actions app cannot be a bypass
  actor in a repository ruleset.

## Private sources

A private source works like any other
([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)). keelson reaches it
through the user's own git, with whatever keys or credential helper that git
already has.

- Only the person who adds or updates packs needs access to the source.
  Teammates and CI get the files through the consuming repository, and verify
  works offline from the hashes.
- The v1 done criteria include a test against a throwaway private repository
  ([Roadmap](../roadmap.md)).

## Local-folder sources

A source can be a local folder instead of a URL:
`keelson source add <name> <path>`. This is a maintainer's development tool for
trying an unreleased pack, hooks included, in a real repository before it is
tagged ([ADR 0025](../adr/0025-sending-improvements-upstream.md)).

- keelson reads the pack's files from the folder as they are, without git. The
  folder has no commit that describes them, so the lockfile records git's null
  object id, 40 zeros, as the pack's `commit`
  ([ADR 0038](../adr/0038-resolve-apart-from-install.md)).
- Installing from a local folder may include hooks, MCP config and checks, after
  a prompt.
- Install warns that the result should not be committed.
- **Verify rejects a lockfile that points at a local folder.** The path exists
  on one machine only, so the result cannot be reproduced in CI or on a
  teammate's machine. Verify fails with a message to install again from a
  released source before committing. This is also what makes it safe to allow
  executable content from a local folder.

## Publishing in a source

How a version comes to exist in the official catalog:

1. A change is merged to the main branch with the pack's version raised in its
   manifest.
2. CI runs the validator on the whole catalog. It also fails when a pack's
   content changed without a version change, and when a change needs a major
   version and did not get one ([Pack format](pack-format.md#version-numbers)).
3. Before a shared pack's new major is tagged, CI validates every pack that
   requires it against the new version
   ([ADR 0022](../adr/0022-dependencies-by-name.md)).
4. For each manifest whose version changed, CI creates the tag
   `keelson/<pack>/v<version>`. Nobody tags by hand, and the tag ruleset
   enforces that.
5. CI installs every bundle from the official URL at the new tags into a fixture
   repository and runs verify. On each pull request it already installed each
   bundle from the checkout as a local folder and printed its context cost
   ([ADR 0075](../adr/0075-catalog-install-test-in-two-steps.md)). `add` with
   `--yes` installs a plan all or nothing, so when a pack of the bundle needs
   consent, the pull request's test adds the bundle's packs one at a time and
   reports that pack as needing consent. The bundle subscription itself is then
   tested only in this step, from the official URL.

A team's own source needs the same three things on a smaller scale: the
validator, the no-change-without-a-bump check, and the tag. For a source with no
CI, `keelson release` does all three in one step ([CLI](cli.md#release)).
