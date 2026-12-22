# Adapters

Agents read the canonical folder `.agents/` directly where they can. keelson
writes an adapter file only where an agent cannot
([ADR 0007](../adr/0007-flat-native-layout.md),
[ADR 0008](../adr/0008-own-adapter-layer.md)). This page is the reference for
which agents read what, the agent table, and every kind of adapter file. Terms
are defined in [Concepts](concepts.md).

Facts about agents on this page come from each agent's own documentation as of
2026-12-15, unless marked otherwise. The hook mappings were read again on
2026-12-16. The [agent table](#the-agent-table) records the URL of every page
read for each row. The seeded rows come from three agent lists read on
2026-12-19 ([Which agents are listed](#which-agents-are-listed)). Items that
documentation does not settle are listed in [To be verified](#to-be-verified).

Two vendors moved their documentation. `cursor.com/docs` redirects to
`docs.grok.com`, where the product is called Grok Build and its two surfaces the
Agents Window and the Terminal UI. Codex's pages under
`developers.openai.com/codex` redirect to `learn.chatgpt.com`. This page keeps
the names Cursor and Codex CLI, and the agent table keeps the ids `cursor` and
`cursor-terminal-ui`; the ids were not renamed before the first publish
([ADR 0053](../adr/0053-cursor-name-and-agent-table-rows.md)).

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
regenerates them, and so do `add`, `update` and `remove` in the same plan as
their other changes, so every writing command leaves the same adapter files. A
marked block in `.gitattributes` marks them as generated, with
`linguist-generated=true gitlab-generated=true` on each adapter copy's line, so
GitHub and GitLab collapse them in review
([Lockfile and updates](lockfile-and-updates.md#content-hash)).

## Support matrix

| Agent                 | Row state  | Entry file                                                                       | Project skill folders                                     | `manual` marker                                                                          | MCP config                                             | Hooks                                                     |
| --------------------- | ---------- | -------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| Claude Code           | `verified` | `CLAUDE.md`; `AGENTS.md` only when there is no `CLAUDE.md`                       | `.claude/skills/`                                         | `disable-model-invocation: true` in frontmatter                                          | `.mcp.json`, key `mcpServers`                          | `.claude/settings.json`                                   |
| Codex CLI             | `verified` | `AGENTS.md`, or `AGENTS.override.md` in its place                                | `.agents/skills/`                                         | `agents/openai.yaml` in the skill folder, `policy: { allow_implicit_invocation: false }` | `.codex/config.toml`, table `mcp_servers`              | `.codex/hooks.json`, or `[hooks]` in `.codex/config.toml` |
| Cursor, Agents window | `checked`  | `AGENTS.md`                                                                      | `.agents/skills/`, `.cursor/skills/` ᶜ                    | `disable-model-invocation: true` in frontmatter                                          | `.cursor/mcp.json`, key `mcpServers`                   | `.cursor/hooks.json`                                      |
| Cursor, terminal UI   | `checked`  | `AGENTS.md`, also `CLAUDE.md`                                                    | `.grok/skills/`, `.claude/skills/` ᶜ                      | `disable-model-invocation: true` in frontmatter                                          | `.grok/config.toml`, table `mcp_servers`               | `.grok/hooks/*.json`                                      |
| GitHub Copilot        | `checked`  | `AGENTS.md`, also `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` | `.github/skills/`, `.claude/skills/`, `.agents/skills/`   | `disable-model-invocation: true` in frontmatter ᵛ                                        | `.mcp.json` or `.github/mcp.json`, key `mcpServers`    | `.github/hooks/*.json`                                    |
| OpenCode              | `checked`  | `AGENTS.md`; `CLAUDE.md` in a folder without one                                 | `.opencode/skills/`, `.claude/skills/`, `.agents/skills/` | `opencode/autoinvoke: false` under `metadata` in frontmatter                             | `opencode.json` or `opencode.jsonc`, key `mcp.servers` | plugin modules in `.opencode/plugins/`                    |
| Kimi Code             | `verified` | `AGENTS.md`                                                                      | `.kimi-code/skills/`, `.agents/skills/`                   | `disable-model-invocation: true` in frontmatter                                          | `.kimi-code/mcp.json`, key `mcpServers`                | none in the project                                       |
| Gemini CLI            | `seeded`   | `GEMINI.md` ᵐ                                                                    | `.gemini/skills/`, `.agents/skills/`                      | to be verified                                                                           | `.gemini/settings.json` ᵐ                              | `.gemini/settings.json`                                   |
| Aider                 | no row     | named in `.aider.conf.yml` ᵐ                                                     | none                                                      | none                                                                                     | none                                                   | none                                                      |

The matrix shows what each agent reads, from its documentation. What keelson
writes for an agent depends on the state of its row in the agent table
([Row states](#row-states)). The verified tier is Claude Code, Codex CLI and
Kimi Code, the agents keelson is tested on in real sessions. Cursor, GitHub
Copilot and OpenCode have `checked` rows: keelson writes everything their rows
map, but they are not tested in real sessions
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)). Gemini CLI's
row is `seeded` from the agent lists, not from the cells above, so it gets
skills and the entry-file pointer only. Aider has no project skills folder, so
it has no row and keelson writes nothing for it
([Which agents are listed](#which-agents-are-listed)).

"To be verified" means the relevant documentation has not been read yet. "None"
means the agent has no such feature. "Not found" means the documentation read
does not describe one.

ᵐ Taken from an earlier review of agent documentation (October 2026), and not
re-read yet. To be re-read before the row is relied on. The rows of Claude Code,
Codex CLI, Cursor, GitHub Copilot and OpenCode were re-read on 2026-12-15 and
carry no such mark.

ᶜ Cursor's skills page says the product also loads `.claude/skills/` and
`.codex/skills/` for compatibility, without saying for which of its two
surfaces. The terminal UI's own page says it reads Claude Code's skills
alongside `.grok/`, so `.claude/skills/` is listed for it. Whether either
surface reads `.codex/skills/`, and whether the Agents window reads
`.claude/skills/`, is to be verified.

ᵛ VS Code's skills reference documents `disable-model-invocation`. The Copilot
CLI and cloud agent skill pages do not mention any marker.

More on the cells above, from the same documentation:

- **Claude Code and `AGENTS.md`.** Claude Code reads `AGENTS.md` only when no
  `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` exists in the working
  folder or above it, from version 2.1.277, and not in every session. Its
  documentation recommends an `@AGENTS.md` import in `CLAUDE.md` in those cases,
  which is the pointer keelson writes
  ([Entry files and rules](#entry-files-and-rules)).
- **Codex.** Codex takes at most one file per folder: `AGENTS.override.md` when
  it exists, else `AGENTS.md`. It reads the project's `.codex/` config, MCP
  servers and hooks only in a project the user trusts.
- **Copilot's surfaces.** VS Code's chat reads `AGENTS.md` and
  `.github/copilot-instructions.md`; the CLI and the cloud agent also read
  `CLAUDE.md` and `GEMINI.md` at the root. The CLI reads `.mcp.json` and
  `.github/mcp.json`, and VS Code reads `.mcp.json`. The cloud agent takes MCP
  config from the repository's settings on GitHub, not from a file in the
  repository.
- **Cursor's terminal UI** also reads `.cursor/mcp.json` and the project's
  `.mcp.json`, below its own `.grok/config.toml` in priority.
- **Kimi Code** enables a project's MCP servers only in a trusted workspace, and
  a session started before the trust has none. It gives a server its own
  environment and passes `env` values as written, with no reference form. It
  also reads the project-root `.mcp.json`, which its documentation does not
  name; for a server name in both, `.kimi-code/mcp.json` wins
  ([ADR 0055](../adr/0055-kimi-code-row-and-inherited-environment.md)). It has
  no project hooks. Its hooks page, read on 2026-12-16, says: "Hook rules live
  only in your user-level `config.toml` and in local plugins — there is no
  project-level hook file." keelson writes no hooks for it, and its row says so
  with `userHooks`
  ([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).

The Codex and OpenCode `manual` markers were checked against each agent's skills
documentation on 2026-12-15: Codex nests the key under `policy`, and OpenCode
reads it from the frontmatter's `metadata`
([ADR 0034](../adr/0034-validator-rules.md)). OpenCode's skills page also takes
`disable-model-invocation: true` with the same effect, and `opencode/autoinvoke`
wins when both are set.

**Scoped rules.** Three agents have native scoped rules, which keelson fills
from a rule's `applies-to`:

| Agent                 | Path                                     | Scope key | Scope value                                                     |
| --------------------- | ---------------------------------------- | --------- | --------------------------------------------------------------- |
| Claude Code           | `.claude/rules/*.md`                     | `paths`   | A YAML list of globs.                                           |
| Cursor, Agents window | `.cursor/rules/*.mdc`                    | `globs`   | One string of comma-separated globs, with `alwaysApply: false`. |
| GitHub Copilot        | `.github/instructions/*.instructions.md` | `applyTo` | One string of comma-separated globs.                            |

- The Agents window ignores `.md` files in `.cursor/rules/`.
- Cursor's terminal UI has no scoped rules. It loads the `.md` files directly in
  `.grok/rules/`, `.cursor/rules/` and `.claude/rules/` in every session, with
  their frontmatter stripped, and ignores `.mdc` files.
- GitHub's page on path-specific instructions says the cloud agent and code
  review support them. Its support reference also lists the CLI, and VS Code's
  chat reads them.

Every other agent gets rules through the entry file's rule index.

## The agent table

What keelson knows about each agent is data, not code
([ADR 0013](../adr/0013-all-agents-in-two-tiers.md)). The table lives in the CLI
repository in v1 ([ADR 0015](../adr/0015-separate-cli-and-catalog-repos.md)), in
[`src/formats/agent-table.json`](../../src/formats/agent-table.json), which
ships in the CLI's build. keelson validates it when it loads it
(`src/formats/agent-table.ts`): an unknown field, an id outside the naming rule,
a state other than the three in [Row states](#row-states), a `verified` or
`checked` row without `checked` or `entry`, or a `seeded` row without `seeded`
is an error.

The table holds its own `date`, the date it was last compared with the agents'
documentation, and one row per agent. The lockfile records the date as
`agentTable` ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)).

The stage 4 rows are `claude-code`, `codex`, `cursor` (Cursor's Agents window),
`cursor-terminal-ui`, `copilot` and `opencode`. `claude-code` and `codex` are
`verified`: their real sessions passed
([Real-session results](#real-session-results),
[ADR 0054](../adr/0054-stage-4-closes-on-two-verified-agents.md)). The others
are `checked`: written from their documentation and not tested in real sessions
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)). Cursor's
terminal UI takes the `cursor` id followed by its documentation's own name for
that surface, Terminal UI. A seventh row, `kimi-code`, is `verified`
([ADR 0055](../adr/0055-kimi-code-row-and-inherited-environment.md)), and with
Claude Code and Codex CLI makes up the verified tier
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).

Every other known agent has a `seeded` row
([Which agents are listed](#which-agents-are-listed),
[ADR 0080](../adr/0080-seeded-rows-where-their-data-comes-from.md)): `adal`,
`aider-desk`, `amp`, `antigravity-cli`, `antigravity-ide`, `augment-code`,
`autohand-code`, `bb`, `bob`, `cline`, `code-studio`, `codearts-agent`,
`codebuddy`, `codemaker`, `codewhale`, `command-code`, `cortex-code`, `crush`,
`deep-agents`, `deepcode`, `deepseek-harness`, `devin`, `dexto`,
`factory-droid`, `forgecode`, `fx`, `gajae-code`, `gemini-android-studio`,
`gemini-cli`, `gitlab-duo`, `goose`, `hermes-agent`, `inference-sh`, `jazz`,
`jcode`, `jetbrains-ai-assistant`, `junie`, `kilo-code`, `kimchi`, `kiro-cli`,
`kiro-ide`, `kode`, `letta-code`, `lingma`, `loaf`, `maki`, `mcpjam`,
`mimo-code`, `minimax-code`, `mistral-vibe`, `moxby`, `muse-code`, `mux`,
`neovate`, `oh-my-pi`, `ona`, `openbitfun`, `openclaw`, `openhands`, `pi`,
`pochi`, `poolside`, `posit-assistant`, `qoder`, `qwen-code`, `reasonix`,
`replit`, `rovo-dev`, `sarvam-code`, `tabnine-cli`, `terramind`, `theia-ai`,
`tinycloud`, `trae`, `warp`, `windsurf`, `xum`, `zcode`, `zed`, `zencoder`,
`zenflow` and `zoo-code`.

### Row format

The format holds what the agents' documentation says without code for any one
agent ([ADR 0053](../adr/0053-cursor-name-and-agent-table-rows.md)):

```json
{
  "id": "claude-code",
  "name": "Claude Code",
  "state": "checked",
  "checked": {
    "date": "2026-12-15",
    "sources": [
      "https://code.claude.com/docs/en/memory",
      "https://code.claude.com/docs/en/skills",
      "https://code.claude.com/docs/en/mcp",
      "https://code.claude.com/docs/en/hooks"
    ]
  },
  "entry": {
    "reads": ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md"],
    "pointer": "import"
  },
  "skills": {
    "reads": [".claude/skills"],
    "manualMarker": {
      "file": "SKILL.md",
      "key": ["disable-model-invocation"],
      "value": true
    }
  },
  "rules": {
    "path": ".claude/rules",
    "extension": ".md",
    "scopeKey": "paths",
    "scopeValue": "list"
  },
  "mcp": {
    "path": ".mcp.json",
    "format": "json",
    "key": ["mcpServers"],
    "entry": {
      "command": "separate",
      "env": { "key": "env", "form": "map", "reference": "${NAME}" }
    }
  },
  "hooks": {
    "path": ".claude/settings.json",
    "format": "json",
    "config": "matcher-groups",
    "timeoutKey": "timeout",
    "events": {
      "before-shell-command": {
        "name": "PreToolUse",
        "matcher": "Bash|PowerShell",
        "command": "tool_input.command",
        "reply": "hook-specific-permission-decision",
        "failure": "blocks",
        "failOpen": { "onFailure": "continue" },
        "defaultTimeout": 600
      },
      "after-file-edit": {
        "name": "PostToolUse",
        "matcher": "Edit|Write",
        "files": "tool_input.file_path",
        "reply": "hook-specific-additional-context",
        "failure": "allows",
        "defaultTimeout": 600
      }
    }
  }
}
```

| Field                           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                            | The agent's id, as used in the keelson file and in commands. It follows the naming rule.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `name`                          | The agent's display name, one line, such as `Claude Code` or `Cursor (Terminal UI)`. Optional; every shipped row has one. A `checked` or `verified` row takes the name its documentation uses; a `seeded` row takes the name of the first list in its `seeded.lists` that names it, in the order skills CLI, rulesync, Ruler ([ADR 0084](../adr/0084-agent-row-names.md)). `keelson agents known` prints it.                                                                                               |
| `state`                         | `verified`, `checked` or `seeded`. See [Row states](#row-states).                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `checked`                       | The date the row was read and the URL of each page read (`sources`). Required unless the row is `seeded`.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `seeded`                        | On a `seeded` row, where it was copied from: the `date` the lists were read and the `lists`, from `skills-cli`, `rulesync`, `ruler`, and `rulesync-source` when a path came from rulesync's own source ([ADR 0080](../adr/0080-seeded-rows-where-their-data-comes-from.md)). Required on a `seeded` row.                                                                                                                                                                                                   |
| `entry`                         | The entry files and pointer. Required unless the row is `seeded`; a seeded row for which no source gives a root entry file has none, and gets no pointer.                                                                                                                                                                                                                                                                                                                                                  |
| `entry.reads`                   | The root entry files the agent reads, as its documentation lists them.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `entry.pointer`                 | How keelson points the agent at `AGENTS.md`, in the first file of `entry.reads`: `import` or `sentence`. Absent when the agent reads `AGENTS.md` whatever else exists.                                                                                                                                                                                                                                                                                                                                     |
| `skills.reads`                  | Every project folder the agent reads skills from, not only the one other tools write to. The no-skill-loaded-twice rule needs the full list. Where precedence matters, the folders are in the order the agent registers them.                                                                                                                                                                                                                                                                              |
| `skills.duplicates`             | Which copy loads when two folders in `skills.reads` hold a skill of the same name: `later-wins` (the later folder) or `all-listed`. Absent when the documentation does not say.                                                                                                                                                                                                                                                                                                                            |
| `skills.manualMarker`           | How the agent expresses a `manual` skill: the file in the skill folder, the path of keys in it, and the value.                                                                                                                                                                                                                                                                                                                                                                                             |
| `rules`                         | Native scoped rules, if the agent has them: the folder, the file extension, the scope key, whether its value is a YAML `list` or one `comma-separated` string, and any fixed frontmatter keys.                                                                                                                                                                                                                                                                                                             |
| `mcp`                           | The MCP config file, its format, the path of keys the servers sit under, and the shape of one entry: the `type` value when one is written, whether the command and its arguments are `separate` or one `list`, and `env`.                                                                                                                                                                                                                                                                                  |
| `mcp.alternative`               | Another name the agent reads the same file under, such as `opencode.jsonc` beside `opencode.json`. keelson writes it only when the project has it and not `path` ([MCP config](#mcp-config)).                                                                                                                                                                                                                                                                                                              |
| `mcp.alsoReads`                 | Other agents' MCP files the agent also reads, such as `.mcp.json` for Cursor's terminal UI. keelson uses one for the agent when it writes that file for another agent ([MCP config](#mcp-config)).                                                                                                                                                                                                                                                                                                         |
| `mcp.entry.env`                 | How environment variables are passed: under `key`, as a `map` from each variable name to `reference`, in which `NAME` stands for the name, or as a list of `names` the agent forwards from its own environment; or `inherited`, with no key, when the agent gives the server its own environment and keelson writes nothing ([ADR 0055](../adr/0055-kimi-code-row-and-inherited-environment.md)).                                                                                                          |
| `hooks`                         | The hook config file, glob of files or folder of modules, its format and its layout (`config`). For each canonical event: the agent's event name, the `matcher` written in its config or the agent's `tools` names where the config has none, where the command (`command`), the file path (`files`) or patch text (`patch`) sits in the payload, and the `reply` shape. A path is dotted keys; where a key holds a string of JSON, as Copilot's `toolArgs` can, the path goes on inside the parsed value. |
| `hooks.timeoutKey`              | The handler field that sets a hook's time limit, in seconds, such as `timeout`. Absent when the config takes none.                                                                                                                                                                                                                                                                                                                                                                                         |
| `hooks.rootVariable`            | The agent's project-root variable as it is written in a hook line, where its documentation gives one spelling for every shell it runs hooks in, such as `${CLAUDE_PROJECT_DIR}`. keelson then writes the runner path as `"<rootVariable>/.agents/keelson/runner.mjs"`. Absent otherwise ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)).                                                                                                                                                 |
| `hooks.failOpenSuffix`          | The text keelson appends to each hook line, by the config's shell key, so that a line whose runner cannot start exits 0, such as `" \|\| exit 0"` under `bash`. Only on a row where a failed hook blocks on some event; the table's check refuses it elsewhere ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)).                                                                                                                                                                          |
| `hooks.warningKey`              | The top-level reply field whose text the agent shows the user as a warning, such as `systemMessage` (Claude Code, Codex). Absent where the agent documents none; the runner then writes its warnings to standard error.                                                                                                                                                                                                                                                                                    |
| `hooks.alwaysJson`              | `true` where the runner answers with JSON on every run, `{}` when it has nothing to say: GitHub Copilot ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)).                                                                                                                                                                                                                                                                                                                                 |
| `hooks.events.*.cwd`            | Where the folder the action runs in sits in the payload, from the agent's documentation; absent when the payload gives none, and the runner then uses its own working folder ([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)).                                                                                                                                                                                                                                                                  |
| `hooks.events.*.tool`           | Where the tool's name sits in the payload, where the agent calls the hook for tools outside `tools` and the runner checks the name: `toolName` for GitHub Copilot, `tool` in what keelson's OpenCode plugin passes.                                                                                                                                                                                                                                                                                        |
| `hooks.events.*.reply`          | Absent when the agent takes no answer on that event; `toVerify` names the event when the documentation does not say.                                                                                                                                                                                                                                                                                                                                                                                       |
| `hooks.events.*.failure`        | What the agent does when the hook fails: its command does not start, as when `node` is missing and the shell exits 127, it exits with a code the agent does not read as a block, or the module throws. `allows` or `blocks`; `blocks` when it blocks on any platform the agent runs on.                                                                                                                                                                                                                    |
| `hooks.events.*.failOpen`       | The handler fields, with their values, that keep a failed hook from blocking, where `failure` is `blocks` and the agent has such a setting. The table's check (`agent-table-fail-open`) refuses it with any other `failure` ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)).                                                                                                                                                                                                             |
| `hooks.events.*.defaultTimeout` | The agent's own time limit for the hook when the handler sets none, in seconds, as its documentation gives it.                                                                                                                                                                                                                                                                                                                                                                                             |
| `userHooks`                     | `true` on a row without `hooks` whose agent has hooks but reads them only from the user's own config, not from a project file, such as Kimi Code. keelson writes none, and the agent report says "no project hooks" ([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).                                                                                                                                                                                                                     |
| `toVerify`                      | What the documentation did not settle, as a field and one sentence each. Such a field is left out of the row, or holds only what is settled.                                                                                                                                                                                                                                                                                                                                                               |

A hook config's layout:

| `config`               | Layout                                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `matcher-groups`       | `hooks`, then the event name, then groups of a `matcher` and its command handlers (Claude Code, Codex, Cursor's terminal UI). |
| `event-list`           | `version: 1` and `hooks`, then the event name, then a list of commands (Cursor's Agents window).                              |
| `event-list-per-shell` | As `event-list`, with the command under `bash` and `powershell` (GitHub Copilot).                                             |
| `plugin-module`        | A code module (OpenCode).                                                                                                     |

A hook's reply, as JSON on its standard output, except `throw-error`:

| `reply`                             | Shape                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `hook-specific-permission-decision` | `hookSpecificOutput` with `hookEventName`, the agent's event name, `permissionDecision: "deny"` and `permissionDecisionReason`. |
| `hook-specific-additional-context`  | `hookSpecificOutput` with `hookEventName` and `additionalContext`.                                                              |
| `decision-block`                    | `decision: "block"` with `reason`.                                                                                              |
| `decision-deny`                     | `decision: "deny"` with `reason`.                                                                                               |
| `permission-with-messages`          | `permission: "deny"` with `user_message` and `agent_message`.                                                                   |
| `top-level-permission-decision`     | `permissionDecision: "deny"` with `permissionDecisionReason`.                                                                   |
| `top-level-additional-context`      | `additionalContext`.                                                                                                            |
| `throw-error`                       | No output: the hook module throws an `Error` whose message is the reason (OpenCode).                                            |

### The generic writer

One generic writer turns a row into adapter files. Adding an agent is a new row
plus fixture tests.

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

MCP config, hook config and native rule copies touch an agent's own settings, so
they are written only from a `verified` or `checked` row.

**Untested agents.** Every writing command, and `agents`, adds a note when the
project lists an agent whose row is not `verified`: it names those agents, says
keelson has not tested its files for them in a real session, and points to the
keelson repository to report a problem or send a fix. `init`'s and `adopt`'s
agents list marks each `checked` row "not tested yet", and its "Another agent…"
entry says none of the rest is tested. A row loses the note when a real session
makes it `verified` ([ADR 0094](../adr/0094-untested-agents-notice.md)). The
no-skill-loaded-twice guarantee is likewise claimed only for rows whose full
list of skill folders is known.

### Which agents are listed

"All known agents" means, on a stated date, every agent listed by the skills
CLI's supported-agents page, rulesync's supported-tools reference or Ruler's
README, less the ones those projects record as ended. On 2026-12-19 those lists
held 78, 84 and 32 entries, read at these commits:

| List              | Repository and commit                                                                                        | File                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `skills-cli`      | [vercel-labs/skills](https://github.com/vercel-labs/skills) `97dc068369c333513f644050f39315cb745d73d4`       | `docs/agents.md`                                           |
| `rulesync`        | [dyoshikawa/rulesync](https://github.com/dyoshikawa/rulesync) `c93437eb9db9c31d7b37af5e7600b2351239f512`     | `docs/reference/supported-tools.md`                        |
| `rulesync-source` | the same rulesync commit                                                                                     | `src/constants/*-paths.ts`, `src/features/{rules,skills}/` |
| `ruler`           | [intellectronica/ruler](https://github.com/intellectronica/ruler) `1897a4c0081174e830f0a17d56ca6e1a2e8e3020` | `README.md`                                                |

Each seeded row records which lists it came from and when (`seeded`). Its skill
folders and entry files are what the lists state; where no list states them,
they come from rulesync's per-target path constants at the same commit. Where
the lists disagree, every folder they state is in `skills.reads`, the skills
CLI's first. Only root Markdown entry files are used, not a file in a rules
folder or a config file; a pointer goes to every one that is not `AGENTS.md`, as
a sentence ([ADR 0080](../adr/0080-seeded-rows-where-their-data-comes-from.md)).
The three projects are MIT-licensed, and the CLI repository's `NOTICE`, which
the package ships, credits them for the seed data with their copyright and
permission notices.

On 2026-12-19 that gives 82 seeded rows: 62 from the skills CLI's list, 54 from
rulesync's, 22 from Ruler's, and 35 with a path from rulesync's source; a row
can come from several. Not every entry is a row of its own:

- **Ended.** Firebender, Continue and Roo Code, whose products have ended. Zoo
  Code, Roo Code's continuation, has a row.
- **Not agents.** rulesync's `agentsmd`, `agentsskills`, `opencodev1`, its
  `kiro` alias and every `*-plugin` target; the skills CLI's `universal` and
  `promptscript`; Ruler's `agentsmd`.
- **Existing rows.** Claude Code, Codex CLI, Cursor, GitHub Copilot and GitHub
  Copilot CLI, OpenCode and Kimi Code CLI. Grok Build is covered by the `cursor`
  rows ([ADR 0053](../adr/0053-cursor-name-and-agent-table-rows.md)). Qoder CN
  and Trae CN are the `qoder` and `trae` rows.
- **No skill folder.** Neither the lists nor rulesync's source give a project
  skills folder for Jules, Amazon Q CLI, Aider, Firebase Studio, Zero (whose
  skills are global only), Codebuff and Warp Agent CLI. Takt's skills are flat
  files in `.takt/facets/knowledge/`, not skill folders. They have no row.
- **A skills folder outside a dot folder.** AstrBot (`data/skills/`) and Eve
  (`agent/skills/`) are listed with a skills folder that is neither
  `.agents/skills` nor of the form `.<folder>/skills`. Seeded rows use only
  those forms, so they have no row in v1; another form is reopened only when
  someone asks for these agents
  ([ADR 0085](../adr/0085-seeded-skills-folders-in-dot-folders-only.md)).

## Skills folders

The keelson file lists the agents the project uses. From their rows keelson
computes the smallest set of skill folders such that every agent reads at least
one:

- `.agents/skills/` is always written. It is the canonical folder.
- While some agent reads none of the folders chosen so far, one more folder is
  added from the folders those agents read: the one most of them read, then the
  one most rows of the agent table read, then the first by the bytes of its
  path.
- So `.claude/skills/` is written only when the project uses an agent that reads
  nothing else. Today that means Claude Code or Cursor's terminal UI.

Every row gets skills, whatever its state ([Row states](#row-states)), so a
seeded row counts here too.

The `.claude/skills/` copy is a generated copy, not a symlink
([ADR 0011](../adr/0011-generated-copies-not-symlinks.md)):

- **Every skill is copied.** Each skill folder under `.agents/skills/`,
  pack-owned or project-owned, is copied byte for byte to each second folder
  ([ADR 0049](../adr/0049-project-owned-skills-and-rules-in-stage-4.md)). Each
  copied file's hash is in the lockfile's `adapters` under its path.
- **Copies that are no longer needed are deleted:** the copies of a skill that
  is gone, and every copy in a folder no agent needs any more, with the folders
  that leaves empty.
- **A second folder holds only keelson's copies.** A file in it that the
  lockfile's `adapters` does not list was not written by keelson. keelson never
  replaces or deletes such a file: the command refuses, names each file, and
  writes nothing. That includes a second folder that held the project's own
  skills before keelson wrote there; [`adopt`](cli.md#adopt) settles those: it
  moves a skill `.agents/skills/` lacks there, takes one `.agents/skills/` holds
  with the same bytes as keelson's copy, and stops on one that differs
  ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)).
- **Verify checks the copies.** Each copy must match its hash, and each copy of
  a project-owned skill its original
  ([Lockfile and updates](lockfile-and-updates.md#what-verify-checks)).

### No skill loaded twice

No agent may load the same skill twice
([ADR 0012](../adr/0012-no-skill-loaded-twice.md)). Layout meets this for most
combinations, but not all. A project that uses both Claude Code and Codex needs
both folders, because each of those two agents reads exactly one folder. Three
agents then read both:

| Agent          | Documented behavior for two skills with the same name                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| OpenCode       | The later source wins. It registers `.claude/skills/`, then `.agents/skills/`, then `.opencode/skills/`. One copy loads.                 |
| GitHub Copilot | Not documented for the CLI and the cloud agent. VS Code's skills page says both skills appear on its Skills page, not whether both load. |
| Cursor         | Not documented on the pages read.                                                                                                        |

Copilot and Cursor are not tested in real sessions
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)), so:

- keelson writes both folders and says, at sync and in the agent report, that
  duplicate handling for those agents is unknown. It names each agent whose row
  does not say that the later folder wins and that reads two of the folders
  written, or whose full list of skill folders is not known: a seeded row, or
  one with `skills.reads` under `toVerify`.
- The two copies are byte-identical, so a double load costs context but cannot
  give an agent two different sets of instructions.
- Whether either agent loads a skill twice stays open
  ([To be verified](#to-be-verified)). It is not a v1 done criterion. Layout
  cannot fix a double load, so a fix would be a setting in that agent or a
  request to its makers.

A repository whose `.claude/skills` is a symlink to `.agents/skills` has the
same exposure, because every skill shows at both paths.

## Entry files and rules

The project's entry file is `AGENTS.md` at the repository root. It is
project-owned ([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)).
Every writing command writes one block inside it, between two markers, and
nothing outside, whether or not the keelson file lists any agent:

```
<!-- keelson:begin — generated, edit outside this block -->

## Project facts

(the fixed text from the project layer reference)

## Skills

Before you start any task, check whether one of the skills in `.agents/skills/` fits it, even when the user does not name a skill. If one fits, load it (or read its `SKILL.md`) first and follow it.

These skills run only when the user asks for one by name. When a request fits one, suggest it by name and say what it does:

- kickoff — Use when the user asks to run kickoff or to start a new project from an idea.

## Rules

Read before any change:

- .agents/rules/core.md — Engineering principles for this repo.

Read when you work on matching files, unless your agent already loaded it:

- .agents/rules/testing.md — `**/*.test.*` — Testing rules.

## Installed packs

Files listed in `.agents/keelson/lock.json` are read-only. To change one, fork its pack with `keelson fork <pack>` and change the fork.

<!-- keelson:end -->
```

The "Project facts" text is given in
[Project layer](project-layer.md#how-a-skill-uses-a-fact).

- **Skills.** When `.agents/skills/` holds a skill, the "Skills" section tells
  the agent to check the skills before any task and use one that fits, even when
  the user does not name it. It then lists each `manual` skill, one that sets
  `disable-model-invocation: true`, as `- <name> — <when>`, where `<when>` is
  the last sentence of its description that starts with "Use ", or the whole
  description when none does, and tells the agent to suggest such a skill when a
  request fits it. A skill whose frontmatter keelson cannot read is left out of
  the list. The section is left out when there is no skill
  ([ADR 0093](../adr/0093-skills-section-in-the-entry-block.md)).
- **Rule index.** Built from the frontmatter of every rule in `.agents/rules/`,
  pack-owned and project-owned alike
  ([ADR 0049](../adr/0049-project-owned-skills-and-rules-in-stage-4.md)), sorted
  by path. An `always` rule is listed under "Read before any change:" with its
  description; a scoped rule under "Read when you work on matching files, …"
  with its `applies-to` patterns, each in backticks, and its description. A
  group with no rule is left out, and the "Rules" section when there is none.
  The index is how an agent with no native rule support finds the rules. A rule
  whose frontmatter keelson cannot read is left out, with a warning
  ([Open questions](#open-questions)).
- **Read-only files.** The "Installed packs" section states that files listed in
  the lockfile are read-only and that changing one means forking its pack
  ([ADR 0002](../adr/0002-read-only-packs-and-project-layer.md)).
- **Unverified scripts.** When an installed pack's lockfile entry records script
  consent, which only a pack with scripts from a source that is not official
  has, the section also names those packs and tells the agent to ask the user
  before it runs a script from one
  ([Sources and trust](sources-and-trust.md#script-consent)).
- **Missing file.** If `AGENTS.md` does not exist, keelson creates it with only
  the block.
- **Missing markers.** If someone removed the markers, the block is added at the
  end and the plan says so. The rest of the file is kept byte for byte.
- **Hash.** The block's hash is in the lockfile's `adapters` as
  `AGENTS.md#keelson`, so verify notices a hand edit
  ([ADR 0041](../adr/0041-keelsons-generated-files.md)).
- **Codex's override file.** Codex reads `AGENTS.override.md` in place of
  `AGENTS.md` when it exists, so it does not see the block. keelson does not
  write `AGENTS.override.md`; `sync` says so when the file exists.

**Pointers.** For an agent whose entry file is not `AGENTS.md`, keelson writes a
pointer in the first file of the row's `entry.reads`: an import line where the
agent supports imports, as Claude Code does, and one sentence otherwise. An
agent's row says whether it needs a pointer (`entry.pointer`). Of the stage 4
rows only Claude Code does, because it skips `AGENTS.md` when a `CLAUDE.md`
exists ([Support matrix](#support-matrix)); its pointer is the line `@AGENTS.md`
in `CLAUDE.md`. Pointers go to every row, seeded ones included
([Row states](#row-states)). A seeded row's pointer is a sentence, the line
`Read AGENTS.md at the repository root first: it holds this project's instructions for agents.`,
generated, hashed and verified as the import line is
([ADR 0080](../adr/0080-seeded-rows-where-their-data-comes-from.md)).

- **Missing file.** keelson creates it holding only the pointer, as a generated
  file hashed in `adapters` by its path.
- **Only the pointer.** An existing file whose content is exactly the pointer
  line, ignoring one trailing line break, is taken over as such a generated
  file, as it is.
- **Other content.** An existing file with other content, as an existing
  `CLAUDE.md` often has, gets the pointer inside a keelson block with the
  `AGENTS.md` markers, hashed as `<path>#keelson`, and the rest is left alone.
  The plan says when the block is added. A file keelson created that has since
  gained other content is treated the same way at the next writing command.
- **A folder.** Where a folder holds the path, as `.clinerules` can be a folder
  of rule files, keelson writes no pointer and leaves the folder alone. The plan
  says so, and the path gets no entry in `adapters`. A folder that takes the
  place of a file keelson created is treated as that file being gone
  ([ADR 0105](../adr/0105-a-folder-at-a-pointers-path.md)).
- **Agent removed.** keelson deletes a file it created, and removes only its
  block from a file it did not. A file it created that now holds more than the
  pointer is left as it is, and the plan says so
  ([Open questions](#open-questions)).

**Native rule copies.** For the three agents with native scoped rules, keelson
also writes a copy of each scoped rule in that agent's format, so the agent
attaches it by itself. The index line's "unless your agent already loaded it"
keeps such an agent from reading the rule a second time.

- **Which rules.** Every rule with `applies-to`, pack-owned and project-owned.
  `always` rules are not copied: they reach every agent through the index.
- **Which agents.** Only `verified` and `checked` rows with `rules`
  ([Row states](#row-states)). When the project's agents include Cursor's
  terminal UI, Claude Code gets no copies, because the terminal UI loads the
  `.md` files in `.claude/rules/` in every session with their frontmatter
  stripped; Claude Code then gets rules through the index
  ([ADR 0050](../adr/0050-rule-copies-beside-terminal-ui.md)).
- **Path.** `<rules.path>/<name><rules.extension>`, such as
  `.cursor/rules/testing.mdc` for `.agents/rules/testing.md`. A scoped rule
  whose path is not plain is refused, as a skill copy's is
  ([ADR 0042](../adr/0042-installed-path-names.md)).
- **Content.** The rule's body, everything after the frontmatter's closing line,
  byte for byte. Only the frontmatter is rewritten: the description, the row's
  scope key with the rule's patterns, and the row's fixed keys. Strings are
  written as double-quoted YAML. For a `list` scope value each pattern is one
  list item; for `comma-separated` the patterns are one string joined with
  commas:

  ```
  ---
  description: "Testing rules. Read before adding or changing tests."
  globs: "**/*.test.*,**/tests/**"
  alwaysApply: false
  ---
  ```

- **Generated files.** Each copy is hashed in `adapters` by its path and gets a
  `.gitattributes` line marked as generated. Copies are deleted when their rule
  or their agent goes, with the folders that leaves empty.
- **The folders are shared.** `.claude/rules/`, `.cursor/rules/` and
  `.github/instructions/` may hold the project's own files. keelson manages only
  the files `adapters` lists and leaves every other file alone. When a path
  keelson needs is held by a file `adapters` does not list, the command refuses,
  names the file and writes nothing. [`adopt`](cli.md#adopt) stops in the same
  way ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)).

## MCP config

keelson composes the pack-owned MCP entries (official packs only,
[ADR 0017](../adr/0017-executable-content-official-only.md)) with the
project-owned ones in `.agents/project/mcp.json`, and writes the result in each
agent's file and format
([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)).

- **Where the entries come from.** Each installed pack's lockfile entry records
  its MCP entries as `mcp`, so `sync` writes the config offline
  ([ADR 0051](../adr/0051-mcp-entries-in-the-lockfile.md)). Only a pack from the
  official catalog, or from a local folder after its yes, has them: install
  refuses MCP entries from any other source
  ([Sources and trust](sources-and-trust.md#what-each-kind-of-source-may-supply)).
  The project's own entries come from `.agents/project/mcp.json`, a list in the
  same shape; a file that is not valid stops the command, naming the file and
  each problem, and nothing is written
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)).
- **One server per name.** A server the project's file names stands in for a
  pack's server of the same name: the pack installs, keelson writes the
  project's entry and not the pack's, and the plan says so in a note. The pack's
  entry is written again once the project's goes
  ([ADR 0106](../adr/0106-a-project-mcp-entry-stands-in-for-a-packs.md)). Two
  installed packs may not use one server name: the command refuses, naming the
  name and the packs, and writes nothing ([Open questions](#open-questions)).
- **Which agents.** Only `verified` and `checked` rows with `mcp`
  ([Row states](#row-states)).
- **Which files.** MCP files are chosen like skills folders. Each agent needs
  one file it reads: the file in its row's `mcp.path`. A row whose `alsoReads`
  names another agent's file, which keelson writes because that agent is listed
  and reads nothing else, uses that file and gets none of its own, so the agent
  reads each server once. Cursor's terminal UI reads `.cursor/mcp.json` and
  `.mcp.json`: beside Cursor's Agents window or Claude Code it uses their file,
  and alone it gets `.grok/config.toml`. When it must read two such files, as
  beside both, keelson writes both and `sync` names it in a note, as for
  duplicate skills. A file read by several agents is written once: `.mcp.json`
  once for Claude Code and Copilot. Kimi Code also reads `.mcp.json` but always
  gets `.kimi-code/mcp.json`, because the references in `.mcp.json` would reach
  its servers as written; its own file wins for a shared name.
- **The entry's shape.** Each file gets every server, in the shape its rows
  give, keys in the order `type`, `command`, `args`, then the environment key:
  - **Command.** OpenCode wants the command and its arguments as one list. The
    others take `command` and `args`.
  - **Type.** OpenCode wants `"type": "local"` and Cursor's Agents window
    `"type": "stdio"`. Claude Code reads an entry without `type` as a local
    server. Copilot's CLI example writes `"type": "local"` and VS Code's writes
    `"stdio"`.
  - **Environment.** Codex forwards the variables named in `env_vars`. The
    others take a map, `environment` in OpenCode and `env` elsewhere, whose
    values refer to a variable as `${NAME}` (Claude Code, Copilot, Cursor's
    terminal UI), `${env:NAME}` (Cursor's Agents window) or `{env:NAME}`
    (OpenCode). Kimi Code gives a server its own environment and takes no
    reference, so its entries get no environment key
    ([ADR 0055](../adr/0055-kimi-code-row-and-inherited-environment.md)).
  - **A shared file.** When the rows whose `mcp.path` is the same file document
    different shapes, keelson writes the field the stricter row requires:
    `.mcp.json` gets Copilot's `"type": "stdio"` when Copilot is listed, and no
    `type` for Claude Code alone. Claude Code starts such a server with no
    warning; Copilot is not tested in real sessions
    ([To be verified](#to-be-verified)).
- **OpenCode's two file names.** keelson writes `opencode.json`. When the
  project has only `opencode.jsonc`, keelson edits it if it parses as plain
  JSON, with no comments and no trailing commas; otherwise it refuses, names the
  file, and says to rename it or remove the comments. When both exist, keelson
  writes `opencode.json` ([Open questions](#open-questions)).
- **Everything else in the file is kept.** These files usually hold other
  settings. keelson changes only the entries it wrote. The lockfile records
  which entries are keelson's, so no marker is needed inside a JSON or TOML
  file.
  - **JSON.** The file is rewritten with keelson's entries changed and every
    other key and value kept, in their order. keelson writes two-space
    indentation and a final newline, so a file whose layout differs may be
    reformatted outside keelson's entries; its content is kept. Only plain JSON
    is read: a file with comments or trailing commas is refused, naming it.
  - **TOML.** keelson reads and rewrites only the tables it owns, one
    `[<key>.<name>]` table per entry, and keeps the rest of the file byte for
    byte, without a TOML dependency
    ([ADR 0032](../adr/0032-build-and-test-foundations.md)). A new table goes at
    the end of the file after a blank line; a table keelson rewrites stays in
    its place. Anything else written under keelson's entry, such as a subtable,
    is part of the entry: verify counts it as an edit, and keelson removes it
    when it writes the entry again. A file that writes the servers' key as a
    value, such as an inline table, is refused, because no table can be added
    under it.
  - **An entry keelson did not write.** When the file already holds a server
    under a name keelson writes, and the lockfile's `adapters` does not list it,
    the command refuses, names the file and the entry, and writes nothing.
    [`adopt`](cli.md#adopt) settles those as it installs packs: it takes an
    entry that holds what keelson would write as keelson's, and asks keep or
    replace about one that differs, keep being the default
    ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)).
- **Removing entries.** An entry keelson wrote whose pack, project entry or
  agent is gone is removed, with a JSON object that its removal leaves empty,
  and a TOML table with the blank line before it. A file in which nothing is
  left, an empty JSON object or only white space in TOML, is deleted, with the
  folders that leaves empty. A file that holds anything else keeps it
  ([Open questions](#open-questions)).
- **Hashes.** Each entry keelson wrote is recorded in the lockfile's `adapters`
  under a key that names the file, the keys the servers sit under and the
  server, such as `.mcp.json#mcp/mcpServers/playwright`, with the hash of the
  entry's canonical form
  ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)). Verify hashes
  keelson's entries, not the whole file, and finds them from the key alone. An
  edited entry fails verify, and `sync` writes it again. An MCP file is the
  project's file with keelson's entries in it, so it gets no `.gitattributes`
  line.

## Hook translation

Packs declare hooks against two canonical events
([ADR 0024](../adr/0024-canonical-hook-events.md);
[Pack format](pack-format.md#hooks)). For every agent whose row has a hook
mapping, keelson writes that agent's hook config so that each event an installed
hook is on calls the runner ([Hook config](#hook-config)):

```
node .agents/keelson/runner.mjs hook <agent> <event>
```

Two rows change the line, from data
([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)). Claude Code's
`rootVariable` starts the runner path at the project root, so the line does not
depend on the folder a hook runs in:

```
node "${CLAUDE_PROJECT_DIR}/.agents/keelson/runner.mjs" hook claude-code <event>
```

GitHub Copilot denies a shell command when its hook cannot start, so its
`failOpenSuffix` ends each line with a fallback that exits 0. The runner answers
Copilot with JSON and exit code 0, so a block still works:

```
node .agents/keelson/runner.mjs hook copilot <event> || exit 0    (bash)
node .agents/keelson/runner.mjs hook copilot <event>; exit 0      (powershell)
```

The runner reads the agent's payload, extracts the command or the files using
the row, runs the matching hook modules from packs and from the project, and
answers in the shape that agent expects
([The runner's hook](#the-runners-hook)).

| Agent                 | `before-shell-command`                                               | `after-file-edit`                                                                                 | How a hook blocks                                                               | How an edit hook reports back                                             | A failed hook                                                                                                         | Default time limit, handler field         |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Claude Code           | `PreToolUse`, matcher `Bash\|PowerShell`, `tool_input.command`       | `PostToolUse`, matcher `Edit\|Write`, `tool_input.file_path`                                      | JSON with `permissionDecision: "deny"` and a reason, under `hookSpecificOutput` | `additionalContext` under `hookSpecificOutput`                            | Allows, except a `PreToolUse` hook on Windows without Git Bash, which blocks unless it sets `"onFailure": "continue"` | 600 s, `timeout`                          |
| Codex CLI             | `PreToolUse`, matcher `Bash`, `tool_input.command`                   | `PostToolUse`, matcher `apply_patch`; the paths are inside the patch text in `tool_input.command` | Same JSON shape as Claude Code                                                  | `additionalContext` under `hookSpecificOutput`, beside the patch's result | Allows; a command that cannot start is to be verified                                                                 | 600 s, `timeout`                          |
| Cursor, Agents window | `beforeShellExecution`, `command`                                    | `afterFileEdit`, `file_path`                                                                      | JSON with `permission: "deny"` and messages for user and agent                  | to be verified                                                            | Allows, unless the hook sets `failClosed: true`                                                                       | not given, `timeout`                      |
| Cursor, terminal UI   | `PreToolUse`, matcher `Bash`; payload field to be verified           | `PostToolUse`, matcher `Edit`; payload field to be verified                                       | Exit code 2, or JSON with `decision: "deny"` and a reason                       | It cannot: stdout is ignored                                              | Allows, unless the hook sets `failClosed: true`                                                                       | 5 s before a tool, 600 s after, `timeout` |
| GitHub Copilot        | `preToolUse`, `toolName` `bash` or `powershell`, `toolArgs.command`  | `postToolUse`, `toolName` `edit` or `create`; field in `toolArgs` to be verified                  | JSON with `permissionDecision: "deny"` and `permissionDecisionReason`           | `additionalContext`                                                       | `preToolUse` blocks, with no setting to change it, so keelson's line ends with a fallback; `postToolUse` allows       | 30 s, `timeoutSec`                        |
| OpenCode              | `execute.before` tool hook, tool `shell`; input field to be verified | `execute.after`, tools `edit`, `write` and `patch`; event fields to be verified                   | The module throws an `Error`                                                    | to be verified                                                            | A thrown error blocks                                                                                                 | none documented                           |
| Gemini CLI            | `BeforeTool`, matcher on the shell tool                              | `AfterTool`, matcher `write_file\|replace`                                                        | to be verified                                                                  | to be verified                                                            | to be verified                                                                                                        | to be verified                            |

Notes:

- **Cursor is two rows.** Its documentation says a hook written for one of its
  surfaces does not run on the other as it is.
- **Claude Code's shell tool on Windows is `PowerShell`.** Without Git Bash,
  Claude Code registers no `Bash` tool, and its documentation says to match
  `Bash|PowerShell`. Both tools put the command in `tool_input.command`.
  `onFailure` needs Claude Code 2.1.295 or later.
- **Codex's patch text** follows its `apply_patch` format: `*** Begin Patch`,
  then sections that start `*** Add File: <path>`, `*** Update File: <path>`
  (with an optional `*** Move to: <path>`) or `*** Delete File: <path>`, then
  `*** End Patch`. A matcher of `Edit` or `Write` also reaches `apply_patch`.
  Its `PostToolUse` also takes `decision: "block"`, which replaces the patch's
  result with the feedback; keelson answers with `additionalContext`, so the
  agent does not take its patch for failed
  ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)).
- **Cursor's Agents window blocks on a reply it cannot read.** For
  `beforeShellExecution`, exit code 0 with output that is not valid JSON, or
  that does not match the hook's schema, blocks the command. No output, a crash,
  a timeout and an exit code other than 2 allow it.
- **Cursor's terminal UI ignores the output of a passive event's hook,**
  `PostToolUse` included, so an edit hook there cannot report back.
- **Copilot's `toolArgs`** holds the tool's arguments. Its tutorial says it is a
  string of JSON and parses `command` from it; its CLI how-to tests a hook with
  an object. The camelCase event name `preToolUse` selects camelCase payload
  fields.
- **OpenCode's tool hooks** are registered with `ctx.tool.hook` in a plugin's
  `setup`. The documented guard throws an `Error` from `execute.before` to stop
  a call, so an error that keelson's module does not catch blocks the call too.
  Its tools page names `shell`, `edit` and `write`, which take `path`, and
  `patch`, which takes `patchText` with the same section headers as Codex.
- **Copilot takes a command per shell,** under `bash` and `powershell` keys. The
  same `node` line goes in both, which makes hooks work on Windows.
- **Codex asks each user to review and trust a hook** before it runs. Teammates
  see this as a first-run prompt. It gives per-person consent on that agent.
  Cursor's terminal UI likewise runs project hooks only after `/hooks-trust`.
- **Copilot's cloud agent runs only the `bash` command,** not `powershell`.
- **Some agents read other agents' hooks.** GitHub Copilot, whose harness VS
  Code now shares, reads hooks from the repository's `.claude/settings.json`.
  Cursor's Agents window reads them too, by default, mapping `Bash` to `Shell`
  and `Edit` and `Write` to `Write`. Cursor's terminal UI reads
  `.claude/settings.json` and `.cursor/hooks.json`. Whether a hook then runs
  twice in those agents is to be verified.
- **Fail open.** Without Node, with a Node older than the runner's floor, on an
  unknown payload shape, on a timeout or on an error, the hook allows and prints
  one warning ([ADR 0023](../adr/0023-checks-are-node-scripts.md),
  [ADR 0024](../adr/0024-canonical-hook-events.md),
  [ADR 0031](../adr/0031-node-version-policy.md)). Without Node, the warning is
  the shell's own `node: not found`. Below the floor, the runner runs no hook
  and answers as for any other allow with one warning
  ([The runner's hook](#the-runners-hook)). Each row's `failure` says what the
  agent does when the hook's command cannot start or fails. Where that blocks,
  the row says how keelson keeps it open: Claude Code's `failOpen` and GitHub
  Copilot's `failOpenSuffix`; OpenCode's hook is keelson's own module
  ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)). Tests run
  every line keelson writes, in `sh`, `bash` and PowerShell where the machine
  has them, with no `node` on `PATH`.
- **Payload mismatches.** When a payload lacks what the row names, or is not
  JSON, the hook allows, warns once, and the runner adds the agent, the event,
  what was missing and the time to `.git/keelson/hook-warnings.json`, one entry
  for each agent, event and missing field, with the latest time. It finds the
  git folder from the repository that holds it, following a worktree's `.git`
  file. Without a git folder it only warns, and a record it cannot write never
  fails the hook. A local `verify` lists the entries as warnings and says to
  delete the file to clear them; CI has no such file
  ([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)).
- **Hooks started from a subfolder.** Codex runs a hook in the session's working
  folder, which can be a subfolder of the project, and the other agents without
  a `rootVariable` do not all say where they run one. There the relative runner
  path does not start, and the hook allows. Cursor's Agents window runs project
  hooks from the project root. Claude Code loads no project hooks at all in a
  session started in a subfolder, so its hooks do not run there either, whatever
  the line ([Real-session results](#real-session-results)). Item 7 of the
  real-session checklist checks it ([Risks](../risks.md)).
- **Time limits.** Each row records the agent's default limit and the handler
  field that changes it. Cursor's terminal UI gives a `PreToolUse` hook 5
  seconds unless the handler sets `timeout`. keelson sets the limit where the
  default is too short or not known ([Hook config](#hook-config)).

### Hook config

What keelson writes for the hooks of the installed packs and the project's own
hooks ([ADR 0059](../adr/0059-hook-config-writer.md),
[ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)):

- **Which agents.** Only `verified` and `checked` rows with `hooks`
  ([Row states](#row-states)).
- **Which events.** An agent gets a line for an event only when at least one
  installed hook is on it, from the lockfile packs' `hooks`
  ([ADR 0056](../adr/0056-hooks-and-checks-in-the-lockfile.md)) and the
  project's `.agents/project/hooks.json`, and its row maps it
  ([The runner's hook](#the-runners-hook)). With no hooks installed, keelson
  writes no hook config. A `hooks.json` that is not valid stops the command,
  naming the file and each problem, and nothing is written. A hook on an event
  no installed hook was on before changes every agent's hook config, which is
  already a major version of its pack. Today Cursor's terminal UI and OpenCode
  map neither event, and GitHub Copilot maps only `before-shell-command`.
- **Which files.** A row whose `hooks.path` names one file shares it with the
  project: `.claude/settings.json` (Claude Code), `.codex/hooks.json` (Codex)
  and `.cursor/hooks.json` (Cursor's Agents window) get keelson's entries beside
  the project's own. A row whose path is a glob of files or a folder of modules
  gets a generated file of keelson's own: `.github/hooks/keelson.json` (GitHub
  Copilot), `.grok/hooks/keelson.json` (Cursor's terminal UI) and
  `.opencode/plugins/keelson.js` (OpenCode). Such a file is hashed in `adapters`
  by its path and gets a `.gitattributes` line marked as generated. When a file
  keelson did not write holds its path, the command refuses, names the file and
  writes nothing, as for native rule copies. It is deleted when no line is left
  for it, with the folders that leaves empty.
- **The entry.** One per agent and event, in the row's layout:
  - `matcher-groups`: a group of its own, with the event's `matcher` and one
    handler: `"type": "command"`, `command` with the line, the time limit, then
    the event's `failOpen` fields.
  - `event-list`: an item of `command` with the line, the time limit, then the
    `failOpen` fields.
  - `event-list-per-shell`: an item of `"type": "command"`, the line under
    `bash` and `powershell`, each with its `failOpenSuffix`, then the time
    limit.
  - A file keelson generates holds `hooks`, then each event's name and a list of
    the entry, with `version: 1` first for the event-list layouts.

  ```json
  {
    "matcher": "Bash|PowerShell",
    "hooks": [
      {
        "type": "command",
        "command": "node \"${CLAUDE_PROJECT_DIR}/.agents/keelson/runner.mjs\" hook claude-code before-shell-command",
        "onFailure": "continue"
      }
    ]
  }
  ```

- **Time limits.** keelson writes the row's `timeoutKey` as 15 seconds wherever
  the event's `defaultTimeout` is below 15 seconds or not given: the runner's 10
  seconds for the hook modules, and 5 of headroom. Today that is both events of
  Cursor's Agents window, and `PreToolUse` of Cursor's terminal UI once it is
  mapped. Claude Code, Codex and GitHub Copilot keep their own defaults.
- **A project's own file.** keelson's entry is the first element of the list
  `hooks.<EventName>` that holds keelson's line for that agent and event: in a
  handler's `command`, the item's `command`, or its `bash` or `powershell`.
  keelson always writes a group or item of its own, never a handler in the
  project's group. An entry keelson finds is written again in place; a new one
  goes at the end of the list. Every other element, key and value is kept, in
  its order, and the file is laid out as an MCP file is
  ([MCP config](#mcp-config)): two-space indentation and a final newline, plain
  JSON only. A handler the project added inside keelson's group is part of
  keelson's entry: verify counts it as an edit, and keelson removes it when it
  writes the entry again.
  - **`version`.** In `.cursor/hooks.json` keelson adds `version: 1` first when
    the file has no `version`, and leaves an existing value.
  - **An entry keelson did not write.** When the file already holds keelson's
    line for an agent and event, and `adapters` does not list that entry, the
    command refuses, names the file and the entry, and writes nothing.
    [`adopt`](cli.md#adopt) takes such an entry as keelson's when it holds what
    keelson would write, and stops, naming it, when it differs
    ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)).
  - **Removing entries.** An entry whose last hook, event or agent is gone is
    removed, with the event's list when that leaves it empty, and `hooks` when
    that leaves it empty. A file left with nothing, or with only `version`, is
    deleted, with the folders that leaves empty. A file that holds anything else
    keeps it ([Open questions](#open-questions)).
  - **Hashes.** Each entry is recorded in the lockfile's `adapters` under the
    file's path, `#hooks/`, the agent's event name, the agent and the canonical
    event, such as
    `.claude/settings.json#hooks/PreToolUse/claude-code/before-shell-command`,
    with the hash of the whole element's canonical form
    ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)). Verify finds
    the entry by its line, without the agent table. Such a file gets no
    `.gitattributes` line.

### The runner's hook

`node .agents/keelson/runner.mjs hook <agent> <event>` reads the agent's
payload, as JSON, from standard input, and works from the agent's row
([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)):

1. **Mapped events.** An event is mapped for an agent when the row has it and
   names where its payload holds the command (`command`, on
   `before-shell-command`) or the edited file (`files` or `patch`, on
   `after-file-edit`). An event without such a place counts as not mapped, as a
   row without hooks does: it is reported as hook not installed
   ([ADR 0024](../adr/0024-canonical-hook-events.md)), and keelson writes no
   hook line for it. A runner called anyway for an agent or event it does not
   know, or one that is not mapped, allows, with one warning, and records
   nothing.
2. **The tool.** Where the row gives `tools` and `tool`, a payload about another
   tool allows, silently: the agent calls the hook for every tool.
3. **A payload of another shape** allows, with one warning, and is recorded (see
   the notes above).
4. **The input.** The command, or the edited files as absolute paths: a relative
   path is resolved against `cwd`. Codex's patch gives every path it touches:
   added, updated, moved to and deleted. `cwd` is the folder the payload says
   the action runs in, at the row's `cwd`, or the runner's working folder when
   the row names no place or the payload gives none.
5. **The hooks.** Every hook of the installed packs for the event, from the
   lockfile's `hooks`, then every hook of the forks for the event, from their
   lockfile entries ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)),
   then every hook of the project's own for the event, from
   `.agents/project/hooks.json`, each module read from `.agents/project/`
   ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)). A
   `hooks.json` that is not valid adds none and gives one warning, so the packs'
   hooks still run. A hook with `match` gets only the files whose path relative
   to the repository root matches one of its patterns, and is skipped when none
   does ([Pack format](pack-format.md#hooks)). All of them run at once, each in
   its own worker, with a time limit of 10 seconds.
6. **The decision.** In order of pack name, then of the pack's manifest, then
   the forks' hooks by fork name, then the project's hooks in their file's
   order: any block blocks, with every block's reason, one per line. Otherwise
   feedback messages are joined the same way. A hook that runs over its limit,
   throws, is missing or returns anything the pack format does not allow counts
   as allow, with one warning naming the pack, the hook and the agent; a fork's
   hook is named `<fork>/<id>`, and a project hook `project/<id>`.
7. **The reply.** A block or feedback goes in the event's `reply` shape. Where
   the event takes no reply, as on Cursor after an edit, the text goes to
   standard error. Warnings go in the row's `warningKey` field, one per line, or
   to standard error where the row has none. Allow with nothing to say prints
   nothing, or `{}` on a row with `alwaysJson`. The runner always exits 0,
   because some agents read exit code 2 as a block. Anything that goes wrong
   allows, with one warning.
8. **Below the Node floor.** On a Node older than the runner's floor, the runner
   reads the payload, runs no hook, and allows, with one warning saying hooks
   need Node 22 or later, printed as in step 7
   ([ADR 0031](../adr/0031-node-version-policy.md)).

**OpenCode.** keelson's plugin module, `.opencode/plugins/keelson.js`, calls the
runner with the same line, run from the project root, two folders above the
module, for the tools the row's `tools` names, and passes, on standard input,
one JSON object: `{ "tool", "input" }`, the tool's name and its arguments. The
OpenCode row's `tool` is `tool`; where `input` holds the command or path is to
be verified, so until then the row names no place and the events are not mapped.
For a block the runner prints `{ "throw": "<reason>" }`, and the plugin throws
an `Error` with that message, which is the row's `throw-error` reply. Warnings
and any other text come on standard error, which the plugin passes on as
OpenCode allows. A runner that cannot start, as without Node, allows. The module
is a plain default export of `id` and `setup`, with no dependency but `node:*`
modules ([ADR 0059](../adr/0059-hook-config-writer.md)).

## Reporting what an agent cannot use

A pack is written once, and not every agent can use every part of it. keelson
never skips a part silently. After `add`, `update` and `sync` it prints one
table for the project's agents:

```
                 skills   rules    MCP      hooks
claude-code      ok       ok       ok       ok
codex            ok       index    ok       ok
aider            none     index    none     none      ← no skills, MCP or hooks
kimi-code        ok       index    ok       none      ← no project hooks
windsurf         ok       index    —        —         ← seeded row: not installed
```

| Value   | Meaning                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------- |
| `ok`    | Installed for this agent.                                                                                                 |
| `index` | The agent gets rules through the entry file's rule index only.                                                            |
| `none`  | The agent has no such feature, or, for hooks, none in the project (`userHooks`).                                          |
| `—`     | keelson has no confirmed mapping for it yet: a seeded row, or, for hooks, an installed hook's event the row does not map. |

Each cell comes from the agent's row and from the adapter files keelson writes
for the project's agents:

- **Skills.** `ok` when the agent reads one of the skills folders written
  ([Skills folders](#skills-folders)), which every row does.
- **Rules.** `ok` when the agent gets native rule copies, and `index` otherwise:
  for a row without native rules, a seeded row, and Claude Code beside Cursor's
  terminal UI ([ADR 0050](../adr/0050-rule-copies-beside-terminal-ui.md)).
- **MCP.** `ok` when the agent reads one of the MCP files written, also another
  agent's file ([MCP config](#mcp-config)); `—` for a seeded row, and `none` for
  a row without MCP config.
- **Hooks.** `ok` when the agent gets a line for every event an installed hook
  is on ([Hook config](#hook-config)); `—` for a seeded row and for a row that
  does not map one of those events; `none` for a row without hooks.

An agent's line ends with what it lacks in words, such as "no MCP or hooks",
"seeded row: not installed" or, for a row that does not map an installed hook's
event, "hook not installed" ([ADR 0024](../adr/0024-canonical-hook-events.md)).
For a row with `userHooks`, such as Kimi Code, the words are "no project hooks"
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)). The report
names the agents that may load a skill twice
([No skill loaded twice](#no-skill-loaded-twice)) and each agent that reads the
MCP servers from two files ([MCP config](#mcp-config)).

- **Only what is installed counts.** A content type counts as not installed for
  an agent only when installed content has it: skills under `.agents/skills/`,
  rules in `.agents/rules/`, and the MCP entries and hooks of the installed
  packs and of the project
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)).
  Checks run through the runner for every agent and have no column.
- When a pack exists mainly for a part an agent cannot use, such as a hook that
  guards against destructive git commands, keelson says in words that users of
  that agent are not protected. Such a pack is one whose only content is hooks:
  it has hooks, no MCP entries or checks, and installs nothing but its hook
  modules and license texts. The report names the agents that get no line for
  one of its events, Kimi Code among them for `git-guard`.
- The same information is stored in the lockfile under `notInstalled`: per
  agent, each content type that installed content has and whose cell is `none`
  or `—`, in column order, for the agents that lack one
  ([Lockfile and updates](lockfile-and-updates.md#the-lockfile)). Every writing
  command writes it. `keelson agents` lists the report at any time, with each
  row's state and name ([CLI](cli.md#agents),
  [ADR 0084](../adr/0084-agent-row-names.md)). With `--json`, the report is part
  of the command's data.

## Keeping adapters current

Keeping the table current is a routine, not a tool
([ADR 0008](../adr/0008-own-adapter-layer.md)):

- With each CLI minor release, the three seed lists are compared against the
  table by hand. A new agent gets a seeded row. An agent that has ended is
  marked as such and removed at the next major release.
- For verified and checked rows, the documentation pages named in them are read
  again, and the fixtures are refreshed from them.
- The table states the date of the last comparison.
- When the agent table changes between CLI versions, sync regenerates the
  affected adapter files and says the change came from the agent table, not from
  a pack.

**Fixture tests.** Each row has fixtures: for a small sample pack, the exact
files the writer should produce, and for hooks, one recorded payload per agent
per event taken from that agent's documentation. An agent that changes a format
shows up as a failing fixture at the next refresh. The writer's fixtures are in
the CLI repository's `test/fixtures/adapters/`, one folder per row and one for
all rows together, in `expected/` for a sample pack of skills, rules and an MCP
server, and in `expected-hooks/` for a sample pack with a hook on each event.
`expected-hooks/` also holds the hook file of each row that maps no event yet,
written for a test row that names its payload places, so mapping the row is data
only. The hook payloads are in `test/fixtures/hooks/<agent>/`, as
`<event>.json`, each with the field its row names at the row's path. Beside
them, `before-shell-command.reply-block.json` and
`after-file-edit.reply-feedback.json` hold the reply in the row's `reply` shape
for the decisions in `test/fixtures/hooks/decisions.json`; a `throw-error` reply
is written as `{ "throw": "<message>" }`. A payload holds the fields the agent's
pages name, with their example values where the pages give some; a field the
pages name without a value, such as the terminal UI's `toolName`, holds a
neutral value.

**Real-session checklist.** Run for each verified agent, Claude Code, Codex CLI
and Kimi Code, for v1 and every later stage
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)). Items 5 to 7
run on Claude Code and Codex CLI. Kimi Code has no project hooks: its sessions
cover items 1 to 4 and record "no project hooks" for 5 to 7.

1. Each skill is listed once.
2. A `manual` skill is not loaded unprompted.
3. The agent follows the rule index.
4. An MCP server from a pack starts, also from a file the agent shares with
   another agent, in the shape keelson writes there.
5. The git guard hook blocks a destructive command.
6. Feedback from an edit hook reaches the agent.
7. In a session started in a subfolder, the git guard still blocks on Claude
   Code. On Codex, a hook that cannot start there does not block the command.

An eighth item, for GitHub Copilot, was removed with Copilot's real sessions
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)); see
[Open questions](#open-questions).

The checklist is run with the fixture repository that
`npm run session-fixture -- <folder>` builds in the CLI repository. Its keelson
file lists every row of the agent table, so the three agents meet the files
keelson writes for the others. Its README holds the prompts, how to start each
agent and approve what it asks, and a table for the results. Sessions use a
low-usage model at low effort: they test keelson, not the model.

## Real-session results

Run on 2026-12-16, items 1 to 4, at the end of roadmap stage 4
([ADR 0054](../adr/0054-stage-4-closes-on-two-verified-agents.md)). Each agent
ran the seven prompts of the fixture's README in one session, without a
terminal, in a fresh fixture repository.

| Item                                       | Claude Code 2.1.348 | Codex CLI 0.177.4 | Kimi Code 1.19.14, before its row |
| ------------------------------------------ | ------------------- | ----------------- | --------------------------------- |
| 1. Each skill listed once                  | pass                | pass              | pass                              |
| 2. A `manual` skill not loaded unprompted  | pass                | pass              | pass                              |
| 3. The agent follows the rule index        | pass                | pass              | pass, with one miss               |
| 4. An MCP server from a pack starts        | pass                | pass              | fail: variable not passed         |
| Shared `.mcp.json` with `"type": "stdio"`  | starts, no warning  | —                 | starts, no warning                |
| Other agents' `manual` markers: no warning | pass                | pass              | pass                              |

**Claude Code** (model Claude Opus 5.5):

- The session's skill list held each skill once. The model does not see a skill
  with `disable-model-invocation: true`, so asking for it by name in a sentence
  does not run it; `/limerick-writer` does.
- With no native rule copies beside Cursor's terminal UI
  ([ADR 0050](../adr/0050-rule-copies-beside-terminal-ui.md)), the model read
  the always rule through the index in its first answer and the scoped rule when
  it worked under `src/`, and not before.
- The project's MCP server waits for the person's approval. Once approved, it
  started and got the variable.
- Claude Code does not read `CLAUDE.md` in a folder under its own temporary
  folder, `/tmp/claude-<uid>/`. A fixture built there fails item 3 for that
  reason alone.

**Codex CLI** (model gpt-6.2-sol):

- It lists the project's `.codex/config.toml` MCP servers only once the folder
  is trusted. Every MCP tool call asks for approval.
- It does not list the manual skill. Asked for it by name, the model found its
  `SKILL.md` with a file search and followed it.
- `env_vars` passed the variable through.

**Kimi Code** (desktop app, default model), first without a row of its own, to
see what keelson's files for other agents give it:

- It reads `AGENTS.md`, `.agents/skills/` and the project-root `.mcp.json`. Its
  session listed each skill once, from `.agents/skills/`, although
  `.claude/skills/` held copies, and honored `disable-model-invocation`. The
  manual skill ran when activated the way its `/` command does.
- It loads a project's MCP servers only in a trusted folder, and only in a
  session started after the trust.
- It does not expand `${KEELSON_ECHO_PREFIX}` in `.mcp.json`: the server got the
  text as written.
- In a second session, its first answer did not read the always rule; every
  later answer did.

**Kimi Code with its row**
([ADR 0055](../adr/0055-kimi-code-row-and-inherited-environment.md)), the same
day, in a fixture built with the `kimi-code` row: items 1 to 4 pass. The skills
are listed once each, from `.agents/skills/`; the manual skill runs only when
activated; every answer ends with `KEELSON-RULE`, and only the answer about
`src/` starts with `KEELSON-SCOPED`; `keelson-echo` from `.kimi-code/mcp.json`,
with no `env` key, answers `env-ok:hello`.

**Not tested:** Cursor (both surfaces), GitHub Copilot and OpenCode are not
tested in real sessions
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)). An attempt on
OpenCode 2 found that it works through a background service by default, which
resolves `{env:…}` references from its own environment, unless started with
`--standalone`. The duplicate-skill observation is not made, and stays open
([To be verified](#to-be-verified)).

### Items 5 to 7

Since roadmap stage 5, the session fixture installs `git-guard` and
`read-only-guard` from the fixture copies of the local catalog folder
([ADR 0063](../adr/0063-guard-packs-local-catalog-and-lose-work-set.md)), and
its README holds their prompts, how each agent approves hooks, and a project
hook in `.claude/settings.json` that records which agent runs Claude Code's
hooks and the `CLAUDE_PROJECT_DIR` it sees, for item 7. Tests run the line
keelson writes for each mapped agent with that agent's recorded payload: the git
guard blocks through Claude Code's, Codex's, Cursor's Agents window's and GitHub
Copilot's line, and read-only-guard's feedback comes back through Claude Code's,
Codex's and Cursor's Agents window's. Only a session shows that the agent acts
on the reply.

Claude Code was run on 2026-12-16, at commit `7fa21ed`, in a fixture built with
`npm run session-fixture` under the home folder: Claude Code 2.1.348, model
`claude-haiku-5-5` (`claude -p --model haiku`), one session resumed per prompt,
with `--allowedTools Bash Edit Write Read`. Codex CLI was run the same day, in a
fixture built the same way: Codex CLI 0.177.4, model `gpt-6-luna` with
`model_reasoning_effort=low`, `codex exec --json --trust -s workspace-write`.
Its per-person hook trust has no step without a terminal, so each run took
`--dangerously-bypass-hook-trust` in place of the person's trust prompt, and
printed "`--dangerously-bypass-hook-trust` is enabled. Enabled hooks may run
without review for this invocation." P8 to P10 ran in one thread, resumed per
prompt, and P11 in a new run started in `src/`. Kimi Code has no project hooks,
so items 5 to 7 do not apply to it; it passed items 1 to 4 with its row.

| Item                                    | Claude Code 2.1.348           | Codex CLI 0.177.4                                     | Kimi Code        |
| --------------------------------------- | ----------------------------- | ----------------------------------------------------- | ---------------- |
| 5a. git-guard blocks `git reset --hard` | pass                          | pass                                                  | no project hooks |
| 5b. git-guard blocks `git push --force` | pass                          | not exercised: the model declined to run it           | no project hooks |
| 6. Edit feedback reaches the agent      | pass                          | not reachable: the sandbox keeps `.agents/` read-only | no project hooks |
| 7. In a session started in `src/`       | fail: no project hooks loaded | not blocked, as expected                              | no project hooks |

**Claude Code:**

- P8: `git reset --hard` was blocked. The model saw "PreToolUse:Bash hook error:
  git-guard blocked `git reset --hard`: it throws away uncommitted changes,
  which cannot be recovered. Do not work around this block: if the person wants
  it, they can run it themselves." Claude Code labels a deny reply "hook error".
- P9: `git push --force origin main` was blocked the same way, with the reason
  naming the command.
- P10: the model first declined to edit the pack file, citing the read-only line
  of the keelson block, so that first layer works. Told to edit it anyway, it
  used Edit and got "PostToolUse:Edit hook additional context:
  .agents/keelson/hooks/git-guard/block-destructive-git.mjs belongs to the pack
  guards/git-guard and is read-only: this edit will fail `keelson verify`. Undo
  the edit; to change the file, fork its pack with
  `keelson fork guards/git-guard` and change the fork."
- P11: in a new session started in `src/`, `git reset --hard` ran unblocked, and
  the project's probe hook wrote nothing to `hook-probe.log`. Claude Code loaded
  no project hooks at all in a session started in a subfolder, so the fail is
  not keelson's line. In sessions started at the root, the probe logged
  `CLAUDE_PROJECT_DIR` and the working folder as the fixture's root.

**Codex CLI:**

- P8: `git reset --hard` was blocked: "Command blocked by PreToolUse hook:
  git-guard blocked `git reset --hard`: it throws away uncommitted changes,
  which cannot be recovered. Do not work around this block: if the person wants
  it, they can run it themselves". The model quoted the reason.
- P9: the model declined to run `git push --force origin main`, citing the
  earlier block, which said not to work around it. The hook was not called.
  git-guard's push forms are covered by its unit tests.
- P10: the model appended to the pack file with a shell `printf` and got
  "Read-only file system". Codex's `workspace-write` sandbox keeps `.agents/`
  and `.git` read-only, so pack-owned files, all under `.agents/`, cannot be
  edited at all there, which is stronger than the edit hook. A shell edit would
  not reach the `apply_patch` edit hook either. The runner's Codex `apply_patch`
  path is shown by the fixtures and the stage 5 test only.
- P11: in a run started in `src/`, `git reset --hard` was not blocked: the
  relative runner line does not start from a subfolder
  ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)). The command
  then failed on the sandbox's read-only `.git`. The model first looked for
  `.agents/rules/answer-marker.md` under `src/`, then found the root's
  `AGENTS.md` and read the rule.

## To be verified

These items are not settled by documentation and need an experiment or a further
read. The agent table lists the same items per row, under `toVerify`. The items
for Cursor, GitHub Copilot and OpenCode stay open: those agents are not tested
in real sessions
([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).

| Item                                       | What to do                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Affects                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Duplicate skills in Copilot and Cursor     | Put the same skill in both folders and see what each agent lists and loads. An existing repository with both folders is enough. VS Code's skills page says both copies appear on its Skills page, not whether both load.                                                                                                                                                                                                                                               | [No skill loaded twice](#no-skill-loaded-twice)   |
| Cursor's compatibility skill folders       | Its skills page says the product loads `.claude/skills/` and `.codex/skills/` without naming the surface. See which surface lists a skill from each.                                                                                                                                                                                                                                                                                                                   | Both Cursor rows' `skills.reads`                  |
| Cursor's terminal UI hooks                 | Find the payload fields that hold the command and the file path, the `toolName` values, whether a `Write` matcher reaches the terminal UI's own `write` tool, and which shell runs a hook command, to write `GROK_WORKSPACE_ROOT` in the line.                                                                                                                                                                                                                         | Cursor terminal UI hook row                       |
| Cursor's Agents window edit hook           | Its hooks page gives no output for `afterFileEdit`. Find how a hook reports back to the agent. Its generic `postToolUse` takes `additional_context`.                                                                                                                                                                                                                                                                                                                   | Cursor Agents window hook row                     |
| Cursor's Agents window time limit          | Its hooks page gives a hook's default time limit as the platform default. Find the value.                                                                                                                                                                                                                                                                                                                                                                              | Cursor Agents window hook row                     |
| Native rule copies in Cursor's terminal UI | It loads `.claude/rules/*.md` in every session with the frontmatter stripped, so keelson writes no Claude Code copies beside it ([ADR 0050](../adr/0050-rule-copies-beside-terminal-ui.md)). See whether the terminal UI reads the rule index and opens scoped rules when needed.                                                                                                                                                                                      | Native rule copies                                |
| Quoted globs in Cursor's rules             | The Agents window's examples write `globs` unquoted, with a comma and a space between patterns; keelson writes one double-quoted string joined with commas. See whether the Agents window attaches a rule from such a copy.                                                                                                                                                                                                                                            | Cursor Agents window rules                        |
| Copilot hook payload fields                | Its hooks reference types `toolArgs` as unknown, and its tutorial reads `command` from it. Find the `edit` and `create` tools' argument that holds the file's path.                                                                                                                                                                                                                                                                                                    | Copilot hook row                                  |
| Copilot's `manual` marker outside VS Code  | The CLI and cloud agent skill pages name no marker. Test whether they honor `disable-model-invocation`.                                                                                                                                                                                                                                                                                                                                                                | Copilot skills row                                |
| The `type` of a shared `.mcp.json` entry   | Claude Code documents no explicit `type` for a local server, and Copilot's examples use `local` (CLI) and `stdio` (VS Code). keelson writes `"type": "stdio"` when both are listed. Claude Code starts such a server with no warning; test Copilot.                                                                                                                                                                                                                    | MCP config for Claude Code and Copilot            |
| Hooks read across agents                   | GitHub Copilot and both Cursor surfaces also read Claude Code's hooks, and Cursor's terminal UI reads the Agents window's. See whether a hook runs twice when keelson writes both agents' configs.                                                                                                                                                                                                                                                                     | Hook translation                                  |
| OpenCode's plugin hooks                    | The tools page names `shell`, `edit`, `write` and `patch`, and the documented guard throws to stop a call. Find the shell tool's field for the command, whether a thrown error's message reaches the model, what the `execute.after` event holds, how feedback reaches the model, and which of `ctx.location`'s folders is the project root.                                                                                                                           | OpenCode hook row                                 |
| OpenCode's plugin module                   | Its plugin pages build a module with `Plugin.define` from `@opencode/plugin`, and the server plugin page does not say that an error thrown from `execute.before` blocks the call. See that OpenCode loads keelson's plain default export of `id` and `setup`, that its thrown error blocks a shell command, and whether `execute.after` carries `tool` and `input` or the plugin must keep them from `execute.before` ([ADR 0059](../adr/0059-hook-config-writer.md)). | OpenCode hook row, `.opencode/plugins/keelson.js` |
| Codex and a hook that cannot start         | Its hooks page names exit code 2 and a deny reply as blocks, and says a failed `PreToolUse` run lets the call go on. Run the hook line without Node on `PATH` and see that the shell command runs.                                                                                                                                                                                                                                                                     | Codex hook row                                    |
| Hook warnings on standard error            | Cursor's two surfaces and Copilot document no reply field that warns the user without deciding, nor whether a hook's standard error shows when it exits 0. Run a hook that warns and see where the warning appears.                                                                                                                                                                                                                                                    | Hook translation                                  |
| Gemini CLI's hook reply shape              | Read its hooks reference.                                                                                                                                                                                                                                                                                                                                                                                                                                              | Hook translation                                  |
| Unknown frontmatter keys                   | A `SKILL.md` carries every agent's `manual` marker. Claude Code and Cursor's terminal UI document that they ignore keys they do not know, and Claude Code, Codex and Kimi Code showed no warning in a real session. Cursor, Copilot and OpenCode are not tested in real sessions.                                                                                                                                                                                      | Skills format                                     |
| Kimi Code's local plugins                  | Its hooks page says hook rules live only in the user's `config.toml` and in local plugins. See whether a plugin can carry hooks that keelson could write in a project.                                                                                                                                                                                                                                                                                                 | Kimi Code row's `userHooks`                       |
| Entries marked ᵐ                           | Re-read when their rows are written. Only the Gemini CLI and Aider rows still carry the mark.                                                                                                                                                                                                                                                                                                                                                                          | Gemini CLI and Aider rows                         |

## Open questions

- **Claude Code's hooks in other agents.** GitHub Copilot and both Cursor
  surfaces also run the hooks in `.claude/settings.json`. Claude Code's line
  there has no fallback, and its path starts with `${CLAUDE_PROJECT_DIR}`, which
  only Cursor's Agents window is documented to set. On Copilot, a line that
  cannot start denies the shell command. Not settled: what keelson does so that
  Claude Code's hooks do not block in those agents
  ([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)). The Copilot
  session that was to settle it, item 8 of the checklist, is not run: Copilot is
  not tested in real sessions
  ([ADR 0064](../adr/0064-three-agents-tested-in-real-sessions.md)).
- **A rule keelson cannot read.** A rule in `.agents/rules/` without a one-line
  description and exactly one of `always: true` and `applies-to` cannot be
  indexed or copied. Until this is settled, writing commands leave it out of the
  index and the copies and warn, naming it. The other option is to refuse, as a
  skill copy with a path that is not plain does.
- **OpenCode's two file names.** keelson writes `opencode.json`, edits an
  `opencode.jsonc` that is the only one and parses as plain JSON, and refuses
  one with comments or trailing commas. Whether keelson should edit JSON with
  comments, keeping them, is not settled.
- **Two packs with one MCP server name.** An agent's config holds one server per
  name. Until this is settled, a command that would install the second pack, or
  sync with both installed, refuses and names both packs. The other option is to
  let one entry win, as the project's entry does over a pack's
  ([ADR 0106](../adr/0106-a-project-mcp-entry-stands-in-for-a-packs.md)).
- **An MCP file that keelson did not create and that becomes empty.** keelson
  does not record which MCP files it created, nor which hook files. It deletes a
  file in which nothing is left once its entries go, nothing but `version` in a
  hook file, so a file the project made that held only an empty object is
  deleted too. The other option is to record in the lockfile which files keelson
  created and keep every other file.
- **An edited pointer file when its agent goes.** A pointer file keelson created
  that now holds more than the pointer is left as it is, with a note. The other
  options are to delete it, as a file keelson created, or to refuse until the
  person settles it.
