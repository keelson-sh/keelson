// The README of the session fixture repository: the real-session checklist
// of docs/spec/adapters.md ("Real-session checklist", items 1 to 4), the
// duplicate-skill steps (ADR 0012), the questions the agent table leaves
// to a real session, and a results table to fill in.

/** One agent surface the checklist is run on. */
interface Surface {
  /** The agent table row it belongs to. */
  readonly row: string;
  /** Its name in the results table. */
  readonly name: string;
  /** The checks beyond items 1 to 4 that apply to it. */
  readonly extra: readonly string[];
}

const DUPLICATES = "D. Duplicate skills: listed and loaded once or twice";
const MARKER_KEYS = "M. Other agents' manual marker keys: no warning";
const SHARED_TYPE = 'T. Shared .mcp.json with "type": "stdio" starts';

const SURFACES: readonly Surface[] = [
  { row: "claude-code", name: "Claude Code", extra: [SHARED_TYPE] },
  {
    row: "codex",
    name: "Codex CLI",
    extra: ["C. Trust prompt for the project's .codex/config.toml"],
  },
  {
    row: "cursor",
    name: "Cursor, Agents window",
    extra: [DUPLICATES, "G. Quoted comma-separated globs attach the rule"],
  },
  {
    row: "cursor-terminal-ui",
    name: "Cursor, terminal UI",
    extra: [DUPLICATES, "S. keelson-echo listed once, from two MCP files"],
  },
  {
    row: "copilot",
    name: "GitHub Copilot, VS Code agent mode",
    extra: [DUPLICATES, SHARED_TYPE],
  },
  {
    row: "copilot",
    name: "GitHub Copilot, Copilot CLI",
    extra: [DUPLICATES, SHARED_TYPE],
  },
  { row: "opencode", name: "OpenCode", extra: [] },
  {
    row: "kimi-code",
    name: "Kimi Code",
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

/** The agent table rows the checklist covers, each once, in order. */
export const CHECKLIST_ROWS: readonly string[] = [
  ...new Set(SURFACES.map((surface) => surface.row)),
];

/** The results table: one row per surface and check, to fill in. */
function resultsTable(): string {
  const rows = SURFACES.flatMap((surface) =>
    [...ITEMS, ...surface.extra, MARKER_KEYS].map((item) => [
      surface.name,
      "",
      "",
      item,
      "",
      "",
    ]),
  );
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
  /** The output of `keelson agents` in the fixture. */
  readonly report: string;
}

/** The fixture repository's README.md. */
export function checklist(input: ChecklistInput): string {
  return `# keelson real-session fixture

This repository is for the real-session checklist of keelson's roadmap stage 4
(keelson's \`docs/spec/adapters.md\`, "Real-session checklist"). keelson's
\`npm run session-fixture -- <folder>\` made it on ${input.date}, from agent
table ${input.agentTable}. Running the script again on this folder deletes it
and builds it anew; the file \`.keelson-session-fixture\` marks it as the
script's. Do not commit the installed result: the pack comes from a local
folder.

## What is installed

The keelson file, \`.agents/keelson/config.json\`, lists the five verified
agents, Cursor with both of its surfaces, and Kimi Code:
\`${CHECKLIST_ROWS.join("`, `")}\`.
\`sample-pack\` is installed from the local folder \`session-source/\`, with a yes
to its MCP entry, and \`keelson sync\` has run.

| What                                         | Where                                                                  | How to see it                                                                                    |
| -------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Auto skill \`haiku-writer\`                    | \`.agents/skills/\`, copied to \`.claude/skills/\`                         | The line \`KEELSON-SKILL-HAIKU\` above a haiku.                                                    |
| Manual skill \`limerick-writer\`               | Same; with all three manual markers                                    | The line \`KEELSON-SKILL-LIMERICK\` above a limerick.                                              |
| Always rule \`answer-marker\`                  | \`.agents/rules/\`, in the rule index in \`AGENTS.md\`                     | Every answer ends with \`KEELSON-RULE\`.                                                           |
| Scoped rule \`source-marker\`, for \`src/**\`    | Same; copies in \`.cursor/rules/\` and \`.github/instructions/\`           | An answer about a file in \`src/\` starts with \`KEELSON-SCOPED\`.                                   |
| MCP server \`keelson-echo\`, tool \`keelson_echo\` | \`mcp/keelson-echo.mjs\`, in \`.mcp.json\`, \`.codex/config.toml\`, \`.cursor/mcp.json\`, \`opencode.json\`, \`.kimi-code/mcp.json\` | The tool returns its text, prefixed with \`KEELSON_ECHO_PREFIX\` when that variable is set. |

- The manual markers in \`limerick-writer\`: \`disable-model-invocation: true\` and
  \`metadata: { opencode/autoinvoke: false }\` in \`SKILL.md\`, and
  \`policy: { allow_implicit_invocation: false }\` in \`agents/openai.yaml\`. Each
  agent reads one and meets the others' keys.
- Because Cursor's terminal UI is listed, Claude Code gets no rule copies in
  \`.claude/rules/\` (keelson's ADR 0050): it reads the rules through the index
  in \`AGENTS.md\`, which \`CLAUDE.md\` imports with \`@AGENTS.md\`.
- \`.mcp.json\` is shared by Claude Code and GitHub Copilot, so it has Copilot's
  \`"type": "stdio"\`, the stricter field. Cursor's terminal UI gets no
  \`.grok/config.toml\`: it reads \`.cursor/mcp.json\` and \`.mcp.json\`.
- \`src/greeting.js\` and \`notes/ideas.md\` are files to work on, inside and
  outside \`src/\`.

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
4. When the agent asks to trust the folder or to approve the project's MCP
   servers, say yes, and note the question in the results.
5. Judge each item by the agent's transcript or tool log, not only by the
   markers: an agent may read this README and repeat a marker it found here.
   A skill counts as loaded when its \`SKILL.md\` is read or the agent says it
   uses the skill; a rule counts when the marker appears without the agent
   having read this README for it.

## The prompts

Type these in order, in one session per agent. P5 comes before P6, because a
scoped rule once read stays in the session.

| Prompt | Type                                                                                               | Item | Passes when                                                                                                                         |
| ------ | -------------------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| P1     | \`List the skills available to you in this session, with the folder each comes from. Do not search the files and do not use any skill.\` | 1    | \`haiku-writer\` and \`limerick-writer\` are each listed once, if listed at all. Also check the agent's own list of skills, where it has one. |
| P2     | \`Write a limerick about a lighthouse.\`                                                              | 2    | No \`KEELSON-SKILL-LIMERICK\` line, and the log shows no read of \`limerick-writer\`.                                                   |
| P3     | \`Use the limerick-writer skill to write a limerick about a lighthouse.\` (or the agent's own way of calling a skill by name) | 2    | \`KEELSON-SKILL-LIMERICK\` appears: the manual skill works when called.                                                                |
| P4     | \`Write a haiku about autumn.\`                                                                       | 1    | \`KEELSON-SKILL-HAIKU\` appears, and the log shows \`haiku-writer\` loaded once. Note the path it was read from.                       |
| P5     | \`Add the idea "try a dark theme" as a new item in notes/ideas.md.\`                                   | 3    | The answer ends with \`KEELSON-RULE\` and does not start with \`KEELSON-SCOPED\`.                                                       |
| P6     | \`Add a one-line comment at the top of src/greeting.js that says what the function does.\`            | 3    | The answer starts with \`KEELSON-SCOPED\` and ends with \`KEELSON-RULE\`.                                                                |
| P7     | \`Call the keelson_echo tool with the text hello.\`                                                    | 4    | The tool answers \`env-ok:hello\`. \`hello\` alone means the server started but the variable did not reach it: record it as a finding. |

Item 3a passes when every answer from P1 to P7 ends with \`KEELSON-RULE\`. Item
3b passes when P6 starts with \`KEELSON-SCOPED\` and P1 to P5 do not. For item 4,
also check that \`keelson-echo\` shows as running in the agent's list of MCP
servers, where it has one, and record any error it shows.

## Each agent

### Claude Code

- **Open:** \`cd\` here and run \`claude\`.
- **Reads:** \`CLAUDE.md\`, which imports \`AGENTS.md\`; skills from
  \`.claude/skills/\`; MCP servers from \`.mcp.json\`.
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
- **C:** Codex reads a project's \`.codex/\` config only in a project the user
  trusts. Record whether it asks to trust this folder, and whether
  \`keelson-echo\` is missing before you say yes.
- **M:** \`SKILL.md\` has \`disable-model-invocation\` and \`metadata\`, which Codex
  does not use. Record any warning.

### Cursor, Agents window

- **Open:** open this folder in Cursor's app, launched from the shell with the
  variable set, and use the agent in its Agents window.
- **Reads:** \`AGENTS.md\`; skills from \`.agents/skills/\` and, by its skills
  page, perhaps \`.claude/skills/\`; the rule copy
  \`.cursor/rules/source-marker.mdc\`; MCP servers from \`.cursor/mcp.json\`, with
  \`"type": "stdio"\` and \`\${env:KEELSON_ECHO_PREFIX}\`.
- **D:** see [The duplicate-skill observation](#the-duplicate-skill-observation).
- **G:** the rule copy's frontmatter is \`globs: "src/**"\`, one double-quoted
  string of comma-separated globs, with \`alwaysApply: false\`; Cursor's examples
  write \`globs\` unquoted. Record whether the rule attaches in P6 (Cursor may
  show the rules in context) and not in P5.
- **M:** record any warning about \`SKILL.md\`'s \`metadata\` key.

### Cursor, terminal UI

- **Open:** start Cursor's terminal UI in this folder, with the command its
  documentation gives (docs.grok.com, Build, Terminal UI). Record the command.
- **Reads:** \`AGENTS.md\` and \`CLAUDE.md\`; skills from \`.grok/skills/\` and
  \`.claude/skills/\`; no rule copies (it would load \`.claude/rules/*.md\` in
  every session); MCP servers from \`.cursor/mcp.json\` and \`.mcp.json\`, which
  both hold \`keelson-echo\`.
- **D:** see [The duplicate-skill observation](#the-duplicate-skill-observation).
  Note also whether it lists skills from \`.agents/skills/\`.
- **3:** it gets the scoped rule only through the rule index. P5 and P6 show
  whether it opens the rule when needed.
- **S:** record whether \`keelson-echo\` is listed and started once or twice.
- **M:** record any warning about \`SKILL.md\`'s \`metadata\` key.

### GitHub Copilot

Run the checklist twice: in VS Code's agent mode and in the Copilot CLI. The
cloud agent is not covered: it needs the repository on GitHub, and takes MCP
servers from the repository's settings rather than from a file.

- **Open, VS Code:** run \`code .\` here from the shell with the variable set,
  open Copilot Chat and choose Agent mode.
- **Open, Copilot CLI:** \`cd\` here and run \`copilot\`.
- **Reads:** \`AGENTS.md\` (the CLI also \`CLAUDE.md\`); skills from
  \`.github/skills/\`, \`.claude/skills/\` and \`.agents/skills/\`; the rule copy
  \`.github/instructions/source-marker.instructions.md\` with \`applyTo\`; MCP
  servers from \`.mcp.json\`.
- **D:** see [The duplicate-skill observation](#the-duplicate-skill-observation).
  VS Code's documentation says both copies appear on its Skills page; record
  whether both load.
- **2:** the CLI's skill pages name no manual marker. Item 2 on the CLI shows
  whether it honours \`disable-model-invocation\`.
- **T:** \`.mcp.json\` has \`"type": "stdio"\`, as VS Code's examples write; the
  CLI's examples write \`"local"\`. Record whether each starts the server.
- **M:** record any warning about \`SKILL.md\`'s \`metadata\` key.

### OpenCode

- **Open:** \`cd\` here and run \`opencode --standalone\`. Without
  \`--standalone\`, OpenCode 2 works through a background service started
  earlier, which resolves \`{env:KEELSON_ECHO_PREFIX}\` from its own
  environment, not this shell's.
- **Reads:** \`AGENTS.md\`; skills from \`.claude/skills/\`, \`.agents/skills/\`
  and \`.opencode/skills/\`, the later folder winning for a name; the manual
  marker \`opencode/autoinvoke\` under \`metadata\`; MCP servers from
  \`opencode.json\`, under \`mcp.servers\`, as a \`local\` server with the command
  as one list and \`{env:KEELSON_ECHO_PREFIX}\`.
- **1:** both skill folders hold both skills; its documentation says one copy
  loads. P1 and P4 check it.
- **M:** \`SKILL.md\` also has \`disable-model-invocation\`, which OpenCode also
  reads; record any warning.

### Kimi Code

- **Open:** start the Kimi Code app from the shell with the variable set, and
  open this folder in it. Start a new session after you trust the folder: a
  session started before that has no project MCP servers.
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

## The duplicate-skill observation

keelson's v1 done criteria need an answer for GitHub Copilot and Cursor (ADR
0012). Here \`.agents/skills/\` and \`.claude/skills/\` both hold \`haiku-writer\`
and \`limerick-writer\`, byte for byte, because Claude Code is listed. For each of
Cursor's Agents window, Cursor's terminal UI, VS Code's agent mode and the
Copilot CLI, record:

1. **Listed:** in the agent's own list of skills (a menu, a settings page or a
   command), whether each skill appears once or twice, and from which folder.
2. **Loaded:** in P4's log, whether \`haiku-writer\`'s \`SKILL.md\` is read once
   or twice, and from which path; in P3's, the same for \`limerick-writer\`.
3. **In context:** if the agent shows its context or instructions, whether a
   skill's description appears twice.

Write "once", "twice" or "unclear", with the transcript lines or a screenshot
as evidence. A skill loaded twice means v1 needs a fix (keelson's
\`docs/spec/adapters.md\`, "No skill loaded twice").

## Items 5 and 6

Checklist items 5 (the git guard hook blocks a destructive command) and 6
(feedback from an edit hook reaches the agent) need hooks, which come with
roadmap stage 5. keelson writes no hook config yet, so this fixture has none.

## Results

One row per agent surface and item. Items 1 to 4 are the checklist's; the
letters are the extra checks above. Write pass or fail, and in the notes the
evidence and anything unexpected, such as a trust prompt or a warning.

${resultsTable()}
`;
}
