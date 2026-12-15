# ADR 0048: Releasing from a source repository

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

`keelson release` does for a source without CI what a source's CI does: it
validates the whole source, checks the version rules, and creates the version
tags ([ADR 0018](0018-per-pack-semver-and-tags.md),
[Sources and trust](../spec/sources-and-trust.md#publishing-in-a-source)). The
docs did not say what it reads (the working tree or a commit), where the tags it
compares with come from, what counts as a pack's content for "content changed
and the version did not", which version a new one is compared with, which
version changes the CLI can check, what kind of tag it makes, or whether it
pushes. The version rules also had no rule ids
([ADR 0034](0034-validator-rules.md)).

## Decision

- **It reads HEAD.** `release` runs at the root of a source's git repository and
  honours `keelson-source.json`'s `root` at HEAD. It reads HEAD's committed tree
  from git's object store, never the working tree. It refuses when the working
  tree has uncommitted changes under the source root, untracked files included,
  because the tags must name what was validated. It refuses a folder that is not
  in a git repository and a repository with no commit.
- **Local tags only.** It reads tags and their commits from the local
  repository, with no network. A tag counts only in the exact shape
  `refs/tags/keelson/<name>/v<semver>`, and an annotated tag is peeled to the
  commit it points at. A shallow repository is refused, saying to fetch the full
  history with tags first, so a source's CI checks out with full history and
  tags.
- **The whole source with `--strict`.** It validates the whole source as a
  source's CI does ([Validator](../spec/validator.md)); any error stops it.
- **The compared tag.** Each pack and bundle at HEAD is compared with the tag of
  its manifest's version, or, when there is none, with its highest tagged
  version below that, so a 1.x fix after 2.0.0 is compared with the highest 1.x
  tag. With neither, its version is tagged.
- **Content.** A pack's content is its pack hash, over the files it installs
  ([ADR 0035](0035-hash-inputs-consent-optional-facts.md)), together with its
  manifest without `version`, compared as parsed JSON, because a manifest change
  such as a new `requires` changes what installs. A bundle's content is its
  `bundle.json` without `version`.
- **The version rules.** A tag of the manifest's version with other content is
  `version-not-raised`; with the same content there is nothing to tag. Against a
  lower tag, unchanged content with only the version raised is tagged, and a
  major-level change without a major bump is `major-not-raised`, naming each
  change found. The major-level changes are the mechanical rows of
  [Pack format](../spec/pack-format.md#version-numbers): a removed installed
  file; a removed or renamed skill, rule, hook, check or MCP entry; an added
  hook or MCP entry; an added `auto` skill or a `manual` skill made `auto`; a
  pack removed from a bundle. The minor-level rows are not checked. The third
  row, `version-tag-mismatch` (the manifest's version differs from its tag), is
  checked when a tag is fetched; `release` makes tags from manifests and cannot
  hit it.
- **Rule ids and tests.** The three rules have stable ids in
  [Validator](../spec/validator.md#versions) and the CLI's rule registry. Their
  failing cases are built at run time in git repositories by the tests, not as
  fixture folders. They are errors from the start: a new rule is normally a
  warning for one CLI release first, but no keelson release exists yet.
- **Lightweight tags at HEAD, never pushed.** After the plan is confirmed
  ([ADR 0037](0037-no-terminal-runs-and-command-rule.md)), `release` creates
  every tag at HEAD in one step, all or none. Lightweight tags need no git
  identity in CI. It pushes nothing and prints the command that pushes the tags.

## Consequences

- The tags name exactly the commit that was validated, and the same commit gives
  the same result on any machine.
- A team without CI gets the catalog's checks in one command; a source's CI can
  run the same command with `--yes`, after a full checkout with tags.
- Wording, a new `manual` skill and other minor-level changes are left to the
  author's judgement; only the mechanical major rows are enforced.
- A rename shows as a removal and an addition, so it always needs a major
  version, as [Pack format](../spec/pack-format.md#version-numbers) says.

## Alternatives considered

- **Validating the working tree.** Uncommitted edits would be validated, but the
  tags would name a commit that was not.
- **Listing the tags of a remote.** It needs the network and a remote name, and
  a local repository with full history already has the tags it will push.
- **Comparing with the newest tag.** A 1.x fix after 2.0.0 would be compared
  with 2.0.0 and fail for changes 2.0.0 made.
- **Pack content as the pack hash alone.** A new `requires` or MCP entry
  arguments would change what installs without needing a new version.
- **Annotated tags.** They need a git identity, which CI often lacks, and add
  nothing keelson reads.
- **Pushing the tags.** Nothing in keelson pushes; the person or CI decides
  where the tags go.

## Related

- [ADR 0018](0018-per-pack-semver-and-tags.md),
  [ADR 0022](0022-dependencies-by-name.md), [ADR 0034](0034-validator-rules.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md)
- [CLI](../spec/cli.md#release), [Validator](../spec/validator.md#versions),
  [Sources and trust](../spec/sources-and-trust.md#publishing-in-a-source)
