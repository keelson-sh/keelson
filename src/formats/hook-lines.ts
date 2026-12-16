// The hook lines keelson writes into an agent's hook config
// (docs/spec/adapters.md#hook-translation): which canonical events a row
// maps, the line that calls the runner for one of them (ADR 0057), and the
// handler that holds the line in the row's config layout. Where the handler
// sits in the file, and which events get one, is the writer's business.
//
// Only `node:*` modules are used, so the runner can share
// {@link payloadPlace}.

import type { AgentRow, HookEvent } from "./agent-table.ts";
import { RUNNER_PATH } from "./keelson-files.ts";

/** keelson's canonical hook events (ADR 0024), in order. */
export const HOOK_EVENTS = ["before-shell-command", "after-file-edit"] as const;

/** One canonical hook event. */
export type HookEventName = (typeof HOOK_EVENTS)[number];

/** A row's hook mapping. */
export type HookRow = NonNullable<AgentRow["hooks"]>;

/**
 * The shell keys of the `event-list-per-shell` layout, in the order
 * written: one command each (GitHub Copilot).
 */
export const SHELL_KEYS = ["bash", "powershell"] as const;

/**
 * Where the payload of `event` holds what the event needs, by the row's
 * `mapping`: the command (`command`) on `before-shell-command`; the edited
 * file (`files`), else the patch text (`patch`), on `after-file-edit`.
 * Undefined when the row names no such place: the event is not mapped
 * (docs/spec/adapters.md#the-runners-hook).
 */
export function payloadPlace(
  event: HookEventName,
  mapping: HookEvent,
): string | undefined {
  return event === "before-shell-command"
    ? mapping.command
    : (mapping.files ?? mapping.patch);
}

/**
 * The canonical events `hooks` maps, in canonical order: each the row has
 * and whose payload place it names ({@link payloadPlace}). None for a row
 * without hooks.
 */
export function mappedHookEvents(hooks: HookRow | undefined): HookEventName[] {
  if (hooks === undefined) return [];
  return HOOK_EVENTS.filter((event) => {
    const mapping = hooks.events[event];
    return mapping !== undefined && payloadPlace(event, mapping) !== undefined;
  });
}

/**
 * The line that calls the runner for `agent` on `event` (ADR 0057):
 * `node .agents/keelson/runner.mjs hook <agent> <event>`, with the runner
 * path written `"<rootVariable>/.agents/keelson/runner.mjs"` when the row
 * has a `rootVariable`, and, for `shell`, the row's `failOpenSuffix` for
 * that shell key appended.
 */
export function hookLine(
  agent: string,
  event: HookEventName,
  hooks: HookRow,
  shell?: string,
): string {
  const runner =
    hooks.rootVariable === undefined
      ? RUNNER_PATH
      : `"${hooks.rootVariable}/${RUNNER_PATH}"`;
  const suffix =
    shell === undefined ? "" : (hooks.failOpenSuffix?.[shell] ?? "");
  return `node ${runner} hook ${agent} ${event}${suffix}`;
}

/**
 * The handler keelson writes for `agent` on `event`, in the layout of the
 * row's `config`, keys in the order written:
 * - `matcher-groups`: a group of the event's `matcher`, when the row gives
 *   one, and `hooks`, one command handler: `type: "command"`, `command`,
 *   the time limit, then the event's `failOpen` fields;
 * - `event-list`: one item of `command`, the time limit, then the
 *   `failOpen` fields;
 * - `event-list-per-shell`: one item of `type: "command"`, the line under
 *   each shell key with that key's `failOpenSuffix`, the time limit, then
 *   the `failOpen` fields.
 * The time limit is `timeout` seconds under the row's `timeoutKey`, and is
 * left out when `timeout` is undefined. Throws an Error for a row without
 * the event, for the `plugin-module` layout, which is a code module, and
 * for a time limit on a row without `timeoutKey`.
 */
export function hookHandler(
  agent: string,
  event: HookEventName,
  hooks: HookRow,
  timeout?: number,
): Record<string, unknown> {
  const mapping = hooks.events[event];
  if (mapping === undefined) {
    throw new Error(`The agent table's row ${agent} has no ${event} hook.`);
  }
  if (timeout !== undefined && hooks.timeoutKey === undefined) {
    throw new Error(
      `The agent table's row ${agent} has no field for a hook's time limit.`,
    );
  }
  const limit =
    timeout === undefined ? {} : { [hooks.timeoutKey as string]: timeout };
  const failOpen = mapping.failOpen ?? {};
  switch (hooks.config) {
    case "matcher-groups":
      return {
        ...(mapping.matcher === undefined ? {} : { matcher: mapping.matcher }),
        hooks: [
          {
            type: "command",
            command: hookLine(agent, event, hooks),
            ...limit,
            ...failOpen,
          },
        ],
      };
    case "event-list":
      return { command: hookLine(agent, event, hooks), ...limit, ...failOpen };
    case "event-list-per-shell":
      return {
        type: "command",
        ...Object.fromEntries(
          SHELL_KEYS.map((shell) => [
            shell,
            hookLine(agent, event, hooks, shell),
          ]),
        ),
        ...limit,
        ...failOpen,
      };
    case "plugin-module":
      throw new Error(
        `The agent table's row ${agent} takes hooks as a code module, which has no handler.`,
      );
  }
}
