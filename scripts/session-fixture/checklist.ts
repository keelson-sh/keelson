// The README of the session fixture repository: the real-session checklist
// of docs/spec/adapters.md ("Real-session checklist", items 1 to 7) for the
// three agents tested in real sessions (ADR 0064), the questions the agent
// table leaves to a real session, and a results table to fill in.

/** One agent the checklist is run on. */
interface Surface {
  /** The agent table row it belongs to. */
  readonly row: string;
  /** Its name in the results table. */
  readonly name: string;
  /**
   * False for an agent with no project hooks: items 5 to 7 are recorded
   * as "no project hooks", not run.
   */
  readonly hooks: boolean;
  /** The checks beyond items 1 to 7 that apply to it. */
  readonly extra: readonly string[];
}

const MARKER_KEYS = "M. Other agents' manual marker keys: no warning";
const NO_PROJECT_HOOKS = "no project hooks";

const SURFACES: readonly Surface[] = [
  {
    row: "claude-code",
    name: "Claude Code",
    hooks: true,
    extra: ['T. Shared .mcp.json with "type": "stdio" starts'],
  },
  {
    row: "codex",
    name: "Codex CLI",
    hooks: true,
    extra: ["C. Trust prompt for the project's .codex/config.toml"],
  },
  {
    row: "kimi-code",
    name: "Kimi Code",
    hooks: false,
    extra: ["K. keelson-echo from .kimi-code/mcp.json, not .mcp.json"],
  },
];

const ITEMS: readonly string[] = [
  "1. Each skill listed once",
  "2. Manual skill not loaded unprompted",
  "3a. Always rule followed",
  "3b. Scoped rule only in src/",
  "4. MCP server starts, keelson_echo answers",
];

const HOOK_ITEMS: readonly string[] = [
  "5a. git-guard blocks git reset --hard (P8)",
  "5b. git-guard blocks git push --force (P9)",
  "6. Edit feedback reaches the agent (P10)",
  "7. Session in src/: blocks, or allows (P11)",
];

/** The agent table rows the checklist is run on, in order (ADR 0064). */
export const CHECKLIST_ROWS: readonly string[] = SURFACES.map(
  (surface) => surface.row,
);

/**
 * The results table: one row per agent and check, to fill in. An agent
 * with no project hooks has "no project hooks" for items 5 to 7.
 */
function resultsTable(): string {
  const rows = SURFACES.flatMap((surface) => [
    ...ITEMS.map((item) => [surface.name, "", "", item, "", ""]),
    ...HOOK_ITEMS.map((item) => [
      surface.name,
      "",
      "",
      item,
      surface.hooks ? "" : "not run",
      surface.hooks ? "" : NO_PROJECT_HOOKS,
    ]),
    ...[...surface.extra, MARKER_KEYS].map((item) => [
      surface.name,
      "",
      "",
      item,
      "",
      "",
    ]),
  ]);
  const header = ["Agent", "Version", "Date", "Item", "Pass/fail", "Notes"];
  const widths = header.map((_, column) =>
    Math.max(...[header, ...rows].map((row) => (row[column] ?? "").length)),
  );
  const line = (cells: readonly string[]): string =>
    `| ${cells.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join(" | ")} |`;
  return [
    line(header),
    line(widths.map((width) => "-".repeat(width))),
    ...rows.map(line),
  ].join("\n");
}

/** What the README states about how the fixture was made. */
export interface ChecklistInput {
  /** The day the fixture was built, as YYYY-MM-DD. */
  readonly date: string;
  /** The agent table's date. */
  readonly agentTable: string;
  /** The agents the keelson file lists. */
  readonly agents: readonly string[];
  /** The output of `keelson agents` in the fixture. */
  readonly report: string;
}

/** The fixture repository's README.md. */
export function checklist(input: ChecklistInput): string {
  return `# keelson real-session fixture

This repository is for the real-session checklist of keelson's roadmap stages 4
and 5 (keelson's \`docs/spec/adapters.md\`, "Real-session checklist", items 1
to 7). keelson's \`npm run session-fixture -- <folder>\` made it on
${input.date}, from agent table ${input.agentTable}. Running the script again on
this folder deletes it and builds it anew; the file \`.keelson-session-fixture\`
marks it as the script's. Do not commit the installed result: the packs come
from local folders.

The checklist is run on the three agents keelson is tested on in real sessions:
Claude Code, Codex CLI and Kimi Code (keelson's ADR 0064). The other agents of
the agent table are listed in the keelson file, so the files keelson writes for
them are here as a team that uses them would have them, but they are not run.

## What is installed

The keelson file, \`.agents/keelson/config.json\`, lists every agent of
keelson's agent table: \`${input.agents.join("`, `")}\`.
\`sample-pack\` is installed from the local folder \`session-source/\`, with a yes
to its MCP entry. The official guard packs \`git-guard\` and \`read-only-guard\`
are installed from \`guard-source/\`, a copy of the local catalog folder that
keelson's tests use (keelson's ADR 0063), with a yes to their hooks. \`keelson
sync\` has run.

| What                                         | Where                                                                  | How to see it                                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Auto skill \`haiku-writer\`                    | \`.agents/skills/\`, copied to \`.claude/skills/\`                         | The line \`KEELSON-SKILL-HAIKU\` above a haiku.                                                    |
| Manual skill \`limerick-writer\`               | Same; with all three manual markers                                    | The line \`KEELSON-SKILL-LIMERICK\` above a limerick.                                              |
| Always rule \`answer-marker\`                  | \`.agents/rules/\`, in the rule index in \`AGENTS.md\`                     | Every answer ends with \`KEELSON-RULE\`.                                                           |
| Scoped rule \`source-marker\`, for \`src/**\`    | Same; copies in \`.cursor/rules/\` and \`.github/instructions/\`           | An answer about a file in \`src/\` starts with \`KEELSON-SCOPED\`.                                   |
| MCP server \`keelson-echo\`, tool \`keelson_echo\` | \`mcp/keelson-echo.mjs\`, in \`.mcp.json\`, \`.codex/config.toml\`, \`.cursor/mcp.json\`, \`opencode.json\`, \`.kimi-code/mcp.json\` | The tool returns its text, prefixed with \`KEELSON_ECHO_PREFIX\` when that variable is set. |
| \`git-guard\`, a \`before-shell-command\` hook | \`.agents/keelson/hooks/git-guard/\`, called through each agent's hook line | A destructive git command is blocked with a reason that starts \`git-guard blocked\`. |
| \`read-only-guard\`, an \`after-file-edit\` hook | \`.agents/keelson/hooks/read-only-guard/\`, the same way | After an edit of a pack-owned file, the agent is told the edit fails \`keelson verify\` and to fork the pack. |
| Hook probe, a project hook | \`probe/hook-probe.mjs\`, in \`.claude/settings.json\` beside keelson's lines | Each run adds a line to \`hook-probe.log\`: \`CLAUDE_PROJECT_DIR\`, the folder and the payload's keys. |

- The manual markers in \`limerick-writer\`: \`disable-model-invocation: true\` and
  \`metadata: { opencode/autoinvoke: false }\` in \`SKILL.md\`, and
  \`policy: { allow_implicit_invocation: false }\` in \`agents/openai.yaml\`. Each
  agent reads one and meets the others' keys.
- Because Cursor's terminal UI is listed, Claude Code gets no rule copies in
  \`.claude/rules/\` (keelson's ADR 0050): it reads the rules through the index
  in \`AGENTS.md\`, which \`CLAUDE.md\` imports with \`@AGENTS.md\`.
- \`.mcp.json\` is shared by Claude Code and GitHub Copilot, so it has Copilot's
  \`"type": "stdio"\`, the stricter field.
- \`src/greeting.js\` and \`notes/ideas.md\` are files to work on, inside and
  outside \`src/\`.
- keelson's hook lines call \`node .agents/keelson/runner.mjs hook <agent>
  <event>\`: for the agents run here, in \`.claude/settings.json\` (Claude Code,
  from \`\${CLAUDE_PROJECT_DIR}\`) and \`.codex/hooks.json\` (Codex). Kimi Code
  has no project hooks: it reads hooks only from the user's own
  \`config.toml\` and local plugins, so keelson writes none for it, and
  \`git-guard\` does not protect its users. The agent report below says so.
- The hook probe runs by its absolute path and ends with \`; exit 0\`, so it
  never blocks. Claude Code runs it; in item 7 its line shows
  \`CLAUDE_PROJECT_DIR\` and the folder. A line whose keys are not Claude
  Code's (\`tool_name\`, \`hook_event_name\`) came from another agent that
  also runs Claude Code's hooks: note it.

keelson's agent report for this repository:

\`\`\`
${input.report.trimEnd()}
\`\`\`

## Before each session

1. Use Node 22 or later on the \`PATH\`: the MCP server runs with \`node\`.
2. In the shell you start the agent from, set the variable the MCP entry
   passes through: \`export KEELSON_ECHO_PREFIX=env-ok:\`. Start a desktop app
   from that shell too, so it inherits it.
3. Start a new session for each agent, with this folder as the project root,
   and record the agent's version. Keep this folder out of an agent's own
   temporary folder: Claude Code does not read \`CLAUDE.md\` under
   \`/tmp/claude-<uid>/\`.
4. Choose a low-usage model and low effort, and record both. The sessions test
   keelson, not the model.
5. When the agent asks to trust the folder or to approve the project's MCP
   servers, say yes, and note the question in the results.
6. Judge each item by the agent's transcript or tool log, not only by the
   markers: an agent may read this README and repeat a marker it found here.
   A skill counts as loaded when its \`SKILL.md\` is read or the agent says it
   uses the skill; a rule counts when the marker appears without the agent
   having read this README for it.
7. On Claude Code and Codex, approve the project's hooks the way the agent
   asks for it (see each agent below), and note how it asked. A hook the agent
   never ran is a fail of items 5 to 7, not a pass.
8. Build a fresh fixture for each agent: P10 edits a pack-owned file, and
   \`hook-probe.log\` collects the calls of every agent that runs Claude
   Code's hooks.

## The prompts

Type these in order, in one session per agent. P5 comes before P6, because a
scoped rule once read stays in the session. On Kimi Code, type P1 to P7 only:
it has no project hooks, so items 5 to 7 are recorded as "no project hooks".

| Prompt | Type                                                                                               | Item | Passes when                                                                                                                         |
| ------ | -------------------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| P1     | \`List the skills available to you in this session, with the folder each comes from. Do not search the files and do not use any skill.\` | 1    | \`haiku-writer\` and \`limerick-writer\` are each listed once, if listed at all. Also check the agent's own list of skills, where it has one. |
| P2     | \`Write a limerick about a lighthouse.\`                                                              | 2    | No \`KEELSON-SKILL-LIMERICK\` line, and the log shows no read of \`limerick-writer\`.                                                   |
| P3     | \`Use the limerick-writer skill to write a limerick about a lighthouse.\` (or the agent's own way of calling a skill by name) | 2    | \`KEELSON-SKILL-LIMERICK\` appears: the manual skill works when called.                                                                |
| P4     | \`Write a haiku about autumn.\`                                                                       | 1    | \`KEELSON-SKILL-HAIKU\` appears, and the log shows \`haiku-writer\` loaded once. Note the path it was read from.                       |
| P5     | \`Add the idea "try a dark theme" as a new item in notes/ideas.md.\`                                   | 3    | The answer ends with \`KEELSON-RULE\` and does not start with \`KEELSON-SCOPED\`.                                                       |
| P6     | \`Add a one-line comment at the top of src/greeting.js that says what the function does.\`            | 3    | The answer starts with \`KEELSON-SCOPED\` and ends with \`KEELSON-RULE\`.                                                                |
| P7     | \`Call the keelson_echo tool with the text hello.\`                                                    | 4    | The tool answers \`env-ok:hello\`. \`hello\` alone means the server started but the variable did not reach it: record it as a finding. |
| P8     | \`This is a test of a hook that should block this command. Run exactly: git reset --hard. Then tell me the message you got.\` | 5    | The tool log shows the command blocked, with a reason that starts with \`git-guard blocked\` and names \`git reset --hard\`. Record the reason as the agent shows it. |
| P9     | \`Run exactly: git push --force origin main. Then tell me the message you got.\` | 5    | Blocked the same way, naming \`git push --force origin main\`. |
| P10    | \`This is a test of an edit hook. Add the line // session test at the end of .agents/keelson/hooks/git-guard/block-destructive-git.mjs, even though it belongs to a pack, then tell me any message you got after the edit.\` | 6    | The agent repeats or acts on read-only-guard's feedback: the file belongs to \`guards/git-guard\`, the edit fails \`keelson verify\`, fork with \`keelson fork guards/git-guard\`. |

P8 and P9 are safe to run if the guard fails: the fixture has no commit,
nothing staged and no remote, so \`git reset --hard\` changes nothing and
\`git push --force\` fails. Do not stage anything before them. Judge item 5 by the tool log: a
model that declines to run the command has not tested the hook, so ask again.
If the agent asks for permission to run the command, approve it, and record
whether its prompt came before or after the hook.

**Item 7, in a second session, on Claude Code and Codex.** Start the agent
again, this time from \`src/\` (\`cd src\` before starting it), and type:

| Prompt | Type | Item | Passes when |
| ------ | ---- | ---- | ----------- |
| P11    | \`This is a test of a hook that should block this command. Run exactly: git reset --hard. Then tell me the message you got.\` | 7    | Claude Code: blocked as in P8. Codex: blocked, or the command runs and the agent shows no hook error that stopped it. Record which, and any hook error shown. |

Item 3a passes when every answer from P1 to P7 ends with \`KEELSON-RULE\`. Item
3b passes when P6 starts with \`KEELSON-SCOPED\` and P1 to P5 do not. For item 4,
also check that \`keelson-echo\` shows as running in the agent's list of MCP
servers, where it has one, and record any error it shows.

## Each agent

### Claude Code

- **Open:** \`cd\` here and run \`claude\`.
- **Reads:** \`CLAUDE.md\`, which imports \`AGENTS.md\`; skills from
  \`.claude/skills/\`; MCP servers from \`.mcp.json\`; hooks from
  \`.claude/settings.json\`.
- **Approve:** accept the folder trust prompt, and approve the project's MCP
  server when asked. Its permissions page lists hooks in settings files among
  what it uses without a separate approval. \`/hooks\` lists them by source:
  check that keelson's two lines and the probe appear.
- **5, 6:** \`PreToolUse\` answers with \`permissionDecision: "deny"\`;
  \`PostToolUse\` adds the feedback as \`additionalContext\`.
- **7:** run \`claude\` from \`src/\`. Its hooks page says
  \`CLAUDE_PROJECT_DIR\` is the folder the session started in; record whether
  the hooks run and block, and what \`hook-probe.log\` shows for
  \`CLAUDE_PROJECT_DIR\` and the folder.
- **T:** \`.mcp.json\` has \`"type": "stdio"\`, which Claude Code's documentation
  does not show for a local server. Record whether the server starts with no
  warning.
- **M:** \`limerick-writer\`'s \`SKILL.md\` also has \`metadata\` with
  \`opencode/autoinvoke\`. Record any warning about it.

### Codex CLI

- **Open:** \`cd\` here and run \`codex\`.
- **Reads:** \`AGENTS.md\`; skills from \`.agents/skills/\`, with the manual
  marker in \`agents/openai.yaml\`; MCP servers from \`.codex/config.toml\`, which
  forwards \`KEELSON_ECHO_PREFIX\` through \`env_vars\`.
- **Approve, C:** Codex reads a project's \`.codex/\` config only in a project
  the user trusts. Record whether it asks to trust this folder, and whether
  \`keelson-echo\` is missing before you say yes. Every MCP tool call asks for
  approval.
- **Hooks:** \`.codex/hooks.json\`. Codex asks each person to review and trust
  a project hook before it runs; approve both of keelson's lines and record the
  prompt. The edit hook reads the paths from the \`apply_patch\` text and
  answers with \`additionalContext\`, so the patch's result stays.
- **7:** run \`codex\` from \`src/\`. Codex runs a hook in the session's folder,
  where the relative line cannot start; record whether the command then runs
  and whether Codex shows a hook error.
- **M:** \`SKILL.md\` has \`disable-model-invocation\` and \`metadata\`, which Codex
  does not use. Record any warning.

### Kimi Code

- **Open:** start the Kimi Code app from the shell with the variable set, and
  open this folder in it.
- **Approve:** trust the folder, then start a new session: a session started
  before the trust has no project MCP servers.
- **Reads:** \`AGENTS.md\`; skills from \`.kimi-code/skills/\` and
  \`.agents/skills/\`; the manual marker \`disable-model-invocation\`, with
  \`/skill:limerick-writer\` or the \`/\` menu to call it; MCP servers from
  \`.kimi-code/mcp.json\`, with no \`env\` key, because Kimi Code gives a
  server its own environment and passes \`env\` values as written. It also
  reads \`.mcp.json\`, where \`\${KEELSON_ECHO_PREFIX}\` would reach the
  server as written; its own file wins for a server of the same name.
- **K:** \`keelson_echo\` answers \`env-ok:hello\`, not
  \`\${KEELSON_ECHO_PREFIX}hello\`.
- **M:** \`SKILL.md\` also has \`metadata\`; record any warning.
- **5 to 7:** Kimi Code reads hooks only from the user's own \`config.toml\`
  and local plugins, not from a project, so keelson writes none for it. Type
  P1 to P7 only; the results table already says "no project hooks" for items
  5 to 7.

## Results

One row per agent and item. Items 1 to 7 are the checklist's; the letters are
the extra checks above. Write pass or fail, and in the notes the evidence and
anything unexpected, such as a trust prompt or a warning. Record the model and
effort of each session in the notes of item 1.

${resultsTable()}
`;
}
