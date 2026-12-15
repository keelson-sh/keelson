# Adapters

Agents read the canonical folder `.agents/` directly where they can. keelson
writes an adapter file only where an agent cannot
([ADR 0007](../adr/0007-flat-native-layout.md),
[ADR 0008](../adr/0008-own-adapter-layer.md)). This page is the reference for
which agents read what, the agent table, and every kind of adapter file. Terms
are defined in [Concepts](concepts.md).

Facts about agents on this page come from each agent's own documentation as of
2026-12-15, unless marked otherwise. Items that documentation does not settle
are listed in [To be verified](#to-be-verified).

## Kinds of adapter file

| Kind             | Purpose                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------- |
| Skills copy      | A copy of the skills at a second path, for an agent that does not read `.agents/skills/`. |
| Entry pointer    | A pointer from an agent's own entry file to `AGENTS.md`.                                  |
| Native rule copy | A copy of a scoped rule in an agent's native rule format.                                 |
| MCP config       | MCP entries in the agent's file and format.                                               |
| Hook config      | Hook entries that call the runner.                                                        |

Every adapter file is generated, committed and hash-checked
([ADR 0011](../adr/0011-generated-copies-not-symlinks.md)). `keelson sync`
regenerates them. A marked block in `.gitattributes` marks them as generated,
so GitHub and GitLab collapse them in review.

## Support matrix

| Agent                 | Tier              | Entry file                                                          | Project skill folders                                     | `manual` marker                                                                          | MCP config                        | Hooks                                       |
| --------------------- | ----------------- | ------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------- |
| Claude Code           | verified          | `CLAUDE.md`; can also read `AGENTS.md`                              | `.claude/skills/`                                         | `disable-model-invocation` in frontmatter                                                | `.mcp.json` ᵐ                     | `.claude/settings.json`                     |
| Codex CLI             | verified          | `AGENTS.md` ᵐ                                                       | `.agents/skills/`                                         | `agents/openai.yaml` in the skill folder, `policy: { allow_implicit_invocation: false }` | `.codex/config.toml` ᵐ            | `hooks.json`, or `[hooks]` in `config.toml` |
| Cursor, Agents window | verified          | `AGENTS.md` ᵐ                                                       | `.agents/skills/`, `.cursor/skills/` ᶜ                    | `disable-model-invocation` in frontmatter                                                | `.cursor/mcp.json` ᵐ              | `.cursor/hooks.json`                        |
| Cursor, terminal UI   | verified (Cursor) | to be verified                                                      | `.grok/skills/` ᶜ                                         | to be verified                                                                           | to be verified                    | `.grok/hooks/*.json`                        |
| GitHub Copilot        | verified          | `AGENTS.md`, also `CLAUDE.md` and `.github/copilot-instructions.md` | `.github/skills/`, `.claude/skills/`, `.agents/skills/`   | not found                                                                                | `.mcp.json` or `.github/mcp.json` | `.github/hooks/*.json`                      |
| OpenCode              | verified          | `AGENTS.md` ᵐ                                                       | `.opencode/skills/`, `.claude/skills/`, `.agents/skills/` | `opencode/autoinvoke: false` under `metadata` in frontmatter                             | `opencode.json`, key `mcp` ᵐ      | plugin modules in `.opencode/plugins/`      |
| Gemini CLI            | written from docs | `GEMINI.md` ᵐ                                                       | `.gemini/skills/`, `.agents/skills/`                      | to be verified                                                                           | `.gemini/settings.json` ᵐ         | `.gemini/settings.json`                     |
| Aider                 | written from docs | named in `.aider.conf.yml` ᵐ                                        | none                                                      | none                                                                                     | none                              | none                                        |

"To be verified" means the relevant documentation has not been read yet.
"None" means the agent has no such feature. "Not found" means the
documentation read does not describe one.

ᵐ Taken from an earlier review of agent documentation (October 2026). To be
re-read before the row is relied on.

ᶜ Cursor's documentation adds that it also loads `.claude/skills/` and
`.codex/skills/` for compatibility, without saying for which of its two
surfaces.

The Codex and OpenCode `manual` markers were checked against each agent's
skills documentation on 2026-12-15: Codex nests the key under `policy`, and
OpenCode reads it from the frontmatter's `metadata`; OpenCode's own
documentation says version 1 ignores it
([ADR 0034](../adr/0034-validator-rules.md)).

**Scoped rules.** Three agents have native scoped rules, which keelson fills
from a rule's `applies-to`:

| Agent          | Path                                     | Scope key |
| -------------- | ---------------------------------------- | --------- |
| Claude Code    | `.claude/rules/*.md`                     | `paths`   |
| Cursor         | `.cursor/rules/*.mdc`                    | `globs` ᵐ |
| GitHub Copilot | `.github/instructions/*.instructions.md` | `applyTo` |

Every other agent gets rules through the entry file's rule index.

## The agent table

What keelson knows about each agent is data, not code
([ADR 0013](../adr/0013-all-agents-in-two-tiers.md)). The table lives in the
CLI repository in v1 ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)).

### Row format

```json
{
  "id": "claude-code",
  "state": "verified",
  "checked": {
    "date": "2026-12-15",
    "source": "https://code.claude.com/docs/en/skills"
  },
  "entry": { "reads": ["CLAUDE.md"], "pointer": "import" },
  "skills": {
    "reads": [".claude/skills"],
    "manualMarker": "frontmatter:disable-model-invocation"
  },
  "rules": { "path": ".claude/rules", "scopeKey": "paths" },
  "mcp": { "path": ".mcp.json", "format": "json", "key": "mcpServers" },
  "hooks": {
    "path": ".claude/settings.json",
    "format": "json",
    "events": {
      "before-shell-command": {
        "name": "PreToolUse",
        "matcher": "Bash",
        "command": "tool_input.command"
      },
      "after-file-edit": {
        "name": "PostToolUse",
        "matcher": "Edit|Write",
        "files": "tool_input.file_path"
      }
    },
    "reply": "permission-decision"
  }
}
```

| Field                 | Meaning                                                                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | The agent's id, as used in the keelson file and in commands.                                                                                                |
| `state`               | `verified`, `checked` or `seeded`. See [Row states](#row-states).                                                                                           |
| `checked`             | Date and URL of the documentation the row was read from.                                                                                                    |
| `entry`               | The entry files the agent reads, and how to point it at `AGENTS.md` (`import` or a sentence).                                                               |
| `skills.reads`        | Every project folder the agent reads skills from, not only the one other tools write to. The no-skill-loaded-twice rule needs the full list.                |
| `skills.manualMarker` | How the agent expresses a `manual` skill.                                                                                                                   |
| `rules`               | Native scoped-rule path and scope key, if the agent has them.                                                                                               |
| `mcp`                 | The MCP config file, its format, the key servers sit under, and the shape of one entry.                                                                     |
| `hooks`               | The hook config file and format, the agent's name and matcher for each canonical event, where the command or files sit in the payload, and the reply shape. |

### The generic writer

One generic writer turns a row into adapter files. Adding an agent is a new
row plus fixture tests.

A row can name a small piece of code where data is not enough. Two cases are
known:

- OpenCode's hooks are plugin modules.
- Codex reports a file edit as patch text, from which the paths are parsed.

### Row states

The two tiers ([ADR 0013](../adr/0013-all-agents-in-two-tiers.md)) are refined
into three states per row ([ADR 0008](../adr/0008-own-adapter-layer.md)):

| State      | Meaning                                                                    | What keelson writes for it              |
| ---------- | -------------------------------------------------------------------------- | --------------------------------------- |
| `verified` | Run in a real session by a maintainer.                                     | Everything the row maps.                |
| `checked`  | Read from the agent's own documentation, with the date and URL in the row. | Everything the row maps.                |
| `seeded`   | Copied from another tool's table and not yet checked.                      | Skills and the entry-file pointer only. |

MCP config, hook config and native rule copies touch an agent's own settings,
so they are written only from a `verified` or `checked` row. The
no-skill-loaded-twice guarantee is likewise claimed only for rows whose full
list of skill folders is known.

### Which agents are listed

"All known agents" means, on a stated date, every agent listed by the skills
CLI's supported-agents page, rulesync's supported-tools reference or Ruler's
README, less the ones those projects record as ended. On 2026-12-15 those
lists held 72, 84 and 32 entries. Each seeded row records which list it came
from and when. The three projects are MIT-licensed, and the CLI repository
carries a notice crediting them for the seed data.

## Skills folders

The keelson file lists the agents the project uses. From their rows keelson
computes the smallest set of skill folders such that every agent reads at
least one:

- `.agents/skills/` is always written. It is the canonical folder.
- `.claude/skills/` is written only when the project uses an agent that reads
  nothing else. Today that means Claude Code or Cursor's terminal UI.

The `.claude/skills/` copy is a generated copy, not a symlink
([ADR 0011](../adr/0011-generated-copies-not-symlinks.md)). Project-owned
skills are copied the same way as pack-owned ones.

### No skill loaded twice

No agent may load the same skill twice
([ADR 0012](../adr/0012-no-skill-loaded-twice.md)). Layout meets this for most
combinations, but not all. A project that uses both Claude Code and Codex needs
both folders, because each of those two agents reads exactly one folder. Three
agents then read both:

| Agent          | Documented behavior for two skills with the same name                                               |
| -------------- | --------------------------------------------------------------------------------------------------- |
| OpenCode       | The later source wins, and `.agents/skills/` is registered after `.claude/skills/`. One copy loads. |
| GitHub Copilot | Not documented on the pages read.                                                                   |
| Cursor         | Not documented on the page read.                                                                    |

Until Copilot and Cursor are tested:

- keelson writes both folders and says, at sync and in the agent report, that
  duplicate handling for those agents is unknown.
- The two copies are byte-identical, so a double load costs context but cannot
  give an agent two different sets of instructions.
- If either agent loads a skill twice, a fix is chosen before v1 is done.
  Layout cannot provide one, so it is a setting in that agent or a request to
  its makers.

A repository whose `.claude/skills` is a symlink to `.agents/skills` has the
same exposure, because every skill shows at both paths.

## Entry files and rules

The project's entry file is `AGENTS.md` at the repository root. It is
project-owned ([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)).
keelson writes one block inside it, between two markers, and nothing outside:

```
<!-- keelson:begin — generated, edit outside this block -->
## Project facts
(the fixed text from the project layer reference)

## Rules
Read before any change:
- .agents/rules/core.md — Engineering principles for this repo.

Read when you work on matching files, unless your agent already loaded it:
- .agents/rules/testing.md — `**/*.test.*` — Testing rules.
<!-- keelson:end -->
```

The "Project facts" text is given in
[Project layer](project-layer.md#how-a-skill-uses-a-fact). The block also
states that files listed in the lockfile are read-only and that changing one
means forking its pack, and names any unverified packs whose scripts need the
user's consent before they run
([Sources and trust](sources-and-trust.md#script-consent)).

- **Rule index.** Built from the frontmatter of every rule in
  `.agents/rules/`, pack-owned and project-owned alike. It is how an agent with
  no native rule support finds the rules.
- **Missing file.** If `AGENTS.md` does not exist, keelson creates it with only
  the block.
- **Missing markers.** If someone removed the markers, sync adds the block at
  the end and says so.
- **Hash.** The block's hash is in the lockfile, so verify notices a hand edit.

**Pointers.** For an agent whose entry file is not `AGENTS.md`, keelson writes
a pointer: an import line where the agent supports imports, as Claude Code
does, and one sentence otherwise. When that file already exists with the
project's own content, as an existing `CLAUDE.md` often does, the pointer goes
in a marked block of its own and the rest is left alone.

**Native rule copies.** For the three agents with native scoped rules, keelson
also writes a copy of each scoped rule in that agent's format, so the agent
attaches it by itself. The index line's "unless your agent already loaded it"
keeps such an agent from reading the rule a second time.

## MCP config

keelson composes the pack-owned MCP entries (official packs only,
[ADR 0017](../adr/0017-executable-content-official-only.md)) with the
project-owned ones in `.agents/project/mcp.json`, and writes the result in each
agent's file and format.

- These files usually hold other settings too. keelson changes only the
  entries it wrote and keeps everything else. The lockfile records which
  entries are keelson's, so no marker is needed inside a JSON or TOML file. An
  entry that is no longer installed is removed.
- Verify hashes keelson's entries, not the whole file.
- The row gives the file, its format, the key the servers sit under, and how
  one entry is shaped. For example, OpenCode wants the command as a list and
  calls the environment `environment` ᵐ, and Copilot wants
  `"type": "local"`.
- One file can serve two agents. `.mcp.json` is read by both Claude Code and
  Copilot, and keelson writes it once.

## Hook translation

Packs declare hooks against two canonical events
([ADR 0024](../adr/0024-canonical-hook-events.md);
[Pack format](pack-format.md#hooks)). For every agent whose row has a hook
mapping, keelson writes that agent's hook config so that each event calls the
runner:

```
node .agents/keelson/runner.mjs hook <agent> <event>
```

The runner reads the agent's payload, extracts the command or the files using
the row, runs the matching hook modules from packs and from the project, and
answers in the shape that agent expects.

| Agent                 | `before-shell-command`                             | `after-file-edit`                                                        | How a hook blocks                                              |
| --------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Claude Code           | `PreToolUse`, matcher `Bash`, `tool_input.command` | `PostToolUse`, matcher `Edit\|Write`, `tool_input.file_path`             | JSON with `permissionDecision: "deny"` and a reason            |
| Codex CLI             | `PreToolUse`, matches as `Bash`                    | `PostToolUse`, matches as `apply_patch`; paths are inside the patch text | Same JSON shape as Claude Code                                 |
| Cursor, Agents window | `beforeShellExecution`, `command`                  | `afterFileEdit`, `file_path`                                             | JSON with `permission: "deny"` and messages for user and agent |
| Cursor, terminal UI   | `PreToolUse`-style names in `.grok/hooks/`         | to be verified                                                           | to be verified                                                 |
| GitHub Copilot        | `preToolUse`, `toolName` and `toolArgs.command`    | `postToolUse`                                                            | to be verified (in Copilot's hooks reference)                  |
| OpenCode              | a plugin module; event names to be verified        | the same                                                                 | to be verified                                                 |
| Gemini CLI            | `BeforeTool`, matcher on the shell tool            | `AfterTool`, matcher `write_file\|replace`                               | to be verified                                                 |

Notes:

- **Cursor is two rows.** Its documentation says a hook written for one of its
  surfaces does not run on the other as it is.
- **Copilot takes a command per shell,** under `bash` and `powershell` keys.
  The same `node` line goes in both, which makes hooks work on Windows.
- **Codex asks each user to review and trust a hook** before it runs.
  Teammates see this as a first-run prompt. It gives per-person consent on
  that agent.
- **Fail open.** Without Node, with a Node older than the runner's floor, on
  an unknown payload shape, on a timeout or on an error, the hook allows and
  prints one warning ([ADR 0023](../adr/0023-checks-are-node-scripts.md),
  [ADR 0024](../adr/0024-canonical-hook-events.md),
  [ADR 0031](../adr/0031-node-version-policy.md)).

## Reporting what an agent cannot use

A pack is written once, and not every agent can use every part of it. keelson
never skips a part silently. After `add`, `update` and `sync` it prints one
table for the project's agents:

```
                 skills   rules    MCP      hooks
claude-code      ok       ok       ok       ok
codex            ok       index    ok       ok
aider            none     index    none     none      ← no skills, MCP or hooks
windsurf         ok       index    —        —         ← seeded row: not installed
```

| Value   | Meaning                                                        |
| ------- | -------------------------------------------------------------- |
| `ok`    | Installed for this agent.                                      |
| `index` | The agent gets rules through the entry file's rule index only. |
| `none`  | The agent has no such feature.                                 |
| `—`     | keelson has no confirmed mapping for it yet (seeded row).      |

- When a pack exists mainly for a part an agent cannot use, such as a hook
  that guards against destructive git commands, keelson says in words that
  users of that agent are not protected.
- The same information is stored in the lockfile under `notInstalled`
  ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)), and
  `keelson agents` lists it at any time ([CLI](cli.md#agents)).

## Keeping adapters current

Keeping the table current is a routine, not a tool
([ADR 0008](../adr/0008-own-adapter-layer.md)):

- With each CLI minor release, the three seed lists are compared against the
  table by hand. A new agent gets a seeded row. An agent that has ended is
  marked as such and removed at the next major release.
- For verified agents, the documentation pages named in their rows are read
  again, and the fixtures are refreshed from them.
- The table states the date of the last comparison.
- When the agent table changes between CLI versions, sync regenerates the
  affected adapter files and says the change came from the agent table, not
  from a pack.

**Fixture tests.** Each row has fixtures: for a small sample pack, the exact
files the writer should produce, and for hooks, one recorded payload per agent
per event taken from that agent's documentation. An agent that changes a
format shows up as a failing fixture at the next refresh.

**Real-session checklist.** Run for each verified agent before v1 is done:

1. Each skill is listed once.
2. A `manual` skill is not loaded unprompted.
3. The agent follows the rule index.
4. An MCP server from a pack starts.
5. The git guard hook blocks a destructive command.
6. Feedback from an edit hook reaches the agent.

## To be verified

These items are not settled by documentation and need an experiment or a
further read. None has been run yet.

| Item                                         | What to do                                                                                                                      | Affects                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Duplicate skills in Copilot and Cursor       | Put the same skill in both folders and see what each agent lists and loads. An existing repository with both folders is enough. | [No skill loaded twice](#no-skill-loaded-twice); v1 done criteria |
| OpenCode's plugin events                     | Confirm the event names for "before a command" and "after an edit". Plugin modules under `.opencode/plugins/` are confirmed.    | OpenCode hook row                                                 |
| Hook reply shapes for Copilot and Gemini CLI | Read each agent's hooks reference.                                                                                              | Hook translation                                                  |
| Cursor's terminal UI                         | Everything beyond its folders.                                                                                                  | Cursor terminal UI row                                            |
| Unknown frontmatter keys                     | A `SKILL.md` carries every agent's `manual` marker. Test, per verified agent, whether any agent rejects a key it does not know. | Skills format                                                     |
| Claude Code and `AGENTS.md`                  | Its documentation says it can read `AGENTS.md` as project instructions. Check whether the `CLAUDE.md` pointer is still needed.  | Entry pointer for Claude Code                                     |
| Entries marked ᵐ                             | Re-read when their rows are written.                                                                                            | Several rows                                                      |
