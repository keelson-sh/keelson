# Lockfile and updates

keelson copies pack files into the repository and pins them with a lockfile
([ADR 0001](../adr/0001-copy-packs-into-the-repo.md)). This page is the
reference for keelson's own files, the content hash, read-only enforcement,
version selection, update, conflicts, forks and fetching. Terms are defined in
[Concepts](concepts.md).

## keelson's files in a repository

Everything keelson owns sits in one folder:

```
.agents/keelson/
  config.json        the keelson file: what this repository wants
  lock.json          the lockfile: exactly what is installed
  runner.mjs         the runner
  hooks/<pack>/      hook modules from installed packs and forks
  checks/<pack>/     check scripts from installed packs and forks
  licenses/<pack>/   upstream license and NOTICE files of adapted packs
```

Every command that writes the lockfile also writes `runner.mjs`, from the copy
built into the CLI package
([ADR 0041](../adr/0041-keelsons-generated-files.md)).

`<pack>` is the pack's name without its namespace. Skills and rules install to
`.agents/skills/<name>/` and `.agents/rules/<name>.md`
([ADR 0007](../adr/0007-flat-native-layout.md)). An adapted pack's upstream
license and NOTICE files install to `licenses/<pack>/` under their path in the
pack ([ADR 0039](../adr/0039-install-layout.md)).

## The keelson file

`.agents/keelson/config.json` states intent. People change it through commands,
and it changes rarely.

```json
{
  "schema": 1,
  "agents": ["claude-code", "codex", "cursor", "copilot", "opencode"],
  "sources": { "official": "https://github.com/keelson-sh/keelson-catalog" },
  "bundles": {
    "official/software-engineering": { "declined": ["official/tdd"] }
  },
  "packs": ["official/git-guard"],
  "pinned": { "official/grilling": "1.2.0" }
}
```

| Field     | Meaning                                                                                                                                                                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema`  | Format number.                                                                                                                                                                                                                         |
| `agents`  | Agent ids the project uses. Decides which adapter files exist ([Adapters](adapters.md#skills-folders)).                                                                                                                                |
| `sources` | Short name to URL, or local folder path, for each source. `official` is written at init ([Sources and trust](sources-and-trust.md)). `source add` creates the file when it is missing ([CLI](cli.md#source)).                          |
| `bundles` | Bundle subscriptions, each with the packs the repository declined ([ADR 0021](../adr/0021-bundles-are-subscriptions.md)).                                                                                                              |
| `packs`   | Packs added directly, not through a bundle. A pack that `add` installs because another requires it is added here too ([ADR 0045](../adr/0045-required-packs-in-the-lockfile-and-packs.md)).                                            |
| `pinned`  | Packs held at one version: `update` leaves them alone. `add <pack>@<version>` pins a pack, and `add <pack>` on an installed pack removes its pin, then updates it ([ADR 0046](../adr/0046-add-on-an-installed-pack-and-unpinning.md)). |

## The lockfile

`.agents/keelson/lock.json` states fact. Only keelson writes it.

```json
{
  "schema": 1,
  "writtenBy": "keelson 1.4.0",
  "agentTable": "2026-12-15",
  "packs": {
    "official/grilling": {
      "version": "1.2.0",
      "commit": "9f2c1e…",
      "hash": "5d41…",
      "via": "official/software-engineering",
      "requires": ["official/git-guard"],
      "mcp": [
        {
          "name": "playwright",
          "command": "node",
          "args": ["node_modules/@playwright/mcp/cli.js", "--headless"],
          "env": ["PLAYWRIGHT_BROWSERS_PATH"]
        }
      ],
      "hooks": [
        {
          "id": "lint-on-edit",
          "event": "after-file-edit",
          "module": "hooks/lint-on-edit.mjs",
          "match": ["**/*.ts"]
        }
      ],
      "checks": [
        {
          "id": "tests-exist",
          "script": "checks/tests-exist.mjs",
          "description": "Every source file has a test file."
        }
      ],
      "facts": { "requires": ["commands.test"], "reads": ["glossary"] },
      "files": {
        ".agents/keelson/checks/grilling/tests-exist.mjs": "2c1d…",
        ".agents/keelson/hooks/grilling/lint-on-edit.mjs": "7f3a…",
        ".agents/skills/grilling/SKILL.md": "93c3…"
      }
    }
  },
  "bundles": {
    "official/software-engineering": { "version": "1.3.0", "commit": "77ab…" }
  },
  "forks": {
    "tdd": {
      "from": "official/tdd",
      "version": "1.1.0",
      "commit": "c04d…",
      "hash": "b22c…",
      "files": { ".agents/skills/tdd/SKILL.md": "1d9e…" }
    }
  },
  "adapters": {
    ".agents/keelson/runner.mjs": "8e1f…",
    ".claude/rules/testing.md": "4a7b…",
    ".claude/skills/grilling/SKILL.md": "93c3…",
    ".gitattributes#keelson": "c7d2…",
    ".mcp.json#mcp/mcpServers/playwright": "6a1f…",
    "AGENTS.md#keelson": "e3b0…",
    "CLAUDE.md": "0b6e…"
  },
  "notInstalled": { "aider": ["skills", "mcp", "hooks"] }
}
```

| Field          | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schema`       | Format number.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `writtenBy`    | The CLI version that wrote the file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `agentTable`   | The date of the agent table used to generate adapter files: the table's own `date` ([Adapters](adapters.md#the-agent-table), [ADR 0041](../adr/0041-keelsons-generated-files.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `packs`        | Per installed pack: version, commit, content hash, the bundle it came through (`via`), the packs it requires (`requires`), and every installed path with its file hash. This answers "which pack owns this file?" ([ADR 0007](../adr/0007-flat-native-layout.md)). For a pack with scripts from a non-official source, the entry also records script consent as `consent`: `{ "date": "2026-12-15", "scripts": { "<installed path>": "<file hash>" } }` ([Sources and trust](sources-and-trust.md#script-consent)). `requires` lists the required packs as namespaced names resolved at install: a bare `notes` in a pack from `myteam` is recorded as `myteam/notes`, and `official/git-guard` as it is. It is present only when the manifest requires something, and `remove` reads it ([ADR 0045](../adr/0045-required-packs-in-the-lockfile-and-packs.md)). `mcp` lists the pack's MCP entries as its manifest gives them ([Pack format](pack-format.md#mcp-config)); it is present only when the manifest has some, and the agents' MCP config is written from it, offline ([ADR 0051](../adr/0051-mcp-entries-in-the-lockfile.md)). `hooks` and `checks` list the pack's hooks and checks as its manifest gives them ([Pack format](pack-format.md#hooks)): a hook's `id`, `event`, `module` and any `match`, and a check's `id`, `script` and `description`. `module` and `script` are paths inside the pack, such as `hooks/lint-on-edit.mjs`, which installs as `.agents/keelson/hooks/<pack>/lint-on-edit.mjs`. Each list is present only when the manifest has some, and the runner and sync read them offline ([ADR 0056](../adr/0056-hooks-and-checks-in-the-lockfile.md)). `facts` records the manifest's `facts` as it gives them, `requires`, `reads` and `writes`, each list only when it is not empty, and a lockfile without `writes` stays valid ([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)); it is present only when the manifest names a fact, and `keelson facts` and the install-time facts check read it offline ([ADR 0070](../adr/0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)). |
| `bundles`      | Per subscribed bundle: version and commit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `forks`        | Per fork, by the pack's name without its namespace: the pack it came from as `from`, its version and commit, and its content hash, all as the pack entry had them at the moment of forking ([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)). Then the pack entry's `requires`, `mcp`, `hooks`, `checks`, `facts` and `files`, each present when the pack entry had it; no `via` and no `consent`. Sync, the runner and the facts commands read the lists as they read a pack's, and verify never checks `files`, which records the paths that belong to the fork ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `adapters`     | The hash of every generated file, the runner included, of each keelson block inside a project-owned file, and of each MCP and hook entry keelson wrote into an agent's config. A generated file's hash is its file hash: skill copies, native rule copies, an entry pointer file keelson created, such as `CLAUDE.md`, and keelson's own hook file, such as `.github/hooks/keelson.json`. A keelson block's key is the file's path and `#keelson`: `.gitattributes#keelson`, `AGENTS.md#keelson`, and a pointer block such as `CLAUDE.md#keelson`. Its hash covers the text from the begin-marker line through the end-marker line, inclusive, as a file hash named by the file's base name ([ADR 0041](../adr/0041-keelsons-generated-files.md)). An MCP entry's key is the config file's path, `#mcp/`, then each key from the file's root to the servers and the server's name, joined with `/`, with `~` written `~0` and `/` written `~1` as in a JSON pointer: `.mcp.json#mcp/mcpServers/playwright`, `.codex/config.toml#mcp/mcp_servers/playwright`. Its hash covers the entry's canonical form, as a file hash named by the file's base name: the entry's value written as JSON without spaces, with the keys of every object sorted by their UTF-16 code units. A TOML entry is read as the same value, its tables and inline tables as objects; a TOML number, date or time, which keelson never writes, counts as `{"toml":"<its text>"}`. A hook entry's key is the hook file's path, `#hooks/`, then the agent's name for the event, the agent and the canonical event, joined with `/` and escaped the same way: `.claude/settings.json#hooks/PreToolUse/claude-code/before-shell-command`. Its hash covers the whole element of the event's list that holds keelson's line for that agent and event, in the same canonical form ([Adapters](adapters.md#hook-config), [ADR 0059](../adr/0059-hook-config-writer.md)).                                                                                                                                                                                                                        |
| `notInstalled` | Per agent, the content types installed content has that the agent does not get, in the report's column order; only agents that lack one are listed, and the field is left out when none does. Every writing command writes it. The record behind the agent report ([Adapters](adapters.md#reporting-what-an-agent-cannot-use)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Keys are sorted and each pack is one block, so two branches that changed
different packs merge without touching each other.

## Content hash

keelson uses the content-hash algorithm documented by the skills CLI, with its
published test vectors, and applies it to the files a pack installs:

1. Paths are written with `/`.
2. In text files, CRLF becomes LF.
3. Files are sorted by the bytes of their path.
4. Each file's path, length and content go into one SHA-256.

What is hashed ([ADR 0035](../adr/0035-hash-inputs-consent-optional-facts.md)):

- **A pack's hash** covers every file the pack installs, with its path inside
  the pack, such as `skills/tdd/SKILL.md` or `checks/tests-exist.mjs`. Files a
  pack does not install, such as `pack.json` and `README.md`, are left out. The
  same hash therefore comes from the source's tag and from the installed copies,
  and a change in where keelson installs files does not change it.
- **A file's hash**, in `files` and `adapters`, is the content hash of that file
  alone, named by its base name. For `SKILL.md` holding `# hi` and a newline it
  is `93c3…`, the skills CLI's second test vector, which is also what the skills
  CLI records for a single file.

Normalising line endings means the hash still matches when git checks a file out
with CRLF on Windows. Because the algorithm is specified and tested elsewhere,
other tools can reproduce it.

A file's executable bit is not part of the hash, because Windows does not keep
it. Nothing in keelson depends on it: hooks and checks are started with `node`.

keelson writes a marked block into the repository's `.gitattributes`. It marks
adapter copies as generated, so review tools collapse them, and asks git to keep
pack-owned files with LF endings. For that it holds one line per pack-owned file
in the lockfile, across all installed packs, one for the runner, and one per
adapter file, such as a skill copy, a native rule copy, a pointer file keelson
created or keelson's own hook file, sorted by path: `<path> text eol=lf` for a
text file, and `<path> -text` for a binary file, by the same test the hash uses
(a file with a NUL byte is binary). An adapter copy's line adds
`linguist-generated=true gitlab-generated=true`, which GitHub and GitLab read as
generated. Each path is written as it is, with no quoting or escaping, because
every file a pack installs has a path of ASCII letters, digits, `.`, `_`, `-`
and `/` only ([ADR 0042](../adr/0042-installed-path-names.md)). A skill keelson
copies must have such paths too, project-owned ones included
([Open questions](#open-questions)). Its markers copy those of the entry file's
block ([ADR 0041](../adr/0041-keelsons-generated-files.md)):

```
# keelson:begin — generated, edit outside this block
.agents/keelson/runner.mjs text eol=lf
.agents/skills/grilling/SKILL.md text eol=lf
.claude/skills/grilling/SKILL.md text eol=lf linguist-generated=true gitlab-generated=true
# keelson:end
```

A missing `.gitattributes` is created with only the block. The rest of an
existing file is kept as it is, and when the markers are missing, the block is
added at the end. The block's hash is in the lockfile's `adapters` as
`.gitattributes#keelson`, so verify notices a hand edit.

## Read-only enforcement

Pack-owned files are read-only
([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)). Read-only is a
rule that is checked, not a file permission. Permissions do not survive git and
mean little on Windows.

### What verify checks

1. Every pack-owned file exists and matches its hash.
2. No file has been added inside a pack-owned skill folder.
3. Every adapter file, the runner, each keelson block and each keelson-written
   config entry matches its hash, and every copy of a project-owned skill
   matches its original. Each project-owned skill has a copy in every second
   skills folder the keelson file's agents need, chosen as `sync` chooses them
   ([ADR 0066](../adr/0066-the-runners-sync.md)).
4. The lockfile does not point at a local folder
   ([Sources and trust](sources-and-trust.md#local-folder-sources)).
5. The project's own `.agents/project/hooks.json`, `checks.json` and `mcp.json`,
   where they exist, are valid
   ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)). They
   are not pinned to a hash.
6. Warning only: a value in the facts file looks like a secret.
7. Warning only: the runner recorded a hook payload whose shape differs from the
   agent's row ([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)).

Verify does not compare a lockfile entry's `hooks` and `checks` with its
`files`. An official pack whose manifest names a script it does not have
installs with that validator finding shown as a warning, so a lockfile can name
a hook module or a check script that is not in the repository. The runner's
`hook` allows such a hook with one warning
([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)), and `checks`
reports such a check as a finding, so CI fails
([ADR 0060](../adr/0060-how-the-runner-runs-checks.md)).

### Where verify runs

- **In CI**, as `node .agents/keelson/runner.mjs verify`. This is the
  enforcement point, and it needs Node and nothing else
  ([ADR 0023](../adr/0023-checks-are-node-scripts.md)). keelson prints the one
  step to add for GitHub Actions and for GitLab CI. It does not edit CI files,
  which are project-owned.
- **Before each commit**, optionally, through the same line in a pre-commit
  hook. The checks have their own line there,
  `node .agents/keelson/runner.mjs checks --staged`
  ([ADR 0060](../adr/0060-how-the-runner-runs-checks.md)).
- **By hand**, at any time, with `keelson verify` or the runner.

Both run the same code and print the same text. The runner checks the repository
that holds it, from any working folder ([CLI](cli.md#the-runner)). On a Node
older than the runner's floor, the runner's `verify` and `checks` print one line
saying they need Node 22 or later, then fail when the `CI` environment variable
is set and pass elsewhere, so a commit is never blocked
([ADR 0044](../adr/0044-verify-below-the-node-floor.md),
[ADR 0061](../adr/0061-checks-below-the-node-floor.md)).

### Failure output

A failure names the file, says what differs, and gives the way out. For a
pack-owned file the two ways out are restoring the file (`keelson repair`) and
forking the pack to edit it (`keelson fork`). Each finding is printed as its
file (with a line where there is one), severity and id, then what differs, then
the fix; a summary line counts the packs checked, the errors and the warnings.
With `keelson verify --json`, the same findings are data. Verify exits non-zero
on any error; warnings alone exit 0.

| Id                                   | File                         | What differs                                                                                                                                                                                                               | Way out                                                                                                  |
| ------------------------------------ | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `lockfile-missing`                   | the lockfile                 | There is no lockfile.                                                                                                                                                                                                      | Restore it from git, or install packs with `keelson add`.                                                |
| `lockfile-invalid`                   | the lockfile                 | It is not JSON or fails its schema; one finding per issue, with its line.                                                                                                                                                  | As the issue says.                                                                                       |
| `keelson-file-invalid`               | the keelson file             | The same, for the keelson file.                                                                                                                                                                                            | As the issue says.                                                                                       |
| `pack-file-edited`                   | the file                     | Its hash differs from the locked one.                                                                                                                                                                                      | `keelson repair <pack>`, or `keelson fork <pack>` to change it.                                          |
| `pack-file-missing`                  | the file                     | A locked file is missing.                                                                                                                                                                                                  | `keelson repair <pack>`, or `keelson fork <pack>` to change it.                                          |
| `pack-file-added`                    | the file                     | A file the lockfile does not list sits in a pack-owned skill folder.                                                                                                                                                       | Move it out of the skill folder, or `keelson fork <pack>` to keep it there.                              |
| `generated-file-edited`              | the file                     | A generated file in `adapters`, such as the runner, a skill or rule copy or a pointer file, differs from its hash.                                                                                                         | `keelson sync`.                                                                                          |
| `generated-file-missing`             | the file                     | A generated file in `adapters` is missing.                                                                                                                                                                                 | `keelson sync`.                                                                                          |
| `block-edited`                       | the file with the block      | The keelson block, markers included, differs from its hash.                                                                                                                                                                | `keelson sync`, with your own lines outside the block.                                                   |
| `block-missing`                      | the file with the block      | The file, or a marker line of the block, is missing.                                                                                                                                                                       | `keelson sync`.                                                                                          |
| `mcp-entry-edited`                   | the config file              | An MCP entry keelson wrote differs from its hash.                                                                                                                                                                          | `keelson sync`, with servers of your own under other names.                                              |
| `mcp-entry-missing`                  | the config file              | An MCP entry keelson wrote is not in the file, or the file is missing or cannot be read as JSON or TOML.                                                                                                                   | `keelson sync`.                                                                                          |
| `hook-entry-edited`                  | the hook file                | A hook entry keelson wrote differs from its hash.                                                                                                                                                                          | `keelson sync`, with hooks of your own in groups of their own.                                           |
| `hook-entry-missing`                 | the hook file                | A hook entry keelson wrote is not in the file, or the file is missing or cannot be read as JSON.                                                                                                                           | `keelson sync`.                                                                                          |
| `skill-copy-stale`                   | the copy                     | A copy of a project-owned skill differs from its original, its original is gone, or a file of the original has no copy, also in a second skills folder the agents need that holds no copy of the skill yet.                | `keelson sync`, or `node .agents/keelson/runner.mjs sync` ([ADR 0066](../adr/0066-the-runners-sync.md)). |
| `adapter-unknown`                    | the lockfile                 | An `adapters` entry is not one this version of verify can check. It fails, never passes.                                                                                                                                   | `keelson sync`, which writes the lockfile and the runner again.                                          |
| `source-local-folder`                | the lockfile                 | A locked pack or bundle comes from a source that is a local folder.                                                                                                                                                        | Install it again from a released source before committing.                                               |
| `source-not-named`                   | the keelson file             | A locked pack or bundle's source is not in the keelson file's `sources`.                                                                                                                                                   | Add the source with `keelson source add`, naming a released source.                                      |
| `project-file-invalid`               | the project file, its line   | `.agents/project/hooks.json`, `checks.json` or `mcp.json` is not JSON, not a list, or has an entry the manifest's list does not allow, or an id or name twice; one finding per issue, or one when the file cannot be read. | As the issue says.                                                                                       |
| `facts-secret` (warning)             | the facts file, its line     | The line looks like it holds a secret, by the validator's patterns.                                                                                                                                                        | Remove the value and rotate it.                                                                          |
| `hook-payload-mismatch` (warning)    | the record in the git folder | An agent called the runner's `hook` with a payload that lacked what its row names; the hooks allowed. One per agent, event and what was missing.                                                                           | Update keelson and sync, or report it; delete the record to clear it.                                    |
| `hook-warnings-unreadable` (warning) | the record in the git folder | The record cannot be read.                                                                                                                                                                                                 | Delete it.                                                                                               |

The file with the block is the one its `adapters` key names: `.gitattributes`,
`AGENTS.md`, or an entry pointer's file such as `CLAUDE.md`. Verify finds the
block by its markers, the `#` comment markers in `.gitattributes` and the
Markdown markers elsewhere, without the agent table.

An MCP entry's file is likewise the one its `adapters` key names, and the key
says where the entry sits, so verify finds it without the agent table: it reads
a file whose name ends in `.toml` with the same minimal TOML reader the writer
uses, and any other file as plain JSON, then hashes the entry's canonical form
([The lockfile](#the-lockfile)). A change to the entry's content is
`mcp-entry-edited`; a change only to its layout, or to anything else in the
file, is not a finding.

A hook entry's file is the one its `adapters` key names. Verify reads it as
plain JSON and finds the entry as the first element of the list
`hooks.<EventName>` that holds keelson's line for the agent and event the key
names, without the agent table ([Adapters](adapters.md#hook-config)). A change
to that element, such as a handler added to keelson's group, is
`hook-entry-edited`; a change only to its layout, or to anything else in the
file, is not a finding.

The record in the git folder is `.git/keelson/hook-warnings.json`, or the same
path in the git folder a `.git` file points at, as in a worktree. The runner
writes it when an agent's payload does not have the shape the agent's row
describes ([Adapters](adapters.md#hook-translation)). git does not track it, so
CI never has one, and the warnings do not change the exit code
([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)).

A local folder is any `sources` value that is not a git URL, the same rule
install uses ([ADR 0038](../adr/0038-resolve-apart-from-install.md)). Without a
valid lockfile, only the project file, facts and hook warning checks run;
without a valid keelson file, the source check is skipped. Verify reads a
lockfile written by a newer keelson without refusing it, because the runner in
the repository matches the lockfile ([Conflicts](#conflicts)).

### Preventing violations early

- The keelson block in the entry file says that files listed in the lockfile are
  read-only and that changing one means forking its pack.
- The `read-only-guard` pack ([Catalog](../catalog.md)) ships an edit hook that
  tells the agent, right after it edits a pack-owned file, a file a pack entry
  lists under `files`, that the edit will fail verify and that changing the file
  means forking its pack with `keelson fork <pack>`. It finds the repository
  root from where it is installed, four folders above
  `.agents/keelson/hooks/read-only-guard/<module>`, so it works from any session
  folder.

### Repair

`keelson repair [pack]` restores pack-owned files to their locked content by
fetching the locked version again. It needs access to the source, so it is for
the person who manages packs, not for every teammate. It covers every pack with
an edited or missing file, or the one named, and leaves a file added to a pack's
skill folder in place, naming it ([ADR 0072](../adr/0072-repair.md),
[CLI](cli.md#repair)).

## Version selection

Versions are per pack, one git tag per version
([ADR 0018](../adr/0018-per-pack-semver-and-tags.md)). For each source, keelson
lists the tags under `refs/tags/keelson/`. That gives every published version of
every pack and bundle, with its commit, without downloading content
([Fetch mechanics](#fetch-mechanics)).

A major version is one on a later release line: a higher first number, or, below
1.0.0, a higher second number
([Version numbers](pack-format.md#version-numbers),
[ADR 0097](../adr/0097-versions-below-1-0-0.md)).

For a pack that is not installed, `add` without a version picks the newest
version that is not a pre-release, of any major. When the source has only
pre-release versions of the pack, `add` refuses and says to name a version: a
pre-release is installed only through `add <pack>@<version>`
([CLI](cli.md#add)). A required pack or a bundle's pack that is not installed is
read the same way, and a bundle is followed only at versions that are not
pre-releases.

For each installed pack:

| Situation                        | Result                                                |
| -------------------------------- | ----------------------------------------------------- |
| Newer version, same major number | The newest one is applied.                            |
| Newer major version              | Asked about. In a non-interactive run, only reported. |
| Pack is pinned                   | Left alone.                                           |
| Pre-release version              | Ignored unless asked for by name.                     |

The question about a newer major offers the newest version of the newest major.
On a no, or in a non-interactive run, the newest newer version of the same major
is applied when there is one ([CLI](cli.md#update)). Bundles follow the same
rule. What counts as major, minor and patch is defined in
[Pack format](pack-format.md#version-numbers).

## Update flow

Update is all-or-nothing:

1. Fetch each chosen version.
2. Validate anything from a non-official source
   ([Sources and trust](sources-and-trust.md#validation-and-the-unverified-label)).
3. Show the plan: per pack the old and new version, the files that change, every
   executable change called out by name, any fact that is now required, and what
   each agent cannot use.
4. Write the files, regenerate the adapter files, write the lockfile.

If any step fails, nothing is left half-written. Update never commits. The
result is a working-tree change that a person reviews as a diff and commits.

`keelson outdated` shows the same plan and changes nothing
([CLI](cli.md#outdated)).

## Bundles as subscriptions

Installing a bundle subscribes the repository to it
([ADR 0021](../adr/0021-bundles-are-subscriptions.md)):

- `keelson add <bundle>` records the bundle in the keelson file's `bundles` and,
  with its version and commit, in the lockfile's `bundles`. It installs each
  listed pack that is not declined and not installed, at its newest version,
  with the bundle as its `via`. A listed pack that is already installed keeps
  its version and its `via`, or stays direct ([CLI](cli.md#add)).
- A pack that joins the bundle in a later version is offered at update, never
  added by itself. A yes installs it with the bundle as its `via`. A pack that
  is already installed directly stays direct and is not offered.
- A pack the user says no to, or removes with `keelson remove`, is recorded
  under `declined` for that bundle in the keelson file, and is never offered
  again.
- A pack dropped from a bundle arrives only with a major version of the bundle.
  When the person accepts that version, update asks whether to remove each
  dropped pack; a no keeps it and moves it into `packs`, without `via`.
- `keelson update <bundle>`, and `keelson add <bundle>` on a subscribed bundle,
  update that bundle and the packs that came through it, as `keelson update`
  does for it. Declined packs stay declined ([CLI](cli.md#update)).
- `keelson remove <bundle>` ends the subscription and removes every pack that
  came through the bundle; packs added directly stay. It refuses as a whole when
  one of those packs is required by a pack that stays or has an edited file
  ([ADR 0047](../adr/0047-remove-a-bundle.md)).
- In a non-interactive run, a newly offered pack is reported, not installed.

## Conflicts

| Situation                                                                                    | What keelson does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Two packs use the same skill or rule name                                                    | Refuses and names both sides; nothing is replaced ([ADR 0040](../adr/0040-name-collisions.md)).                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A pack and project-owned content, a fork's included, use the same skill or rule name         | In a terminal, asks per name: keep yours, the default, and the pack is not installed; or replace yours, which deletes your content at those paths and installs the pack in the same plan. One keep leaves the whole pack out. A run without questions keeps yours ([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md)). `add` and `adopt` first ask one question for two or more names, and take `--collisions keep` or `--collisions replace` as the answer to every name ([ADR 0107](../adr/0107-one-question-for-every-shared-name.md)). |
| A pack-owned file was edited, and an update would change it                                  | Refuses that pack and names the file; the other packs are updated. The ways out are repair or fork. Local edits are never overwritten silently.                                                                                                                                                                                                                                                                                                                                                                                                              |
| A pack-owned file was edited, and remove would delete it                                     | Refuses and names the file. The ways out are restoring the file, or deleting the pack's files by hand and running remove again ([ADR 0043](../adr/0043-remove-refuses-edited-files.md)).                                                                                                                                                                                                                                                                                                                                                                     |
| A fork exists and the original pack is installed again                                       | Asks once for the whole fork, then replaces it: the fork's entry leaves `forks`, and its files the pack does not install again are deleted. Keep is the default. Git still has the fork's content ([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md)).                                                                                                                                                                                                                                                                                     |
| A pack is removed while another requires it                                                  | Refuses and names the dependant, a fork whose recorded `requires` names it included ([ADR 0022](../adr/0022-dependencies-by-name.md), [ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).                                                                                                                                                                                                                                                                                                                                                             |
| Two branches both changed the lockfile and git reports a merge conflict                      | Take either side and run `keelson sync`. keelson rebuilds the lockfile's adapter entries and `agentTable` from the keelson file and what is on disk. Rebuilding the pack entries needs the packs' sources, and how is [open](#open-questions). Nobody merges a lockfile by hand.                                                                                                                                                                                                                                                                             |
| A keelson-written entry in an agent's config was edited by hand                              | Verify fails with `mcp-entry-edited`, or `hook-entry-edited` for a hook entry. Sync, like every writing command, rewrites the entry and keeps the rest of the file ([Adapters](adapters.md#mcp-config), [Hook config](adapters.md#hook-config)).                                                                                                                                                                                                                                                                                                             |
| An agent's config holds a server keelson did not write, under the name of one keelson writes | Refuses and names the file and the entry; nothing is replaced. [`adopt`](cli.md#adopt) takes an entry that holds what keelson would write as its own, and asks keep or replace about a server that differs ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)).                                                                                                                                                                                                                                                                                  |
| The lockfile was written by a newer CLI than the one running                                 | The older CLI refuses to write and says to upgrade. Verify is not affected, because the runner in the repository matches the lockfile.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| The agent table changed between CLI versions                                                 | Sync regenerates the affected adapter files and says the change came from the agent table, not from a pack.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| An installed version disappeared from its source                                             | The installed files stay. Update and outdated report it, and it is not an error.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A tag points at a different commit than the lockfile recorded                                | Error. The command stops, exits 1, writes nothing and shows both commits ([Fetch mechanics](#fetch-mechanics)).                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## Forks

Forking makes a pack project-owned, in place
([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)).
`keelson fork <pack>` moves the pack from `packs` to `forks` in the lockfile and
does nothing to the files
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)). The fork is named by
the pack's name without its namespace, and the hash it records is the locked
pack's, so edits made before forking count as the fork's changes. From then on:

- Verify no longer checks the files against a hash, only that their adapter
  copies match. The fork's skills and rules are project-owned like any other.
- Its hooks, checks and MCP entries keep working from its lockfile entry. The
  runner runs its hooks and checks after the packs' and before the project's,
  named by the fork, such as `tdd/<id>`.
- It stands in for the pack it came from: it satisfies another pack's
  `requires`, and counts as installed for a bundle that lists the pack.
- Update leaves them alone and reports when the pack they came from has a newer
  version that is not a pre-release, of any major. `update`, `outdated` and
  `list` report a fork whose content still equals its recorded hash as
  unmodified. Neither report changes an exit code.
- `keelson fork upstream <name>` prints the upstream diff from the fork's base
  version to the newest one.
- `keelson fork diff <name>` prints the fork's own changes as a patch against
  its base, and flags lines that look project-specific
  ([ADR 0025](../adr/0025-sending-improvements-upstream.md)).
- A fork whose content still equals the recorded hash is reported as unmodified,
  with the suggestion to install the pack again.

Installing the original pack again asks once, then replaces the fork: its entry
leaves `forks`, and its files that the pack does not install again are deleted
([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md)). This is
the last step of sending an improvement back: fork, edit, `fork diff`, apply the
patch in the source, release, install again
([User journeys](../product/user-journeys.md)).

## Fetch mechanics

Fetching is how keelson reads a pack from a git source: its manifest, version,
commit and files. Install, the lockfile and verify work on the pack as read, so
they are the same for a pack read from a local folder, which keelson reads
without git ([ADR 0038](../adr/0038-resolve-apart-from-install.md),
[Sources and trust](sources-and-trust.md#local-folder-sources)).

To fetch one pack at one version
([ADR 0018](../adr/0018-per-pack-semver-and-tags.md)):

1. `git ls-remote --tags <url> "refs/tags/keelson/*"` lists the versions. A tag
   counts only in the exact shape `refs/tags/keelson/<name>/v<version>`, with a
   pack or bundle name and a full semantic version; any other tag is ignored. An
   annotated tag is peeled: the version's commit is the commit the tag points
   at. `keelson release` creates lightweight tags, which need no git identity in
   CI ([ADR 0048](../adr/0048-release-from-a-source-repository.md)).
2. In a temporary bare repository, `git fetch --depth 1 <url> <tag>` downloads
   that one commit. Where the host supports partial clone, a blob filter makes
   the download smaller. Otherwise the plain shallow fetch is used, which works
   on any git host.
3. The pack's files are read straight from git's object store (`git ls-tree`,
   `git cat-file`), never from a checked-out working tree, so no line-ending
   conversion touches the bytes.
4. The manifest's version must equal the tag's. When a locked version is fetched
   again, the commit must equal the one in the lockfile. A tag that moved is an
   error that shows both commits.
5. The temporary repository is deleted.

**Moved tags.** `add`, `update` and `outdated` list a source's tags, and each
time they do, they check every pack and bundle in the lockfile from that source
whose version tag the listing has: the tag must point at the commit the lockfile
records. A tag at another commit stops the command before anything is written;
it exits 1 and shows both commits. This covers every locked pack and bundle of
the source, not only those the command reads, so adding another pack from the
source stops too. A locked version that is fetched again is checked the same way
(step 4). A locked version whose tag is gone is not checked; `update` and
`outdated` report it ([Conflicts](#conflicts)).

**Authentication** is whatever the user's own git already has: SSH keys or a
credential helper. keelson holds no tokens.

**git version.** These commands are old and widely supported. keelson assumes
nothing newer than git 2.25 (January 2020). The real minimum on Windows, macOS
and Linux is to be fixed by test ([Roadmap](../roadmap.md)).

## Who needs what

| Person or machine                           | Needs                                                                                                                                                                                  |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A teammate who only works in the repository | git. Node, to run hooks and checks locally; without it, or with a Node older than the runner's floor, those are skipped with a warning.                                                |
| CI                                          | Node 22 or later, for verify and checks. On an older Node, both fail ([ADR 0044](../adr/0044-verify-below-the-node-floor.md), [ADR 0061](../adr/0061-checks-below-the-node-floor.md)). |
| Whoever adds, updates or forks packs        | Node and npm to run keelson, git, and access to the sources.                                                                                                                           |

## Open questions

- **A pack with some of its names overridden by the project.** Keeping the
  project's skill or rule for one name leaves the whole pack out. A hierarchy in
  which the pack is installed and the project's content stands in for only that
  name, as a project MCP entry stands in for a pack's
  ([ADR 0106](../adr/0106-a-project-mcp-entry-stands-in-for-a-packs.md)), is not
  designed: the lockfile would have to record which of a pack's files are not
  installed, and verify, update, remove and repair would have to follow it
  ([ADR 0107](../adr/0107-one-question-for-every-shared-name.md)).
- **Rebuilding pack entries after a merge conflict.** After a conflict in the
  lockfile, `keelson sync` rebuilds the adapter entries, but the pack entries of
  the side not taken are lost. Rebuilding them needs the packs' sources, and
  which version to use, how bundle members are found and how the files on disk
  are matched are not settled ([ADR 0072](../adr/0072-repair.md)).
- **Removing a fork.** No command removes a fork. When its files are deleted by
  hand, its lockfile entry still lists its hooks, which then allow with a
  warning each. Installing the pack again, which replaces the fork, covers the
  main journey ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).

- **Project-owned skill files whose paths are not plain.** A copied file needs
  an exact `.gitattributes` line, and a path with a space or a non-ASCII letter
  would need quoting that not every git version reads. A pack's paths are always
  plain ([ADR 0042](../adr/0042-installed-path-names.md)); a project's own
  skills may not be. What keelson does with such a file is not settled. Until it
  is, a command that would copy one refuses, names the file, and writes nothing.
- **Edits of generated files and `read-only-guard`.** The edit hook names only
  pack-owned files. An edited generated file, such as a skill copy in
  `.claude/skills/`, also fails verify, and some agents read skills from there.
  Whether the hook names those too, and what it then says to do (for a copy of a
  pack's skill, fork the pack; for a copy of a project-owned skill, edit the
  original and run `keelson sync`), is not settled.
- **Bytes in `.gitattributes` that are not UTF-8.** keelson reads and rewrites
  `.gitattributes` as UTF-8 to replace its block. Bytes outside the block that
  are not valid UTF-8 would not survive the rewrite. What keelson does with such
  a file is not settled.
