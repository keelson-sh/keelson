# Pack format

This page is the reference for how a source lays out packs and bundles, and for
the `pack.json` manifest. Terms are defined in [Concepts](concepts.md).

## File formats

All of keelson's own files are JSON: manifests, bundle files, the keelson file,
the lockfile and the facts file. The runner has no dependencies, and JSON is the
only common format that Node parses without one
([ADR 0023](../adr/0023-checks-are-node-scripts.md)). JSON has no comments.

Skills and rules are Markdown with YAML frontmatter. Only the CLI and the agents
read them.

## Source layout

A source is a git repository with packs and bundles in two folders:

```
packs/
  tdd/
    pack.json
    skills/tdd/SKILL.md
    rules/testing.md
    checks/tests-exist.mjs
    NOTICE.md
bundles/
  software-engineering/
    bundle.json
```

- A repository that holds other things can keep both folders under a subfolder.
  A file at the repository root, `keelson-source.json`, names that subfolder.
  Without the file, keelson looks at the repository root. `keelson-source.json`
  may also suggest a short name for the source
  ([Sources and trust](sources-and-trust.md#sources-and-namespaces)):

  ```json
  { "schema": 1, "root": "agents", "name": "acme" }
  ```

  `schema` is required. `root` is a relative path, and defaults to the
  repository root. `name` follows the naming rule and is never `official`. No
  other field is allowed ([ADR 0034](../adr/0034-validator-rules.md)).

- A source may hold `catalog.json` beside `packs/`, its index of categories,
  roles and languages ([The catalog index](#the-catalog-index)).

- Pack names and bundle names share one set of names within a source, because
  both are published with the same tag form
  ([ADR 0018](../adr/0018-per-pack-semver-and-tags.md)). A pack and a bundle may
  not have the same name.

## The manifest

Each pack has a `pack.json` at the root of its folder.

### Fields

| Field            | Type             | Required | Meaning                                                                                                                                                                                                                                                                            | Example                                     |
| ---------------- | ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `schema`         | integer          | yes      | The manifest format number. The CLI refuses a number it does not know and says to upgrade.                                                                                                                                                                                         | `1`                                         |
| `name`           | string           | yes      | The pack's name: lowercase letters, digits and single hyphens.                                                                                                                                                                                                                     | `"tdd"`                                     |
| `version`        | string           | yes      | Semantic version. It must equal the version in the tag that publishes it.                                                                                                                                                                                                          | `"1.2.0"`                                   |
| `description`    | string           | yes      | One sentence for people, shown in listings. Agents do not read it.                                                                                                                                                                                                                 | `"Test-first development."`                 |
| `license`        | string           | yes      | An SPDX license expression.                                                                                                                                                                                                                                                        | `"MIT"`                                     |
| `skills`         | array of objects | no       | The skill folders under `skills/`, each with its invocation and any acknowledged trigger overlaps. See [Skills](#skills).                                                                                                                                                          | `[{ "name": "tdd", "invocation": "auto" }]` |
| `rules`          | array of strings | no       | Rule files under `rules/`. See [Rules](#rules).                                                                                                                                                                                                                                    | `["rules/testing.md"]`                      |
| `hooks`          | array of objects | no       | Hooks, each with an id, an event and a module. See [Hooks](#hooks).                                                                                                                                                                                                                | see below                                   |
| `mcp`            | array of objects | no       | MCP server entries. See [MCP config](#mcp-config).                                                                                                                                                                                                                                 | see below                                   |
| `checks`         | array of objects | no       | Checks, each with an id, a script and a one-line description. See [Checks](#checks).                                                                                                                                                                                               | see below                                   |
| `facts.requires` | array of strings | no       | Short facts the pack cannot work without. Install reports missing ones. Only keys from the fixed set in [Project layer](project-layer.md#short-fact-keys).                                                                                                                         | `["commands.test"]`                         |
| `facts.reads`    | array of strings | no       | Facts the pack reads when present: long facts by name, and short fact keys the pack can work without.                                                                                                                                                                              | `["testing-conventions", "commands.lint"]`  |
| `facts.writes`   | array of strings | no       | Long-fact names the pack's skills create and register in the facts file's `docs` map. Install does not report such a fact missing while the pack is installed or in the same plan ([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)). Only long-fact names. | `["testing-conventions"]`                   |
| `requires`       | array of strings | no       | Packs that must be installed alongside this one. See [Requires and suggests](#requires-and-suggests).                                                                                                                                                                              | `["official/git-guard"]`                    |
| `suggests`       | array of strings | no       | Packs that are offered alongside this one, not forced.                                                                                                                                                                                                                             | `["official/grilling"]`                     |
| `detect`         | array of objects | no       | Hints that tell adopt when this pack is worth suggesting for a repository. In v1 each hint is `anyFile`: any of these files exists at the repository root or in a workspace adopt detected ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)).                        | `[{ "anyFile": ["package.json"] }]`         |
| `stack`          | array of strings | no       | The stack or tool names this pack is about. The validator allows these names in the pack's text and flags any other.                                                                                                                                                               | `["react"]`                                 |
| `origin`         | object           | no       | For adapted third-party content: upstream repository, path and commit, its license, and a statement that the files were modified. See [Origin and license](#origin-and-license).                                                                                                   |                                             |
| `minKeelson`     | string           | no       | The lowest CLI version that can install this pack, for a pack that uses a feature newer than its schema number. An older CLI reports `min-keelson` and checks nothing else in the manifest ([ADR 0103](../adr/0103-minkeelson-is-enforced.md)).                                    | `"1.4.0"`                                   |

### What a manifest does not contain

- **Per-agent paths and formats.** Those belong to the agent table
  ([Adapters](adapters.md)). A pack is written once and knows nothing about
  agents ([ADR 0013](../adr/0013-all-agents-in-two-tiers.md)).
- **Context cost.** The validator measures it. A pack does not declare it.
- **A project's stack, commands or tracker.** A pack names facts. It never
  states their values
  ([ADR 0009](../adr/0009-skills-read-facts-at-run-time.md)).

### Names and fields

These rules hold for every keelson file
([ADR 0033](../adr/0033-file-format-details.md)):

- **One naming rule.** Every name keelson uses (pack, bundle, skill, rule, hook
  id, check id, MCP server name, long-fact name, agent id and source name) is
  lowercase letters and digits joined by single hyphens, at most 64 characters.
  This is also the Agent Skills format's rule for a skill's name. Hook ids,
  check ids, MCP names and skill names are unique within a pack.
- **File names.** A rule is `rules/<name>.md`. A hook module and a check script
  are `.mjs` files under `hooks/` and `checks/`. Every file a pack installs has
  a path of ASCII letters, digits, `.`, `_`, `-` and `/` only; the validator
  fails any other, and install refuses it
  ([ADR 0042](../adr/0042-installed-path-names.md)). A third-party file with
  another name is renamed when it is adapted.
- **Unknown fields.** A field this format does not define is an error, in the
  manifest, a bundle, the keelson file and the lockfile. In the facts file it is
  a warning ([Project layer](project-layer.md#short-fact-keys)).
- **Licenses.** `license` and `origin.license` are checked as SPDX expression
  syntax, not against the SPDX license list.
- **JSON Schema.** The CLI package ships a JSON Schema file for each format in
  `schemas/`, for editors. They are generated from the same definitions the
  validator uses.

### Full example

```json
{
  "schema": 1,
  "name": "tdd",
  "version": "1.2.0",
  "description": "Test-first development: one skill, one rule, one check.",
  "license": "MIT",
  "skills": [{ "name": "tdd", "invocation": "auto" }],
  "rules": ["rules/testing.md"],
  "checks": [
    {
      "id": "tests-exist",
      "script": "checks/tests-exist.mjs",
      "description": "Changed source files have a test file."
    }
  ],
  "facts": { "requires": ["commands.test"], "reads": ["testing-conventions"] },
  "suggests": ["official/grilling"],
  "detect": [{ "anyFile": ["package.json", "pyproject.toml", "Cargo.toml"] }]
}
```

## Content types

### Skills

A skill is a folder under `skills/` whose name is the skill's name, holding a
`SKILL.md` in the Agent Skills format. As of 2026-12-15, that format's
frontmatter has two required fields and four optional ones:

| Field           | Required | Constraint                                                                                |
| --------------- | -------- | ----------------------------------------------------------------------------------------- |
| `name`          | yes      | At most 64 characters: lowercase letters, digits and hyphens. Must equal the folder name. |
| `description`   | yes      | At most 1024 characters.                                                                  |
| `license`       | no       |                                                                                           |
| `compatibility` | no       | Names any non-Node script the skill uses.                                                 |
| `metadata`      | no       |                                                                                           |
| `allowed-tools` | no       |                                                                                           |

**Unique names.** Skill folders are flat
([ADR 0007](../adr/0007-flat-native-layout.md)), so two installed packs cannot
both ship a skill called `review`, and a pack skill cannot share a name with a
project-owned skill. Install refuses two packs sharing a name and names both
([ADR 0040](../adr/0040-name-collisions.md)). For a project-owned skill, it asks
in a terminal whether to keep yours or replace it with the pack's
([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md)).

**Acknowledged overlap.** A skill entry may list `overlaps`, the names of skills
whose descriptions it knowingly overlaps, as in
`{ "name": "fix-bug", "invocation": "auto", "overlaps": ["debug"] }`. The
validator's trigger-overlap check accepts a pair that both entries acknowledge
([Validator](validator.md#triggers-and-links)).

**Other files.** A skill folder may hold reference files next to `SKILL.md`. It
may also hold scripts in any language, which the agent runs when the skill tells
it to. A script that is not Node must be named in the skill's `compatibility`
field. The validator warns about it without failing the pack
([ADR 0027](../adr/0027-adapt-third-party-skills.md)). Hooks and checks run
automatically, so they must be Node
([ADR 0023](../adr/0023-checks-are-node-scripts.md)).

**Referring to a fact.** A skill names the fact where it needs it, for example
"run the project's test command (`commands.test`)". See
[Project layer](project-layer.md#how-a-skill-uses-a-fact) for the wording and
what happens when the fact is missing.

### `auto` and `manual`

The manifest gives each skill an `invocation` of `auto` or `manual`:

| Invocation | Who loads it                      | Context cost                                                  |
| ---------- | --------------------------------- | ------------------------------------------------------------- |
| `auto`     | The agent may load it on its own. | Its name and description sit in the context of every session. |
| `manual`   | Only when the user calls it.      | Nothing until it is called.                                   |

Agents express `manual` differently. Claude Code and Cursor use a
`disable-model-invocation` frontmatter key. Codex reads a small file inside the
skill folder. The `SKILL.md` in a source already contains every known agent's
marker, so the installed file is byte-identical to the source's
([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)). The source's
release step writes the markers from the manifest, and the validator fails a
pack where markers and manifest disagree. The marker per agent is listed in
[Adapters](adapters.md#support-matrix).

### Rules

A rule is a Markdown file under `rules/` with a short frontmatter. It has a
one-line `description` and exactly one of `applies-to` or `always: true`, and no
other key:

```
---
description: Testing rules. Read before adding or changing tests.
applies-to: ["**/*.test.*", "**/tests/**"]
---
```

| Key           | Meaning                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `description` | One line saying what the rule covers and when to read it. The entry file's rule index shows it. |
| `applies-to`  | A list of file patterns the rule applies to.                                                    |
| `always`      | `true` for a rule that always applies. Used in place of `applies-to`.                           |

- A rule installs to `.agents/rules/<name>.md`. Rule names are unique in a
  repository, like skill names.
- The canonical form is plain Markdown with these keys, not Cursor's `.mdc` with
  `globs` and `alwaysApply`. Every agent's native rule format differs, and plain
  `.md` renders everywhere. Native copies for agents with scoped rules are
  generated as adapter files ([Adapters](adapters.md#entry-files-and-rules)).

### Hooks

A hook is declared in the manifest and shipped as a Node module
([ADR 0024](../adr/0024-canonical-hook-events.md)):

```json
{
  "id": "block-destructive-git",
  "event": "before-shell-command",
  "module": "hooks/block-destructive-git.mjs"
}
```

v1 has two events. The module exports one function, as its default export or
under any name, which receives a normalised input and returns a decision, or a
promise of one:

| Event                  | Input                                | Return                                                                    | Can block                                                                                   |
| ---------------------- | ------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `before-shell-command` | `{ "event", "command", "cwd" }`      | `{ "decision": "allow" }` or `{ "decision": "block", "reason": "…" }`     | yes                                                                                         |
| `after-file-edit`      | `{ "event", "files": ["…"], "cwd" }` | `{ "decision": "allow" }` or `{ "decision": "feedback", "message": "…" }` | no; it can only tell the agent something, such as a lint failure in the file it just edited |

- `files` holds absolute paths. `cwd` is the folder the agent says the action
  runs in, or the runner's working folder when the agent does not say
  ([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)).
- A hook on `after-file-edit` may add `"match": ["**/*.ts"]` to run only for
  matching files. A pattern is compared with the whole of each file's path
  relative to the repository root, with `/`: `*` matches within one folder, `**`
  across any folders, none included, `?` one character other than `/`, and
  `{a,b}` either alternative. A name that starts with a dot matches like any
  other: `**/*.yml` matches `.github/workflows/ci.yml`. The hook gets only the
  files that match, and does not run when none does; a file outside the
  repository matches no pattern.
- All the hooks for an event run at once. Any block blocks, and the agent gets
  every block's reason, one per line, in order of pack name and then of the
  manifest, then the forks' hooks by fork name
  ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)), then the project's
  own hooks in their file's order
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md));
  feedback messages are joined the same way.
- The module imports nothing outside `node:*`.
- The runner runs each hook in a worker thread with a time limit of 10 seconds.
  A hook that runs over it, throws, is missing from the repository, or returns
  anything else is treated as `allow`, with a visible warning
  ([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)).
- In v1, hooks come only from the official catalog, or are project-owned
  ([ADR 0017](../adr/0017-executable-content-official-only.md),
  [ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)).

### MCP config

An MCP entry describes a server that agents start for the repository:

```json
{
  "name": "playwright",
  "command": "node",
  "args": ["node_modules/@playwright/mcp/cli.js", "--headless"],
  "env": ["PLAYWRIGHT_BROWSERS_PATH"]
}
```

| Key               | Meaning                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`            | The server's name.                                                                                                                         |
| `command`, `args` | The local command that starts the server.                                                                                                  |
| `env`             | Names of environment variables passed through from the user's own environment. Never values, so no secret can be committed through a pack. |

- v1 supports servers started by a local command. Remote servers, reached by
  URL, are not in the v1 format.
- keelson does not install packages. When a server needs one, the pack's skill
  tells the agent to add it as a project dev dependency (a convention), and the
  MCP entry runs the locally installed copy
  ([ADR 0029](../adr/0029-mcp-packages-as-dev-dependencies.md)). Until the
  dependency is added, the entry points at something that is not there.
- In v1, MCP entries come only from the official catalog, or are project-owned.

### Checks

A check is a Node script under `checks/`
([ADR 0023](../adr/0023-checks-are-node-scripts.md)), declared in the manifest
with an id and a one-line description of the rule it enforces. It exports one
function:

```
input:  { "root", "files": ["…"] or null, "facts": { … } }
return: [ { "file", "line", "message" }, … ]      an empty list means pass
```

- `root` is the repository root, an absolute path.
- `files` is the list of changed files when the runner is called for a commit,
  and `null` when it is called for the whole repository, as in CI. For a commit,
  they are the staged files that are not deleted and not submodules, relative to
  the root with `/`, and possibly none
  ([ADR 0060](../adr/0060-how-the-runner-runs-checks.md)).
- `facts` is the content of the facts file, `workspaces` included, so a check
  can use a project's command or path without stating it. It is `{}` when the
  repository has no facts file.
- A finding has a non-empty `file` and `message`, and no key other than `line`.
  `line` is a positive integer, or is left out for a finding about a whole file.
  `file` is relative to the root with `/`; an absolute path inside the root is
  printed relative.
- The runner runs every check at once, each in a worker thread with a time limit
  of 60 seconds. What a check prints is not shown.
- A check whose script is missing, that runs over its limit, throws, or returns
  anything other than a list of findings yields one finding about itself, naming
  its script. A check that cannot run never passes.
- The runner prints each finding with the pack and the check's description, by
  pack name, then the manifest's order, then the forks' checks by fork name,
  named by the fork ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)),
  then the project's own checks in their file's order, named `project`
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)), then
  the order the check returned them, and exits non-zero if any check returned a
  finding.
- In v1, checks come only from the official catalog, or are project-owned.

## Requires and suggests

`requires` and `suggests` name other packs
([ADR 0022](../adr/0022-dependencies-by-name.md)):

- A bare name, such as `grilling`, is a pack in the same source.
- `official/<name>` is a pack in the official catalog. Inside the catalog this
  is the same source.
- No other namespace is allowed. A namespace is the short name a consuming
  repository gives a source, so a source cannot know it
  ([ADR 0033](../adr/0033-file-format-details.md)).

- A required pack is installed together with the pack that requires it, and
  cannot be removed while it is needed. `remove` refuses and names the
  dependant.
- A suggested pack is offered at install. It is never installed without a yes.
- A link from a skill into another pack is allowed only when that pack is
  required or suggested. A link into a suggested pack must sit in a conditional
  sentence ([Validator](validator.md#triggers-and-links)).
- Before a shared pack's new major version is tagged, the source's CI validates
  every pack that requires it against the new version.

## Origin and license

A pack that adapts third-party content declares `origin`: the upstream
repository, path and commit, its license, and a statement that the files were
modified ([ADR 0027](../adr/0027-adapt-third-party-skills.md)).

```json
{
  "repository": "https://github.com/acme/skills",
  "path": "skills/review",
  "commit": "4e1f0c2a9b8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f",
  "license": "Apache-2.0",
  "modified": true,
  "licenseFile": "UPSTREAM-LICENSE",
  "noticeFile": "UPSTREAM-NOTICE"
}
```

| Key           | Required                            | Meaning                                               |
| ------------- | ----------------------------------- | ----------------------------------------------------- |
| `repository`  | yes                                 | The upstream repository's git URL.                    |
| `path`        | yes                                 | The adapted folder or file inside that repository.    |
| `commit`      | yes                                 | The full upstream commit the adaptation started from. |
| `license`     | yes                                 | The upstream license, as an SPDX expression.          |
| `modified`    | yes                                 | Always `true`: adapted files are modified.            |
| `licenseFile` | yes                                 | Path in the pack of the upstream license text.        |
| `noticeFile`  | when the upstream has a NOTICE file | Path in the pack of the upstream NOTICE file.         |

The upstream texts keep their own files, apart from the pack's own `license`,
because the two licenses can differ
([ADR 0033](../adr/0033-file-format-details.md)). The validator fails a pack
whose origin files are missing.

`noticeFile` is set when the upstream has a NOTICE file, for any license. The
validator cannot know whether the upstream has one, so it checks only that a
named file exists. For an Apache-2.0 upstream, each file changed from the
upstream starts with one line stating that it was changed, the prominent
statement Apache 2.0 §4(b) asks for
([ADR 0076](../adr/0076-notice-file-optional-for-apache-origins.md)).

The files `licenseFile` and `noticeFile` name install to
`.agents/keelson/licenses/<pack>/<path in pack>`, where `<pack>` is the pack's
name without its namespace. They are listed in the lockfile and covered by the
pack's hash like every installed file. Because a pack never installs
`pack.json`, `README.md` or `NOTICE.md` at its root, `licenseFile` and
`noticeFile` may not name them; the validator fails such a pack
([ADR 0039](../adr/0039-install-layout.md)).

## Bundles

A bundle is a `bundle.json` under `bundles/<name>/`:

```json
{
  "schema": 1,
  "name": "software-engineering",
  "version": "1.3.0",
  "description": "Everyday engineering skills for any stack.",
  "packs": ["grilling", "tdd", "fix-bug", "code-review"]
}
```

- A bundle may set `minKeelson`, checked as a manifest's is
  ([ADR 0103](../adr/0103-minkeelson-is-enforced.md)).
- A bundle lists packs from its own source only.
- A bundle does not contain other bundles.
- **`stack`**, optional: the technologies the bundle is for, a non-empty list of
  lowercase names, such as `["python", "django"]`. A bundle without it is one
  any project can use. `init` offers only bundles without a `stack`, because a
  new project's stack is decided later, in kickoff
  ([ADR 0098](../adr/0098-stack-bundles.md)).

Both limits keep "what does this bundle install?" answerable from one file.

## The catalog index

`catalog.json`, beside `packs/`, is what `keelson browse` shows as a tree
([ADR 0100](../adr/0100-the-catalog-index.md)). It holds only what a person
decides; descriptions, bundles, stacks and invocation come from the packs, and
versions from the tags.

```json
{
  "schema": 1,
  "categories": { "writing": "Copy and documents" },
  "roles": { "writer": "Writes the product's words" },
  "packs": {
    "copywriting": { "category": "writing", "roles": ["writer"] }
  },
  "listed": [
    {
      "name": "example-skill",
      "repository": "https://github.com/acme/skills",
      "path": "skills/example-skill",
      "commit": "0123456789abcdef0123456789abcdef01234567",
      "license": "MIT",
      "category": "writing",
      "roles": ["writer"],
      "description": "Writes example copy."
    }
  ]
}
```

| Field        | Required | Meaning                                                                                                                                                                                                                             |
| ------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema`     | yes      | `1`.                                                                                                                                                                                                                                |
| `categories` | yes      | Category name to a one-line description. Names follow the naming rule.                                                                                                                                                              |
| `roles`      | yes      | Role name to a one-line description. Names follow the naming rule.                                                                                                                                                                  |
| `packs`      | yes      | Per pack of the source: `category` (one of `categories`), `roles` (a non-empty list from `roles`) and, only for a pack whose craft is specific to some languages, `languages` (language tags such as `fa`).                         |
| `listed`     | no       | Outside skills, not installable with keelson, shown as a link: `name`, `repository` (an `https` URL), `path`, `commit` (40 hex), `license` (an SPDX id), `category`, `roles`, `description`. Only the official catalog's are shown. |

A pack whose facts read `language.ui` or `language.prose` writes in the
project's language; that is derived, not written in the index. An unknown field
is a warning, so later data does not break an older CLI. The validator checks
the index when it exists ([Validator](validator.md#across-a-source)).

## Version numbers

Update applies minor and patch versions without asking and asks before a major
one ([Lockfile and updates](lockfile-and-updates.md#version-selection)). A
version number therefore means the same thing in every pack. The rule:
**anything that changes what runs on a teammate's machine, or what sits in every
session's context, is a major version.**

| Change                                                        | Version                                                           |
| ------------------------------------------------------------- | ----------------------------------------------------------------- |
| A skill, rule, hook, check or MCP entry is removed or renamed | major                                                             |
| A hook or an MCP entry is added                               | major                                                             |
| An `auto` skill is added, or a `manual` skill becomes `auto`  | major                                                             |
| A pack is removed from a bundle or swapped for another        | major                                                             |
| A `manual` skill, a rule or a check is added                  | minor                                                             |
| A new fact is required                                        | minor; update reports the fact that is now needed                 |
| A pack is added to a bundle                                   | minor                                                             |
| The code of an existing hook or check changes                 | at least minor; update's summary names it as an executable change |
| Wording changes that do not change what a skill is for        | patch                                                             |

**Below 1.0.0** the second number is the major one: `0.1.0` to `0.2.0` is a
major version, and `0.1.0` to `0.1.1` a minor or patch one, as npm's caret
ranges read such a version. Update asks before `0.2.0` as before `2.0.0`, and
the version checks below take a raised second number as a major bump. The
official catalog stays below 1.0.0 until keelson itself reaches 1.0.0
([ADR 0097](../adr/0097-versions-below-1-0-0.md)).

A source's CI, or [`keelson release`](cli.md#release) for a source without CI,
checks the mechanical rows: a removed file or a new hook without a major bump
fails, and so does content that changed with no version bump. See
[Validator](validator.md#versions),
[ADR 0018](../adr/0018-per-pack-semver-and-tags.md) and
[ADR 0048](../adr/0048-release-from-a-source-repository.md).

## Format number

`schema` is the manifest format number, currently `1`. Bundle files, the keelson
file, the lockfile and the facts file carry the same field. The CLI refuses a
manifest whose `schema` it does not know, and says to upgrade. A pack that uses
a feature newer than its schema number sets `minKeelson`.

## Open questions

- **Remote MCP servers.** Not in the v1 format.
