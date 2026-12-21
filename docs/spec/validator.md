# Validator

The validator is the static part of keelson's quality bar
([ADR 0030](../adr/0030-static-checks-now-evals-later.md)). It reads a pack's
files and reports findings. It runs no model and makes no network call. Terms
are defined in [Concepts](concepts.md).

Every threshold on this page is a starting value, to be tuned against the first
catalog.

## Running it

```
keelson validate <path> [--json] [--strict]
```

`<path>` is a pack (a folder with a `pack.json`) or a whole source (a folder
with `packs/`, `bundles/` or a `keelson-source.json`). The validator lives in
the CLI ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)). It runs in
these situations:

| Where                                                    | Rule set                                                | Effect of an error                                                                |
| -------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------- |
| A pack author's machine                                  | Full                                                    | The run fails.                                                                    |
| A source's CI                                            | Full, with `--strict`, plus [version checks](#versions) | The pipeline fails.                                                               |
| Installing or updating a pack from a non-official source | Full                                                    | The install stops.                                                                |
| Installing an official pack                              | Full, report-only                                       | None; findings are shown. This catches a CLI and catalog that have drifted apart. |
| Project-owned content                                    | Lighter set (see [below](#project-owned-content))       | Structural errors only.                                                           |

`--strict` makes an unacknowledged trigger overlap an error, as the catalog's CI
requires ([Triggers and links](#triggers-and-links)). Validating one pack on its
own cannot see the other packs of its source, so a link into another pack is
then reported as unchecked; validate the whole source to check it.

## Findings

Each finding has:

- a stable rule id;
- a severity, `error` or `warning`;
- a file and line;
- one sentence on how to fix it.

An error fails the run. A warning does not. `--json` gives the same findings as
data, with the count of exemptions and each pack's passive context cost. A
`link-unchecked` finding also has `link`: the link's `target` inside the
installed layout, such as `skills/grilling/SKILL.md`, and the `packs` it may
belong to, as the manifest names them
([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)). The
tables below list every rule id ([ADR 0034](../adr/0034-validator-rules.md)).

## Checks

### Formats

The manifest, bundle files and `keelson-source.json` are checked against their
formats ([Pack format](pack-format.md#names-and-fields),
[ADR 0033](../adr/0033-file-format-details.md)).

| Rule id               | Check                                                                                                                                                                       | Severity | Fix                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------- |
| `json-syntax`         | The file parses as JSON                                                                                                                                                     | error    | Fix the JSON syntax.                                             |
| `json-duplicate-key`  | No key appears twice in one object                                                                                                                                          | error    | Keep one of the keys.                                            |
| `schema-version`      | The `schema` number is one this CLI knows                                                                                                                                   | error    | Upgrade keelson.                                                 |
| `min-keelson`         | A manifest's or bundle's `minKeelson` is not above this CLI's version ([ADR 0103](../adr/0103-minkeelson-is-enforced.md)); when it is, nothing else in that file is checked | error    | Update keelson.                                                  |
| `manifest-field`      | Every manifest field has the right form, required ones exist, no unknown ones                                                                                               | error    | Fix, add or remove the field.                                    |
| `bundle-field`        | The same, for a bundle                                                                                                                                                      | error    | Fix, add or remove the field.                                    |
| `source-field`        | The same, for `keelson-source.json`                                                                                                                                         | error    | Fix, add or remove the field.                                    |
| `catalog-index-field` | The same, for `catalog.json`; an unknown field is a warning ([ADR 0100](../adr/0100-the-catalog-index.md))                                                                  | error    | Fix, add or remove the field.                                    |
| `name-invalid`        | Names follow the naming rule                                                                                                                                                | error    | Rename to lowercase letters and digits joined by single hyphens. |
| `dependency-name`     | `requires` and `suggests` use a bare name or `official/<name>`                                                                                                              | error    | Name a pack from the same source or from the official catalog.   |
| `bundle-pack-name`    | A bundle lists packs from its own source, by bare name                                                                                                                      | error    | List the pack by its bare name.                                  |
| `mcp-env-value`       | An MCP entry's `env` holds variable names only                                                                                                                              | error    | Replace the value with the variable's name.                      |

A folder under `packs/` or `bundles/` without its `pack.json` or `bundle.json`
is reported as `manifest-field` or `bundle-field`.

### Structure

| Rule id                | Check                                                                                                                                                  | Applies to    | Severity | Fix                                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listed-file-missing`  | Every file or folder the manifest lists exists                                                                                                         | Manifest      | error    | Add the file, or remove it from the manifest.                                                                                                                                                                  |
| `unlisted-file`        | No file in the pack is unlisted (see below)                                                                                                            | Pack          | error    | List the file in the manifest, or remove it.                                                                                                                                                                   |
| `symlink`              | No entry in the pack is a symbolic link; links are never followed, so nothing outside the pack folder is read                                          | Pack          | error    | Replace the link with the file, inside the pack.                                                                                                                                                               |
| `skill-name`           | A skill's `name` equals its folder                                                                                                                     | Skills        | error    | Rename to match the folder ([Pack format](pack-format.md#the-manifest)).                                                                                                                                       |
| `skill-frontmatter`    | Skill frontmatter parses, has `name` and `description`, and uses only fields from the Agent Skills format and `disable-model-invocation`               | Skills        | error    | Fix the frontmatter or remove the unknown field.                                                                                                                                                               |
| `rule-frontmatter`     | Rule frontmatter parses, has a one-line `description` and exactly one of `applies-to` (a non-empty list) or `always: true`, and no other key           | Rules         | error    | Fix the frontmatter ([Pack format](pack-format.md#rules)).                                                                                                                                                     |
| `manual-marker`        | The `manual` markers in each skill agree with the manifest (see below)                                                                                 | Skills        | error    | Regenerate the markers from the manifest ([Pack format](pack-format.md#auto-and-manual)).                                                                                                                      |
| `script-import`        | A hook or check imports only from `node:*`, including dynamic imports and `require`                                                                    | Hooks, checks | error    | Remove the import or inline the code ([ADR 0023](../adr/0023-checks-are-node-scripts.md)).                                                                                                                     |
| `origin-license-file`  | A pack with an `origin` ships the file `licenseFile` names, and the file `noticeFile` names when it is set; `noticeFile` is optional for every license | Manifest      | error    | Add the upstream license file, and the upstream NOTICE file if the upstream has one ([ADR 0027](../adr/0027-adapt-third-party-skills.md), [ADR 0076](../adr/0076-notice-file-optional-for-apache-origins.md)). |
| `origin-file-name`     | `licenseFile` and `noticeFile` do not name `pack.json`, `README.md` or `NOTICE.md` at the pack root, which a pack never installs                       | Manifest      | error    | Rename the file, for example to `UPSTREAM-NOTICE` ([ADR 0039](../adr/0039-install-layout.md)).                                                                                                                 |
| `file-path-invalid`    | Every file the pack installs has a path of ASCII letters, digits, `.`, `_`, `-` and `/` only, so its `.gitattributes` line is exact                    | Pack          | error    | Rename the file or folder ([ADR 0042](../adr/0042-installed-path-names.md)).                                                                                                                                   |
| `script-compatibility` | A script inside a skill that is not Node, by extension or `#!` line, is named in `compatibility`                                                       | Skills        | warning  | Name the script's language in the skill's `compatibility` field.                                                                                                                                               |
| `secret`               | Nothing in the pack looks like a secret                                                                                                                | Pack          | error    | Remove the secret.                                                                                                                                                                                             |

- **Listed files.** A pack's files are listed by the manifest: everything in a
  listed skill's folder, each rule, hook module and check script, and the files
  `origin` names. `pack.json`, `README.md` and `NOTICE.md` at the pack root need
  no listing.
- **Manual markers** ([ADR 0034](../adr/0034-validator-rules.md)). A `manual`
  skill has all three: `disable-model-invocation: true` in its frontmatter
  (Claude Code, Cursor); `opencode/autoinvoke: false` under its frontmatter's
  `metadata` (OpenCode); and `agents/openai.yaml` in its folder with
  `policy: { allow_implicit_invocation: false }` (Codex). An `auto` skill has
  none of them set to the manual value. Agents whose marker is not yet known
  need nothing ([Adapters](adapters.md#support-matrix)).

### Size and context cost

| Rule id                    | Check                      | Applies to | Warning at                      | Error at                                |
| -------------------------- | -------------------------- | ---------- | ------------------------------- | --------------------------------------- |
| `skill-description-length` | Skill description length   | Skills     | 350 characters                  | 1024 characters, the format's own limit |
| `skill-body-size`          | `SKILL.md` body            | Skills     | 500 lines or about 5,000 tokens | about 10,000 tokens                     |
| `always-rule-size`         | A rule with `always: true` | Rules      | about 800 tokens                | about 2,000 tokens                      |
| `file-size`                | One file                   | Pack       | 256 KB                          | 1 MB                                    |
| `pack-size`                | Whole pack                 | Pack       | 1 MB                            | 5 MB                                    |

- **Token estimates.** Token counts are estimated offline from bytes. The
  starting ratio is one token per 4 bytes of UTF-8 for every kind of content, to
  be tuned per kind against the first catalog, as gstack documents for its
  context-cost table. The CLI makes no API call to count exactly. The estimate
  is weaker for non-Latin text such as Chinese or Arabic, and the report says
  that it is an estimate.
- **Passive cost.** The validator reports the tokens a pack puts in every
  session: the name and description of each `auto` skill plus any `always` rule.
  `keelson list` and the update plan add these up for the repository, so a team
  sees its context cost before it grows.

### Generic content

This is the check behind the project layer
([Project layer](project-layer.md#what-the-validator-enforces),
[ADR 0009](../adr/0009-skills-read-facts-at-run-time.md)). It reads the Markdown
files of each skill and each rule.

| Rule id          | Check                                                                                               | Applies to    | Severity | Fix                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------- | ------------- | -------- | --------------------------------------------------- |
| `stated-command` | A skill or rule states a command that a fact covers, such as a test, lint, build or install command | Skills, rules | error    | Name the fact instead, for example `commands.test`. |
| `stack-name`     | A skill or rule names a stack, tool or tracker that the pack's `stack` field does not list          | Skills, rules | warning  | Make the text generic, or add the name to `stack`.  |
| `fact-unknown`   | A short fact named in the text is not one of keelson's fixed keys                                   | Skills, rules | error    | Use a key from the fixed set.                       |
| `fact-unlisted`  | A fact named in the text is missing from `facts.requires` or `facts.reads`                          | Skills, rules | error    | Add the fact to the manifest.                       |
| `fact-unused`    | A fact listed in the manifest is never named in the pack                                            | Manifest      | error    | Name it where it is needed, or remove the entry.    |
| `product-name`   | The text names a project, company or product                                                        | Skills, rules | warning  | Remove the name or move it to the project layer.    |

- **How a fact is named.** A short fact is named as its key in inline code, such
  as `` `commands.test` ``. A long fact is named as `` `docs.<name>` ``, as in
  `` `docs.glossary` ``, and `facts.reads` lists the bare name. A short fact the
  pack can work without goes in `facts.reads` too, by its key. A fact may not be
  in both lists. A hook or check script that contains a key also counts as
  naming it ([Project layer](project-layer.md#how-a-skill-uses-a-fact)).
- **Pattern lists.** Commands, stack and tool names and company and product
  names are matched against curated lists, as whole words. Commands and stack
  and tool names are matched ignoring case. A company or product name is matched
  only in the product's own casing, so "Contentful" is a hit and "contentful" is
  not, and a short list of phrases that hold a product name without naming the
  product, starting with "Largest Contentful Paint", is skipped
  ([ADR 0086](../adr/0086-product-names-in-their-own-casing.md)). The lists and
  every threshold on this page live in one place in the CLI, to be tuned against
  the first catalog.

These are pattern matches over a list of known commands and names, so they will
sometimes be wrong. A line can be exempted with a comment that gives a reason:

```
<!-- keelson-ignore stack-name: this pack is about React -->
```

The comment exempts the next line, or its own line when it follows text on that
line. In a script, `// keelson-ignore <rule-id>: <reason>` and
`# keelson-ignore <rule-id>: <reason>` work the same way. Only the rules
`stated-command`, `stack-name`, `product-name`, `fact-unknown`, `fact-unlisted`
and `secret` can be exempted. The report counts the exemptions.

| Rule id             | Check                                                              | Severity | Fix                                          |
| ------------------- | ------------------------------------------------------------------ | -------- | -------------------------------------------- |
| `exemption-invalid` | An exemption is malformed, or names a rule that cannot be exempted | warning  | Write the rule id and a reason.              |
| `exemption-unused`  | An exemption exempts nothing                                       | warning  | Remove it, or move it before the right line. |

`keelson fork diff` runs these checks on a fork's patch and flags lines that
look project-specific
([ADR 0025](../adr/0025-sending-improvements-upstream.md)).

### Triggers and links

| Rule id                 | Check                                                                   | Applies to    | Severity                                                                     | Fix                                                                                                           |
| ----------------------- | ----------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `trigger-overlap`       | Two `auto` skills have descriptions that would fire on the same request | Skills        | warning; error with `--strict` unless both manifests acknowledge the overlap | Narrow one description, or acknowledge the overlap in both manifests.                                         |
| `link-unresolved`       | A relative link does not resolve                                        | Skills, rules | error                                                                        | Fix the link target.                                                                                          |
| `link-not-a-dependency` | A link into another pack that is neither required nor suggested         | Skills, rules | error                                                                        | Add the pack to `requires` or `suggests`, or remove the link.                                                 |
| `link-unconditional`    | A link into a suggested pack in a sentence that is not conditional      | Skills, rules | warning                                                                      | Make the sentence conditional on that pack being installed ([ADR 0022](../adr/0022-dependencies-by-name.md)). |
| `link-unchecked`        | A link into another pack that cannot be seen from here                  | Skills, rules | warning                                                                      | Validate the whole source, or check the link by hand.                                                         |

Trigger overlap is measured by comparing the words of the two descriptions, with
no model: two descriptions overlap when they share at least half of their words,
as the Jaccard similarity of their word sets with common words removed. It finds
near-duplicates and misses skills that overlap in meaning with different words.
Each skill acknowledges an overlap by naming the other in its manifest entry's
`overlaps` ([Pack format](pack-format.md#skills)). At install, the same
comparison runs between the new pack and what the repository already has.

**How links resolve.** A pack's `skills/` and `rules/` folders mirror where they
are installed, under `.agents/`, so a relative link is resolved as if the pack
root were `.agents/`. A link that lands in this pack's own skills or rules must
point at a file that exists. A link that lands on another skill or rule is a
link into another pack: when the whole source is validated, its pack is found,
must be required or suggested, and must have the file. When that pack cannot be
seen, because one pack is validated on its own or the link points into the
official catalog from another source, the link is reported as `link-unchecked`.
Install does not show that finding when the linked file belongs to a dependency
the finding names, and that pack is in the same plan or in the lockfile, a fork
standing in for its pack, with the file. A link to a pack in neither, or to a
file the pack does not have, is still shown
([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)). A
link that leaves `skills/` and `rules/`, or is absolute, is `link-unresolved`. A
sentence is conditional when it contains "if", "when" or "unless".

### Across a source

Run when the whole source is validated.

| Rule id               | Check                                                                                          | Severity | Fix                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------- |
| `name-collision`      | No two packs, and no pack and bundle, share a name                                             | error    | Rename one; packs and bundles share one set of names.            |
| `bundle-pack-missing` | Every pack a bundle lists is in the source                                                     | error    | Add the pack, or remove it from the bundle.                      |
| `bundle-nested`       | A bundle does not list another bundle                                                          | error    | List that bundle's packs directly.                               |
| `dependency-missing`  | Every bare name in `requires` and `suggests` is in the source                                  | error    | Add the pack, name it as `official/<name>`, or remove it.        |
| `catalog-index-pack`  | When `catalog.json` exists, every pack has an entry and every entry names a pack of the source | error    | Add the entry, or remove the one for a pack that does not exist. |
| `catalog-index-term`  | Every category and role an entry names is in the index's `categories` and `roles`              | error    | Use a listed name, or add it to the list.                        |

### Versions

Run by [`keelson release`](cli.md#release) and in a source's CI, comparing each
pack and bundle at the commit being released with the source's version tags
([ADR 0018](../adr/0018-per-pack-semver-and-tags.md),
[ADR 0048](../adr/0048-release-from-a-source-repository.md)).
`keelson validate <path>` reads files only and does not run them.

- **The compared tag.** Each pack and bundle is compared with the tag of its
  manifest's version or, when there is none, with its highest tagged version
  below that, so a 1.x fix after 2.0.0 is compared with the highest 1.x tag.
  With neither, there is nothing to compare, and its version is tagged.
- **Content.** A pack's content is its pack hash
  ([Lockfile and updates](lockfile-and-updates.md#content-hash)) together with
  its manifest without `version`, compared as parsed JSON, because a manifest
  change such as a new `requires` changes what installs. A bundle's content is
  its `bundle.json` without `version`. When the content is unchanged and only
  the version was raised, the new version is tagged.
- **Major-level changes** are the mechanical rows of
  [Pack format](pack-format.md#version-numbers): a removed installed file; a
  removed or renamed skill, rule, hook, check or MCP entry; an added hook or MCP
  entry; an added `auto` skill or a `manual` skill made `auto`; a pack removed
  from a bundle. A rename shows as a removal. The minor-level rows are not
  checked.

| Rule id                | Check                                                                                                                                                         | Applies to         | Severity | Fix                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------- | ---------------------------------------- |
| `version-not-raised`   | The manifest's version already has a tag, and the content changed since it                                                                                    | Packs, bundles     | error    | Raise the version.                       |
| `major-not-raised`     | A major-level change since the compared tag without a major bump                                                                                              | Packs, bundles     | error    | Raise the major version.                 |
| `version-tag-mismatch` | The manifest's version differs from the tag it is read at; checked when a tag is fetched ([Fetch mechanics](lockfile-and-updates.md#fetch-mechanics), step 4) | Manifests, bundles | error    | Make the manifest version match the tag. |

The version rules are errors from the start: a new rule is normally a warning
for one CLI release first, but no keelson release exists yet. `release` makes
its tags from the manifests, so it never meets `version-tag-mismatch`. The
failing cases of these rules are built in git repositories by the tests, not as
fixture folders.

## Rolling out new rules

- A new rule is a warning for one CLI release before it becomes an error.
- The catalog's CI runs two CLI versions: a pinned version, whose findings are
  blocking, and the latest version, whose findings are for information
  ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)). Until the CLI is
  on npm, both are commits of the CLI repository: a pinned commit and the head
  of `master`
  ([ADR 0074](../adr/0074-catalog-ci-runs-the-cli-from-a-pinned-commit.md)).

## Non-official content

A pack from a non-official source is validated when it is added and each time it
is updated. An error stops the install. A warning is shown and the install
continues. Such packs are also labelled unverified
([Sources and trust](sources-and-trust.md#validation-and-the-unverified-label)).

## Project-owned content

Project-owned skills and rules get a lighter set
([Project layer](project-layer.md#project-owned-content)):

| Finding                                      | Severity    |
| -------------------------------------------- | ----------- |
| Broken frontmatter                           | error       |
| A skill name that differs from its folder    | error       |
| A name that collides with an installed skill | error       |
| A long description                           | warning     |
| Context cost                                 | warning     |
| A trigger that overlaps an installed skill   | warning     |
| Naming a stack or a command                  | not checked |

Describing this project is what project-owned content is for, so the
generic-content rules do not apply.

## What the validator cannot tell

The validator checks form, size and a few patterns. It cannot tell whether a
skill makes an agent do better work. A skill can pass every check and be worse
than no skill. That is what evals are for.

## Evals (after v1)

Behavior evals are not in v1
([ADR 0030](../adr/0030-static-checks-now-evals-later.md)). The approach: a
skill stays only while it beats asking the agent plainly. gstack practises the
same approach in public.

- **The comparison.** The same tasks are run with the skill and with a plain
  prompt that states the same goal, several times each, because one run proves
  nothing. The scoring rule is written down before the runs.
- **What is published.** Every result, wins and losses, with the numbers, the
  cost per run, the models used, and what the test cannot show. A skill that
  loses is removed, and a cut list says so.
- **Where evals run.** Not in the CLI, which makes no model calls. They are
  maintenance work on the catalog, run by a maintainer with their own agent or
  API access. Results are committed as data next to the catalog.
- **Evidence status.** Each pack carries one of: `untested`, `helps`,
  `no difference`, `hurts`. v1 ships with every pack marked `untested`, and says
  so.

### First candidates

In order:

1. **The first-backlog pack**, against a plain "plan the first steps from this
   brief" prompt, on the same briefs
   ([ADR 0026](../adr/0026-first-backlog-is-optional.md)). It is the part of
   kickoff most likely to lose.
2. **The git guard hook.** No model needed: a recorded list of shell commands is
   replayed through it, and the result is how many destructive commands it
   caught and how many harmless ones it stopped.
3. **Grilling**, against a plain "ask me questions until you understand" prompt,
   scored on whether the resulting brief matches what the user wanted.
4. **The kickoff interview as a whole.** The watched test with one non-technical
   person is its first evidence ([Roadmap](../roadmap.md)).
