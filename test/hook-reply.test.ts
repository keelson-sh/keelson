import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { loadAgentTable, type AgentRow } from "../src/formats/agent-table.ts";
import { hookReply } from "../src/runner/hook-reply.ts";

// The replies the runner prints, compared with each agent's recorded reply
// (test/fixtures/hooks/<agent>/*.reply-*.json) for the decisions in
// test/fixtures/hooks/decisions.json.

const FIXTURES = join(import.meta.dirname, "fixtures", "hooks");
const decisions = JSON.parse(
  readFileSync(join(FIXTURES, "decisions.json"), "utf8"),
) as {
  block: { reason: string };
  feedback: { message: string };
};

const rows = loadAgentTable().agents.filter(
  (agent) => agent.hooks !== undefined,
);

function hooksOf(id: string): NonNullable<AgentRow["hooks"]> {
  const hooks = rows.find((agent) => agent.id === id)?.hooks;
  assert.ok(hooks !== undefined, id);
  return hooks;
}

describe("the runner's hook reply", () => {
  for (const agent of rows) {
    const hooks = agent.hooks as NonNullable<AgentRow["hooks"]>;
    for (const [event, file, answer] of [
      [
        "before-shell-command",
        "before-shell-command.reply-block.json",
        { decision: "block", text: decisions.block.reason, warnings: [] },
      ],
      [
        "after-file-edit",
        "after-file-edit.reply-feedback.json",
        {
          decision: "feedback",
          text: decisions.feedback.message,
          warnings: [],
        },
      ],
    ] as const) {
      const path = join(FIXTURES, agent.id, file);
      const mapping = hooks.events[event];
      if (!existsSync(path)) {
        it(`prints ${agent.id}'s ${event} text, which it takes no reply for, on standard error`, () => {
          const output = hookReply(hooks, mapping, answer);
          assert.equal(output.stdout, hooks.alwaysJson === true ? "{}\n" : "");
          assert.equal(output.stderr, `${answer.text}\n`);
        });
        continue;
      }
      it(`answers ${agent.id}'s ${event} as its fixture records`, () => {
        const output = hookReply(hooks, mapping, answer);
        assert.deepEqual(
          JSON.parse(output.stdout),
          JSON.parse(readFileSync(path, "utf8")),
        );
        assert.ok(output.stdout.endsWith("}\n"));
        assert.equal(output.stderr, "");
      });
    }
  }

  it("prints nothing for allow, except {} where the row always takes JSON (ADR 0057)", () => {
    for (const agent of rows) {
      const hooks = agent.hooks as NonNullable<AgentRow["hooks"]>;
      for (const event of [
        "before-shell-command",
        "after-file-edit",
      ] as const) {
        const output = hookReply(hooks, hooks.events[event], {
          decision: "allow",
          warnings: [],
        });
        assert.equal(
          output.stdout,
          agent.id === "copilot" ? "{}\n" : "",
          `${agent.id} ${event}`,
        );
        assert.equal(output.stderr, "");
      }
    }
  });

  it("puts warnings in the row's warning field, beside a block", () => {
    const hooks = hooksOf("claude-code");
    const output = hookReply(hooks, hooks.events["before-shell-command"], {
      decision: "block",
      text: "No.",
      warnings: ["First.", "Second."],
    });
    assert.deepEqual(JSON.parse(output.stdout), {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: "No.",
      },
      systemMessage: "First.\nSecond.",
    });
    assert.equal(output.stderr, "");
  });

  it("puts warnings alone in the row's warning field on allow", () => {
    const hooks = hooksOf("codex");
    const output = hookReply(hooks, hooks.events["after-file-edit"], {
      decision: "allow",
      warnings: ["Careful."],
    });
    assert.deepEqual(JSON.parse(output.stdout), { systemMessage: "Careful." });
  });

  it("writes warnings to standard error where the row has no warning field", () => {
    for (const id of ["cursor", "copilot"]) {
      const hooks = hooksOf(id);
      const output = hookReply(hooks, hooks.events["before-shell-command"], {
        decision: "allow",
        warnings: ["First.", "Second."],
      });
      assert.equal(output.stdout, id === "copilot" ? "{}\n" : "");
      assert.equal(output.stderr, "First.\nSecond.\n");
    }
  });

  it("prints nothing on standard output for an agent or event it does not know", () => {
    const output = hookReply(undefined, undefined, {
      decision: "allow",
      warnings: ["Unknown."],
    });
    assert.deepEqual(output, { stdout: "", stderr: "Unknown.\n" });
  });

  it("answers in the decision-block shape, which no row uses yet", () => {
    const hooks = hooksOf("codex");
    const mapping = {
      ...hooks.events["after-file-edit"],
      name: "PostToolUse",
      reply: "decision-block" as const,
    };
    const output = hookReply(hooks, mapping, {
      decision: "feedback",
      text: "Lint failed.",
      warnings: [],
    });
    assert.deepEqual(JSON.parse(output.stdout), {
      decision: "block",
      reason: "Lint failed.",
    });
  });
});
