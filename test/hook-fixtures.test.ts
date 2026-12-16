import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadAgentTable } from "../src/formats/agent-table.ts";

// One recorded payload per agent per event, from each agent's hook
// documentation, and the reply each reply shape gives for the decisions in
// decisions.json (docs/spec/adapters.md#keeping-adapters-current).

const FIXTURES = join(import.meta.dirname, "fixtures", "hooks");
const EVENTS = ["before-shell-command", "after-file-edit"] as const;
const REPLY_FILE = {
  "before-shell-command": "before-shell-command.reply-block.json",
  "after-file-edit": "after-file-edit.reply-feedback.json",
} as const;
const PAYLOAD_FIELDS = ["tool", "cwd", "command", "files", "patch"] as const;

interface Decisions {
  readonly block: { readonly reason: string };
  readonly feedback: { readonly message: string };
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

/** The value at a dotted path, going on inside a string that holds JSON. */
function at(value: unknown, path: string): unknown {
  let current = value;
  for (const key of path.split(".")) {
    if (typeof current === "string") current = JSON.parse(current) as unknown;
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Every string inside a JSON value. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(strings);
}

describe("hook fixtures", () => {
  const agents = loadAgentTable().agents.filter(
    (agent) => agent.hooks !== undefined,
  );
  const decisions = readJson(join(FIXTURES, "decisions.json")) as Decisions;

  it("hold a payload per agent and event and a reply per reply shape, and nothing else", () => {
    assert.deepEqual(
      readdirSync(FIXTURES).sort(),
      ["decisions.json", ...agents.map((agent) => agent.id)].sort(),
    );
    for (const agent of agents) {
      const expected = EVENTS.flatMap((name) => {
        const event = agent.hooks?.events[name];
        assert.ok(event !== undefined, `${agent.id} ${name}`);
        return event.reply === undefined
          ? [`${name}.json`]
          : [`${name}.json`, REPLY_FILE[name]];
      });
      assert.deepEqual(
        readdirSync(join(FIXTURES, agent.id)).sort(),
        expected.sort(),
        agent.id,
      );
    }
  });

  it("hold the tool's name, the folder, the command, file path or patch text at the path the row names", () => {
    for (const agent of agents) {
      for (const name of EVENTS) {
        const event = agent.hooks?.events[name] ?? { name };
        const payload = readJson(join(FIXTURES, agent.id, `${name}.json`));
        for (const field of PAYLOAD_FIELDS) {
          const path = event[field];
          if (path === undefined) continue;
          const value = at(payload, path);
          assert.ok(
            typeof value === "string" && value.trim() !== "",
            `${agent.id} ${name} ${field} at ${path}`,
          );
        }
      }
    }
  });

  it("carry the decision's reason or message in each reply", () => {
    for (const agent of agents) {
      for (const name of EVENTS) {
        if (agent.hooks?.events[name]?.reply === undefined) continue;
        const reply = readJson(join(FIXTURES, agent.id, REPLY_FILE[name]));
        const text =
          name === "before-shell-command"
            ? decisions.block.reason
            : decisions.feedback.message;
        assert.ok(strings(reply).includes(text), `${agent.id} ${name}`);
      }
    }
  });
});
