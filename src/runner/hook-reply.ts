// The runner's answer to an agent's hook call
// (docs/spec/adapters.md#hook-translation): the reply in the shape the
// agent's row names, warnings where the agent shows them, and nothing the
// agent could read as a block by accident. Bundled into the runner, so only
// `node:*` modules and APIs on the runner's Node floor are used (ADR 0031).

import type { AgentRow, HookEvent, HookReply } from "../formats/agent-table.ts";

/** What the hooks decided, with the warnings the run gives. */
export interface HookAnswer {
  /** `block` only on `before-shell-command`, `feedback` only on `after-file-edit`. */
  readonly decision: "allow" | "block" | "feedback";
  /** The block's reason or the feedback's message. */
  readonly text?: string;
  /** One sentence each. */
  readonly warnings: readonly string[];
}

/** What the runner prints. It always exits 0. */
export interface HookOutput {
  readonly stdout: string;
  readonly stderr: string;
}

/** The reply object of `shape` for the agent's event `name`, carrying `text`. */
function replyBody(
  shape: HookReply,
  name: string,
  text: string,
): Record<string, unknown> {
  switch (shape) {
    case "hook-specific-permission-decision":
      return {
        hookSpecificOutput: {
          hookEventName: name,
          permissionDecision: "deny",
          permissionDecisionReason: text,
        },
      };
    case "hook-specific-additional-context":
      return {
        hookSpecificOutput: { hookEventName: name, additionalContext: text },
      };
    case "decision-block":
      return { decision: "block", reason: text };
    case "decision-deny":
      return { decision: "deny", reason: text };
    case "permission-with-messages":
      return { permission: "deny", user_message: text, agent_message: text };
    case "top-level-permission-decision":
      return { permissionDecision: "deny", permissionDecisionReason: text };
    case "top-level-additional-context":
      return { additionalContext: text };
    case "throw-error":
      // keelson's own plugin module throws an Error with this message.
      return { throw: text };
  }
}

/**
 * What the runner prints for `answer`, by the agent's `hooks` row and its
 * mapping of the event (`event`); either is undefined when the agent or the
 * event is not known.
 * - A block or feedback goes in the event's `reply` shape. Where the event
 *   takes no reply, its text goes to standard error.
 * - Warnings go in the row's `warningKey` field, one per line; where the
 *   row has none, to standard error, one per line.
 * - Allow with nothing to say prints nothing, or `{}` on a row with
 *   `alwaysJson`. Nothing else is printed on standard output, so no agent
 *   reads an allow as a block.
 */
export function hookReply(
  hooks: AgentRow["hooks"] | undefined,
  event: HookEvent | undefined,
  answer: HookAnswer,
): HookOutput {
  let body: Record<string, unknown> | undefined;
  const errors: string[] = [];
  if (answer.decision !== "allow" && answer.text !== undefined) {
    if (event?.reply === undefined) errors.push(answer.text);
    else body = replyBody(event.reply, event.name, answer.text);
  }
  if (answer.warnings.length > 0) {
    if (hooks?.warningKey === undefined) errors.push(...answer.warnings);
    else body = { ...body, [hooks.warningKey]: answer.warnings.join("\n") };
  }
  const stdout =
    body !== undefined
      ? `${JSON.stringify(body)}\n`
      : hooks?.alwaysJson === true
        ? "{}\n"
        : "";
  const stderr = errors.map((line) => `${line}\n`).join("");
  return { stdout, stderr };
}
