# Validator

The validator is the static part of keelson's quality bar
([ADR 0030](../adr/0030-static-checks-now-evals-later.md)). It reads a pack's
files and reports findings. It runs no model and makes no network call. Terms
are defined in [Concepts](concepts.md).

Every threshold on this page is a starting value, to be tuned against the
first catalog.

## Running it

```
keelson validate <path> [--json]
```

`<path>` is a pack or a whole source. The validator lives in the CLI
([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)). It runs in these
situations:

| Where                                                    | Rule set                                          | Effect of an error                                                                |
| -------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------- |
| A pack author's machine                                  | Full                                              | The run fails.                                                                    |
| A source's CI                                            | Full, plus [version checks](#versions)            | The pipeline fails.                                                               |
| Installing or updating a pack from a non-official source | Full                                              | The install stops.                                                                |
| Installing an official pack                              | Full, report-only                                 | None; findings are shown. This catches a CLI and catalog that have drifted apart. |
| Project-owned content                                    | Lighter set (see [below](#project-owned-content)) | Structural errors only.                                                           |

## Findings

Each finding has:

- a stable rule id;
- a severity, `error` or `warning`;
- a file and line;
- one sentence on how to fix it.

An error fails the run. A warning does not. `--json` gives the same findings as
data.

## Checks

### Structure

| Check                                                                                           | Applies to       | Severity | Fix                                                                                                                |
| ----------------------------------------------------------------------------------------------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| The manifest parses, has a known `schema`, and every file it lists exists                       | Manifest         | error    | Fix the JSON, the schema number or the listed path.                                                                |
| No file in the pack is unlisted, a symlink, or outside the pack folder                          | Pack             | error    | List the file in the manifest, replace the symlink, or move the file into the pack.                                |
| Names follow the naming rules, and a skill's `name` equals its folder                           | Manifest, skills | error    | Rename to lowercase letters, digits and hyphens, matching the folder ([Pack format](pack-format.md#the-manifest)). |
| Skill frontmatter uses only fields from the Agent Skills format and the known per-agent markers | Skills           | error    | Remove the unknown frontmatter field.                                                                              |
| The `manual` markers in each `SKILL.md` agree with the manifest                                 | Skills           | error    | Regenerate the markers from the manifest ([Pack format](pack-format.md#auto-and-manual)).                          |
| A hook or check imports only from `node:*`                                                      | Hooks, checks    | error    | Remove the import or inline the code ([ADR 0023](../adr/0023-checks-are-node-scripts.md)).                         |
| A pack with an `origin` ships the upstream license text, and the NOTICE file for Apache 2.0     | Manifest         | error    | Add the upstream license and NOTICE files ([ADR 0027](../adr/0027-adapt-third-party-skills.md)).                   |
| A script inside a skill that is not Node is named in `compatibility`                            | Skills           | warning  | Name the script's language in the skill's `compatibility` field.                                                   |
| An MCP entry's `env` holds names only, and nothing in the pack looks like a secret              | MCP config, pack | error    | Replace the value with the variable's name, or remove the secret.                                                  |

### Size and context cost

| Check                      | Applies to | Warning at                      | Error at                                |
| -------------------------- | ---------- | ------------------------------- | --------------------------------------- |
| Skill description length   | Skills     | 350 characters                  | 1024 characters, the format's own limit |
| `SKILL.md` body            | Skills     | 500 lines or about 5,000 tokens | about 10,000 tokens                     |
| A rule with `always: true` | Rules      | about 800 tokens                | about 2,000 tokens                      |
| One file                   | Pack       | 256 KB                          | 1 MB                                    |
| Whole pack                 | Pack       | 1 MB                            | 5 MB                                    |

- **Token estimates.** Token counts are estimated offline from bytes, with a
  ratio per kind of content, as gstack documents for its context-cost table.
  The CLI makes no API call to count exactly. The estimate is weaker for
  non-Latin text such as Chinese or Arabic, and the report says that it is an
  estimate.
- **Passive cost.** The validator reports the tokens a pack puts in every
  session: the name and description of each `auto` skill plus any `always`
  rule. `keelson list` and the update plan add these up for the repository, so
  a team sees its context cost before it grows.

### Generic content

This is the check behind the project layer
([Project layer](project-layer.md#what-the-validator-enforces),
[ADR 0009](../adr/0009-skills-read-facts-at-run-time.md)).

| Check                                                                                                             | Applies to              | Severity | Fix                                                       |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------- | -------- | --------------------------------------------------------- |
| A skill or rule states a command that a fact covers, such as a test, lint, build or install command               | Skills, rules           | error    | Name the fact instead, for example `commands.test`.       |
| A skill or rule names a stack, tool or tracker that the pack's `stack` field does not list                        | Skills, rules           | warning  | Make the text generic, or add the name to `stack`.        |
| A fact named in the text is missing from `facts.requires` or `facts.reads`, or a fact listed there is never named | Skills, rules, manifest | error    | Add the fact to the manifest, or remove the unused entry. |
| The text names a project, company or product                                                                      | Skills, rules           | warning  | Remove the name or move it to the project layer.          |

These are pattern matches over a list of known commands and names, so they
will sometimes be wrong. A line can be exempted with a comment that gives a
reason. The report counts the exemptions.

`keelson fork diff` runs these checks on a fork's patch and flags lines that
look project-specific ([ADR 0025](../adr/0025-sending-improvements-upstream.md)).

### Triggers and links

| Check                                                                   | Applies to    | Severity                                                                         | Fix                                                                                                           |
| ----------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Two `auto` skills have descriptions that would fire on the same request | Skills        | warning; error in the catalog's CI unless both manifests acknowledge the overlap | Narrow one description, or acknowledge the overlap in both manifests.                                         |
| A relative link does not resolve inside the pack                        | Skills, rules | error                                                                            | Fix the link target.                                                                                          |
| A link into another pack that is neither required nor suggested         | Skills, rules | error                                                                            | Add the pack to `requires` or `suggests`, or remove the link.                                                 |
| A link into a suggested pack in a sentence that is not conditional      | Skills, rules | warning                                                                          | Make the sentence conditional on that pack being installed ([ADR 0022](../adr/0022-dependencies-by-name.md)). |

Trigger overlap is measured by comparing the words of the two descriptions,
with no model. It finds near-duplicates and misses skills that overlap in
meaning with different words. At install, the same comparison runs between
the new pack and what the repository already has.

### Versions

Run in a source's CI only, comparing against the previous tag
([ADR 0018](../adr/0018-per-pack-semver-and-tags.md)).

| Check                                                                                              | Applies to | Severity | Fix                                      |
| -------------------------------------------------------------------------------------------------- | ---------- | -------- | ---------------------------------------- |
| Content changed and the version did not                                                            | Pack       | error    | Raise the version.                       |
| A change that counts as major without a major bump ([Pack format](pack-format.md#version-numbers)) | Pack       | error    | Raise the major version.                 |
| The manifest's version differs from the tag being created                                          | Manifest   | error    | Make the manifest version match the tag. |

## Rolling out new rules

- A new rule is a warning for one CLI release before it becomes an error.
- The catalog's CI runs two CLI versions: a pinned version, whose findings are
  blocking, and the latest version, whose findings are for information
  ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)).

## Non-official content

A pack from a non-official source is validated when it is added and each time
it is updated. An error stops the install. A warning is shown and the install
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
  `no difference`, `hurts`. v1 ships with every pack marked `untested`, and
  says so.

### First candidates

In order:

1. **The first-backlog pack**, against a plain "plan the first steps from this
   brief" prompt, on the same briefs
   ([ADR 0026](../adr/0026-first-backlog-is-optional.md)). It is the part of
   kickoff most likely to lose.
2. **The git guard hook.** No model needed: a recorded list of shell commands
   is replayed through it, and the result is how many destructive commands it
   caught and how many harmless ones it stopped.
3. **Grilling**, against a plain "ask me questions until you understand"
   prompt, scored on whether the resulting brief matches what the user wanted.
4. **The kickoff interview as a whole.** The watched test with one
   non-technical person is its first evidence ([Roadmap](../roadmap.md)).
