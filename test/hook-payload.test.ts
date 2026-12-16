import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadAgentTable, type HookEvent } from "../src/formats/agent-table.ts";
import {
  patchPaths,
  readHookPayload,
  type PayloadReading,
} from "../src/runner/hook-payload.ts";

// Each agent's recorded payload (test/fixtures/hooks/<agent>/<event>.json)
// read with that agent's row.

const FIXTURES = join(import.meta.dirname, "fixtures", "hooks");
type EventName = "before-shell-command" | "after-file-edit";

function mapping(agent: string, event: EventName): HookEvent {
  const row = loadAgentTable().agents.find((a) => a.id === agent);
  const found = row?.hooks?.events[event];
  assert.ok(found !== undefined, `${agent} ${event}`);
  return found;
}

function fixture(agent: string, event: EventName): string {
  return readFileSync(join(FIXTURES, agent, `${event}.json`), "utf8");
}

function read(agent: string, event: EventName, text?: string): PayloadReading {
  return readHookPayload(
    event,
    mapping(agent, event),
    text ?? fixture(agent, event),
  );
}

const PROJECT = "/home/user/my-project";

const EXPECTED: Record<string, Record<EventName, PayloadReading>> = {
  "claude-code": {
    "before-shell-command": {
      kind: "command",
      command: "npm test",
      cwd: "/home/user/my-project",
    },
    "after-file-edit": {
      kind: "files",
      paths: ["/path/to/file.txt"],
      cwd: "/Users/...",
    },
  },
  codex: {
    "before-shell-command": {
      kind: "command",
      command: "git push --force origin main",
      cwd: PROJECT,
    },
    "after-file-edit": {
      kind: "files",
      paths: [
        "docs/notes.md",
        "src/app.ts",
        "src/old-name.ts",
        "src/new-name.ts",
        "src/unused.ts",
      ],
      cwd: PROJECT,
    },
  },
  copilot: {
    "before-shell-command": {
      kind: "command",
      command: "git push --force origin main",
      cwd: PROJECT,
    },
    "after-file-edit": { kind: "unmapped", field: "the edited file" },
  },
  cursor: {
    "before-shell-command": {
      kind: "command",
      command: "git push --force origin main",
      cwd: PROJECT,
    },
    "after-file-edit": {
      kind: "files",
      paths: ["/home/user/my-project/src/app.ts"],
      cwd: undefined,
    },
  },
  "cursor-terminal-ui": {
    "before-shell-command": { kind: "unmapped", field: "the command" },
    "after-file-edit": { kind: "unmapped", field: "the edited file" },
  },
  opencode: {
    "before-shell-command": { kind: "unmapped", field: "the command" },
    "after-file-edit": { kind: "unmapped", field: "the edited file" },
  },
};

describe("reading a hook payload", () => {
  it("covers every agent row with hooks", () => {
    const ids = loadAgentTable()
      .agents.filter((agent) => agent.hooks !== undefined)
      .map((agent) => agent.id);
    assert.deepEqual(Object.keys(EXPECTED).sort(), ids.sort());
  });

  for (const [agent, events] of Object.entries(EXPECTED)) {
    for (const [event, expected] of Object.entries(events)) {
      it(`reads ${agent}'s ${event} payload`, () => {
        assert.deepEqual(read(agent, event as EventName), expected);
      });
    }
  }

  it("skips a tool outside the row's tools", () => {
    const payload = { toolName: "view", toolArgs: '{"command":"ls"}' };
    assert.deepEqual(
      read("copilot", "before-shell-command", JSON.stringify(payload)),
      { kind: "other-tool", tool: "view" },
    );
  });

  it("finds a JSON string's field given as an object too", () => {
    const payload = { toolName: "bash", toolArgs: { command: "ls" } };
    assert.deepEqual(
      read("copilot", "before-shell-command", JSON.stringify(payload)),
      { kind: "command", command: "ls", cwd: undefined },
    );
  });

  describe("names what is missing from a payload of another shape", () => {
    for (const [label, agent, event, text, missing] of [
      [
        "text that is not JSON",
        "claude-code",
        "before-shell-command",
        "not json",
        "a JSON object on standard input",
      ],
      [
        "a JSON array",
        "claude-code",
        "before-shell-command",
        "[]",
        "a JSON object on standard input",
      ],
      [
        "no command",
        "claude-code",
        "before-shell-command",
        '{"tool_input":{}}',
        "the command at tool_input.command",
      ],
      [
        "a command that is not a string",
        "cursor",
        "before-shell-command",
        '{"command":["git","push"]}',
        "the command at command",
      ],
      [
        "an empty command",
        "cursor",
        "before-shell-command",
        '{"command":""}',
        "the command at command",
      ],
      [
        "a parent that is not an object",
        "claude-code",
        "before-shell-command",
        '{"tool_input":"x"}',
        "the command at tool_input.command",
      ],
      [
        "a JSON string that does not parse",
        "copilot",
        "before-shell-command",
        '{"toolName":"bash","toolArgs":"{not json"}',
        "the command at toolArgs.command",
      ],
      [
        "no tool name",
        "copilot",
        "before-shell-command",
        '{"toolArgs":"{}"}',
        "the tool's name at toolName",
      ],
      [
        "no file path",
        "claude-code",
        "after-file-edit",
        '{"tool_input":{"file_path":7}}',
        "the file's path at tool_input.file_path",
      ],
      [
        "patch text that names no file",
        "codex",
        "after-file-edit",
        '{"tool_input":{"command":"*** Begin Patch\\n*** End Patch"}}',
        "patch text naming a file at tool_input.command",
      ],
      [
        "no patch text",
        "codex",
        "after-file-edit",
        '{"tool_input":{}}',
        "patch text naming a file at tool_input.command",
      ],
    ] as const) {
      it(label, () => {
        assert.deepEqual(read(agent, event, text), {
          kind: "mismatch",
          missing,
        });
      });
    }
  });
});

describe("the paths of a patch", () => {
  it("reads CRLF lines and names each path once", () => {
    const patch = [
      "*** Begin Patch",
      "*** Update File: src/a.ts",
      "@@",
      "-a",
      "+b",
      "*** Update File: src/a.ts",
      "*** Add File: src/dir name/b.ts",
      "+x",
      "*** End Patch",
    ].join("\r\n");
    assert.deepEqual(patchPaths(patch), ["src/a.ts", "src/dir name/b.ts"]);
  });

  it("ignores a header inside a changed line", () => {
    assert.deepEqual(patchPaths("+*** Add File: not-a-header.ts\n"), []);
  });
});
