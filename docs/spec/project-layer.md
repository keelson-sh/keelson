# Project layer

The project layer is everything in a repository that tells generic pack content
about this particular project. It is project-owned: keelson creates it once and
never overwrites it afterwards
([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)). Terms are
defined in [Concepts](concepts.md).

## Layout

```
.agents/
  skills/            pack-owned and project-owned skills, side by side
  rules/             the same, for rules
  project/
    facts.json       short facts
    hooks.json       project-owned hooks
    hooks/           their modules
    checks.json      project-owned checks
    checks/          their scripts
    mcp.json         project-owned MCP entries
```

Long facts are Markdown files that can live anywhere in the repository. The
facts file records where each one is, so an existing file such as
`docs/tracker-conventions.md` stays where it is.

## The facts file

`.agents/project/facts.json` holds the short facts and the paths of the long
facts. It is plain JSON, committed, and edited by hand, by an agent or by
`keelson facts set`, which sets any short fact, a long fact's path and a
workspace's values ([CLI](cli.md#facts),
[ADR 0069](../adr/0069-what-facts-set-accepts.md)).

### Short fact keys

Short facts use a fixed set of keys that keelson defines. A pack's
`facts.requires` may name only these keys. The fixed set is what lets install
check a pack's needs against a repository, and lets two packs mean the same
thing by `commands.test`.

| Key                    | Type             | Meaning                                                                      | Example            |
| ---------------------- | ---------------- | ---------------------------------------------------------------------------- | ------------------ |
| `schema`               | integer          | Format number.                                                               | `1`                |
| `project.name`         | string           | The project's name.                                                          | `"Corner Shop"`    |
| `project.kind`         | string           | What kind of project it is.                                                  | `"website"`        |
| `language.prose`       | string           | Language for docs and prose.                                                 | `"en"`             |
| `language.ui`          | string           | Language of the product's interface.                                         | `"fa"`             |
| `stack.packageManager` | string           | The package manager.                                                         | `"npm"`            |
| `stack.manifests`      | array of strings | Paths of the package manifests. These stay authoritative for exact versions. | `["package.json"]` |
| `commands.install`     | string           | Install dependencies.                                                        | `"npm ci"`         |
| `commands.dev`         | string           | Start the development server.                                                | `"npm run dev"`    |
| `commands.build`       | string           | Build.                                                                       | `"npm run build"`  |
| `commands.test`        | string           | Run the tests.                                                               | `"npm test"`       |
| `commands.lint`        | string           | Lint.                                                                        | `"npm run lint"`   |
| `commands.format`      | string           | Format.                                                                      | `"npm run format"` |
| `tracker.type`         | string           | Issue tracker host.                                                          | `"github"`         |
| `tracker.cli`          | string           | The tracker's command-line tool.                                             | `"gh"`             |
| `docs`                 | object           | Map of long-fact names to paths. See [Long facts](#long-facts).              |                    |
| `workspaces`           | object           | Path-scoped overrides. See [Workspaces](#workspaces).                        |                    |

The set grows with CLI releases. The v1 catalog decides which further keys it
needs ([Catalog](../catalog.md)). A key outside the set is a warning, not an
error, so a file an agent wrote into, or one written for a newer CLI, still
loads. No pack can require such a key
([ADR 0033](../adr/0033-file-format-details.md)).

The facts file does not copy stack versions. A version written in two places
drifts, so `stack` names the package manager and points at the manifests, and a
skill that needs a version reads it from the manifest.

### Long facts

A long fact is a Markdown file. The `docs` map gives each one a name and a path.
The file may be a folder's `README.md` index that links to smaller files, as the
decision index does; a skill reads the index first and follows its links
([ADR 0099](../adr/0099-small-indexed-documents.md)). Names are free. A pack's
`facts.reads` lists the names its skills use, next to any short fact keys it
reads only when present ([Pack format](pack-format.md#fields),
[ADR 0035](../adr/0035-hash-inputs-consent-optional-facts.md)). Its
`facts.writes` lists the names its skills create and register, as kickoff does
for the documents it writes
([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)).

These names are shared by convention, so that official packs agree on them:

| Name                  | Holds                                                                                                                                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index`               | The map of the project's documents: what each folder and file holds, and what to read first ([ADR 0099](../adr/0099-small-indexed-documents.md)).                                                                                         |
| `brief`               | What the project is and who it is for.                                                                                                                                                                                                    |
| `decisions`           | The project's decisions: an index, with one file per decision ([ADR 0099](../adr/0099-small-indexed-documents.md)).                                                                                                                       |
| `brand`               | What the product looks and sounds like: assets, colours, type, images, tone ([ADR 0099](../adr/0099-small-indexed-documents.md)).                                                                                                         |
| `glossary`            | Domain terms.                                                                                                                                                                                                                             |
| `backlog`             | The first milestone's task list ([ADR 0078](../adr/0078-backlog-is-a-shared-document-name.md)).                                                                                                                                           |
| `tracker-conventions` | How the project uses its issue tracker.                                                                                                                                                                                                   |
| `testing-conventions` | Where tests live, the framework and runner, naming, fixtures and factories, and what is mocked. The project's file wins over the `testing` rule where they differ ([ADR 0090](../adr/0090-testing-conventions-is-a-shared-long-fact.md)). |

### Workspaces

One keelson install serves a whole monorepo
([ADR 0020](../adr/0020-one-install-per-monorepo.md)). A key under `workspaces`
is a path from the repository root, and its value holds facts in the same shape
as the root: fact groups and `docs`. It has no `schema`, and workspaces do not
nest.

Resolution for a given file:

1. Find every workspace path that contains the file.
2. Take the longest matching path.
3. Use a fact set there. Anything not set there falls back to the root value.

A task that touches two workspaces uses each file's own facts.

### Secrets

The facts file is committed. A value that looks like a token makes verify warn
([Lockfile and updates](lockfile-and-updates.md#read-only-enforcement)).

### Example

```json
{
  "schema": 1,
  "project": { "name": "Corner Shop", "kind": "website" },
  "language": { "prose": "en", "ui": "fa" },
  "stack": { "packageManager": "npm", "manifests": ["package.json"] },
  "commands": {
    "install": "npm ci",
    "dev": "npm run dev",
    "build": "npm run build",
    "test": "npm test",
    "lint": "npm run lint",
    "format": "npm run format"
  },
  "tracker": { "type": "github", "cli": "gh" },
  "docs": {
    "index": "docs/README.md",
    "brief": "docs/product/README.md",
    "decisions": "docs/decisions/README.md",
    "glossary": "docs/glossary.md",
    "tracker-conventions": "docs/tracker-conventions.md"
  },
  "workspaces": {
    "services/api": {
      "stack": {
        "packageManager": "uv",
        "manifests": ["services/api/pyproject.toml"]
      },
      "commands": { "test": "uv run pytest", "lint": "uv run ruff check" }
    }
  }
}
```

For a file under `services/api/`, `commands.test` is `uv run pytest` and
`commands.build` is `npm run build` (from the root).

## How a skill uses a fact

Skills read facts at run time
([ADR 0009](../adr/0009-skills-read-facts-at-run-time.md)). A skill names the
fact at the point where it needs it:

> Run the project's test command (`commands.test`) and read the output before
> you change anything.

A long fact is named the same way, as `docs.<name>`, for example
`` `docs.glossary` `` for the glossary. The validator finds facts by these names
([Validator](validator.md#generic-content)).

A skill does not say where facts are stored. The keelson block in the entry file
says that once, for every skill and every agent:

> Project facts are in `.agents/project/facts.json`. When a skill names a fact
> such as `commands.test`, read it there. For a file inside a path listed under
> `workspaces`, use that workspace's value. If a fact is missing, ask the user,
> write the answer into the facts file, then continue. Never guess a fact.

### Missing facts at run time

When a skill needs a fact that is not in the facts file, the agent asks the
user, writes the answer into the facts file, and continues. It never guesses.

### What the validator enforces

- A skill or rule may not state a command, stack or tracker itself.
- Every fact a skill names must be listed in its pack's manifest.
- Every fact the manifest lists must be named somewhere in the pack.

See [Validator](validator.md#generic-content).

### The entry file carries no facts in v1

The entry file's keelson block holds only fixed text: where the facts are and
what to do when one is missing. It does not inline fact values such as the test
command.

A generated copy would go stale the moment someone edits the facts file, and
agents edit it at run time. Regenerating the copy needs keelson, which teammates
do not install ([ADR 0023](../adr/0023-checks-are-node-scripts.md)). The cost is
one small file read when a skill names a fact. If agents turn out to skip that
read, inlining can be added later without a format change.

## Install-time facts check

When a pack is added or updated, keelson compares its `facts.requires` and the
long facts in its `facts.reads` with the facts file. `add` checks every pack it
installs; `update` checks each pack whose version or content the plan changes,
and no other
([ADR 0070](../adr/0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)).

- Each missing short fact is reported by name, with the pack that needs it. A
  fact counts as set only when the root of the facts file has it: a value set
  only under a workspace leaves it missing at the root, which files outside
  every workspace fall back to.
- In a terminal, keelson offers to ask for the values there and then: one yes/no
  question, "Enter the missing facts now?", then a plain prompt per missing
  short fact. An empty answer leaves the fact unset. The answer for
  `stack.manifests` is split on spaces into items. The answers are written to
  the root of the facts file in the same plan, which creates the file when it is
  missing. An answer the facts file does not allow leaves the fact unset, with a
  warning.
- A missing fact does not stop the install, and in a run without questions it
  does not change the exit code. The skill asks for it at run time anyway.
- A missing long fact, a name with no entry in the root `docs` map, is only
  reported. The file an entry points at is not checked.
- A long fact that a pack in the same plan or in the lockfile, a fork included,
  lists in `facts.writes` is not reported: that pack's skill creates and
  registers it. A pack the plan installs counts as the plan installs it
  ([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)).
- A short fact listed in `facts.reads` is optional: the pack works without it,
  so a missing one is not reported.
- A facts file that is not valid is not checked, with a warning.

The lockfile records each pack's `facts`, so the check and `keelson facts` work
offline. A pack locked before the lockfile recorded them shows no needs until
its next update.

`keelson facts` shows the facts file against what installed packs need at any
time ([CLI](cli.md#facts)).

## Project-owned content

A repository's own skills, rules, hooks, checks and MCP entries are first-class
([ADR 0014](../adr/0014-team-content-is-project-owned.md),
[ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)). Team-specific
skills, such as skills for a team's tracker CLI or its house writing style, are
content of this kind.

| Content     | Where it lives                                                      |
| ----------- | ------------------------------------------------------------------- |
| Skills      | `.agents/skills/<name>/`                                            |
| Rules       | `.agents/rules/<name>.md`                                           |
| Hooks       | `.agents/project/hooks.json`, modules in `.agents/project/hooks/`   |
| Checks      | `.agents/project/checks.json`, scripts in `.agents/project/checks/` |
| MCP entries | `.agents/project/mcp.json`                                          |

- **Same formats as pack content**
  ([Pack format](pack-format.md#content-types)). A fork therefore needs no
  conversion, and promoting a project-owned skill to a pack later is a move plus
  a manifest.
- **Hooks, checks and MCP entries are JSON lists.** `hooks.json`, `checks.json`
  and `mcp.json` each hold a list in the shape of the manifest's `hooks`,
  `checks` and `mcp` ([Pack format](pack-format.md#fields)). A hook's `module`
  and a check's `script` are read from `.agents/project/`, as a pack's are from
  its folder: `hooks/x.mjs` is `.agents/project/hooks/x.mjs`. Ids and server
  names are unique within one file; a project id may equal a pack's
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)). A
  project MCP server with the name of a pack's server is written in place of the
  pack's ([ADR 0106](../adr/0106-a-project-mcp-entry-stands-in-for-a-packs.md)).
  A fork needs neither file, because its lockfile entry keeps its lists.
- **Ownership.** The lockfile lists every pack-owned path. Anything else in
  `.agents/skills/` or `.agents/rules/` is project-owned. That covers skills the
  team wrote and skills another tool installed, such as the skills CLI.
- **Every agent gets them.** Sync copies project-owned skills to the second
  skills folder, lists project-owned rules in the entry file's rule index, and
  writes project-owned hooks and MCP entries into each agent's config next to
  the pack-owned ones ([Adapters](adapters.md)). The runner runs the project's
  hooks and checks after the packs' and the forks', named `project` where a
  pack's name would be ([CLI](cli.md#the-runner)). A fork's hooks and checks are
  named by the fork ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).
- **Never overwritten, never pinned.** keelson does not overwrite them or pin
  them to a hash, and project-owned hooks and checks need no script consent.
  Verify only confirms that their generated copies match the originals, and that
  `hooks.json`, `checks.json` and `mcp.json` are valid
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)).
- **Lighter validation.** Structural problems are errors; quality findings are
  warnings; the rule against naming a stack or command does not apply
  ([Validator](validator.md#project-owned-content)).
- **Nested instruction files stay as they are**
  ([ADR 0020](../adr/0020-one-install-per-monorepo.md)). Per-package `AGENTS.md`
  files and READMEs are project-owned. keelson does not edit them and never
  creates a `.agents/` folder below the repository root.

## Who fills the project layer

| Who     | When                | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kickoff | New project         | The interview's answers become the facts file and the long facts ([Kickoff](../product/kickoff.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Adopt   | Existing repository | The CLI fills what it can read without judgment: the package manager from lockfiles, commands from script entries, workspaces from workspace manifests, the tracker host from the git remote. It shows what it found for confirmation, asks where two candidates fit one fact, and without a terminal leaves such a fact out and names it. A workspace records its own manifests and each value that differs from the root's ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)). What needs judgment, such as the conventions a codebase follows, is left to a skill the agent runs. |
| Anyone  | Any time            | Edits the plain JSON by hand or through an agent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A skill | At run time         | Writes a missing fact after asking the user.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
