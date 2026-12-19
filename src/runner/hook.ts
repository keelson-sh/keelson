// The runner's `hook <agent> <event>` (docs/spec/adapters.md#hook-translation):
// reads the agent's payload, runs every matching hook module of the
// installed packs and of the project at once (ADR 0058, ADR 0065), and answers in the agent's shape. It
// never blocks by accident: whatever goes wrong, it allows with a warning.
// Bundled into the runner, so only `node:*` modules and APIs on the
// runner's Node floor are used (ADR 0031).

import { join, resolve } from "node:path";
import type { AgentRow, HookEvent } from "../formats/agent-table.ts";
// The runner bundle holds only each row's id and hooks
// (scripts/build-runner.ts).
import tableJson from "../formats/agent-table.json" with { type: "json" };
import { HOOK_EVENTS, type HookEventName } from "../formats/hook-lines.ts";
import { installedHookModule } from "../formats/install-paths.ts";
import { readLockfile } from "../formats/keelson-files.ts";
import { contentOwners, type Lockfile } from "../formats/lockfile.ts";
import type { HookEntry } from "../formats/manifest.ts";
import {
  PROJECT_HOOKS,
  PROJECT_LABEL,
  projectScript,
  readProjectFile,
} from "../formats/project-files.ts";
import { matchesGlob, repositoryPath } from "./glob.ts";
import {
  HOOK_TIME_LIMIT_MS,
  hookDecision,
  runHookModule,
  type HookDecision,
  type ModuleRun,
} from "./hook-module.ts";
import { readHookPayload } from "./hook-payload.ts";
import { realPath } from "./real-path.ts";
import { hookReply, type HookAnswer, type HookOutput } from "./hook-reply.ts";
import { recordHookMismatch } from "./hook-warnings.ts";

/** What `runHook` reads besides its arguments. Tests inject it. */
export interface HookIo {
  /** The repository root: the folder that holds `.agents/`. */
  readonly root: string;
  /** The runner's working folder, the `cwd` when the payload gives none. */
  readonly cwd: string;
  /** The payload, as the agent wrote it on standard input. */
  readonly stdin: string;
  /** The time a mismatch is recorded at. */
  now(): Date;
  /** A hook module's time limit in milliseconds; tests shorten it. */
  readonly limitMs?: number;
}

/** One hook to run, with its input. */
interface Planned {
  /** The pack, or `project` for the project's own hook. */
  readonly pack: string;
  readonly hook: HookEntry;
  /** The hook module, relative to the repository root. */
  readonly module: string;
  readonly input: Readonly<Record<string, unknown>>;
}

/** A hook's owner and the path of its module from the repository root. */
interface Owned {
  readonly pack: string;
  readonly hook: HookEntry;
  readonly module: string;
}

/**
 * The hooks to run for `event`, in order: the installed packs' by pack
 * name, then each pack's in its manifest's order, then the project's own
 * in their file's order (ADR 0065). On `after-file-edit`, a
 * hook with `match` gets only the files whose path in the repository
 * matches one of its patterns, and is left out when none does; a file
 * outside the repository matches no pattern. The root and each file are
 * compared by their real paths, so a file named through a link still
 * matches; the hook gets the file as named.
 */
function planHooks(
  root: string,
  hooks: readonly Owned[],
  event: HookEventName,
  input: Readonly<Record<string, unknown>>,
  files: readonly string[],
): Planned[] {
  const planned: Planned[] = [];
  const realRoot = realPath(root);
  for (const owned of hooks) {
    const { hook } = owned;
    if (hook.event !== event) continue;
    if (event === "after-file-edit" && hook.match !== undefined) {
      const patterns = hook.match;
      const matching = files.filter((file) => {
        const path = repositoryPath(realRoot, realPath(file));
        return (
          path !== undefined &&
          patterns.some((pattern) => matchesGlob(path, pattern))
        );
      });
      if (matching.length === 0) continue;
      planned.push({ ...owned, input: { ...input, files: matching } });
    } else {
      planned.push({ ...owned, input });
    }
  }
  return planned;
}

/**
 * Every hook in `lock`: the installed packs' by pack name, then the forks'
 * by fork name (ADR 0071), each in its manifest's order; then the
 * project's own from `.agents/project/hooks.json`
 * in their file's order. A project file that is not valid, or cannot be
 * read, adds none and gives one warning, so the packs' hooks still run
 * (ADR 0065).
 */
function allHooks(
  root: string,
  lock: Lockfile,
): { hooks: Owned[]; warnings: string[] } {
  const hooks: Owned[] = [];
  for (const [pack, entry] of contentOwners(lock)) {
    for (const hook of entry.hooks ?? [])
      hooks.push({
        pack,
        hook,
        module: installedHookModule(pack, hook.module),
      });
  }
  let state: string;
  try {
    const read = readProjectFile(root, PROJECT_HOOKS);
    state = read.state;
    if (read.state === "valid") {
      for (const hook of read.value)
        hooks.push({
          pack: PROJECT_LABEL,
          hook,
          module: projectScript(hook.module),
        });
    }
  } catch {
    state = "invalid";
  }
  const warnings =
    state === "invalid"
      ? [
          `keelson: ${PROJECT_HOOKS.path} is not valid, so the project's own hooks did not run; keelson verify lists what is wrong.`,
        ]
      : [];
  return { hooks, warnings };
}

/** The warning for a hook run that gives no decision the format allows. */
function failure(
  run: ModuleRun,
  name: string,
  agent: string,
  limitMs: number,
): string {
  const about = `keelson: the hook ${name} on ${agent}`;
  switch (run.kind) {
    case "missing":
      return `${about} is missing from the repository, so it allowed.`;
    case "timeout":
      return `${about} ran over its ${limitMs / 1000}-second limit and was stopped, so it allowed.`;
    case "threw":
      return `${about} failed (${run.message}), so it allowed.`;
    case "no-function":
      return `${about} does not export one function, so it allowed.`;
    case "returned":
      return `${about} returned something other than a decision the pack format allows, so it allowed.`;
  }
}

/**
 * Runs the planned hooks at once, each in its own worker, and combines
 * their decisions in plan order: any block blocks, with every block's
 * reason, one per line; feedback messages are joined the same way; a hook
 * without a decision the format allows counts as allow, with one warning
 * naming it and the agent.
 */
async function decide(
  root: string,
  agent: string,
  event: HookEventName,
  planned: readonly Planned[],
  limitMs: number,
): Promise<HookAnswer> {
  const runs = await Promise.all(
    planned.map(({ module, input }) =>
      runHookModule(join(root, module), input, limitMs),
    ),
  );
  const blocks: string[] = [];
  const feedback: string[] = [];
  const warnings: string[] = [];
  runs.forEach((run, index) => {
    const { pack, hook } = planned[index] as Planned;
    const decision: HookDecision | undefined =
      run.kind === "returned" ? hookDecision(event, run.value) : undefined;
    if (decision === undefined)
      warnings.push(failure(run, `${pack}/${hook.id}`, agent, limitMs));
    else if (decision.decision === "block") blocks.push(decision.reason);
    else if (decision.decision === "feedback") feedback.push(decision.message);
  });
  if (blocks.length > 0)
    return { decision: "block", text: blocks.join("\n"), warnings };
  if (feedback.length > 0)
    return { decision: "feedback", text: feedback.join("\n"), warnings };
  return { decision: "allow", warnings };
}

/** Allow, with one warning. */
function allow(warning: string): HookAnswer {
  return { decision: "allow", warnings: [warning] };
}

/**
 * The agent's hooks row, the canonical event `event` names, and the row's
 * mapping of it; each undefined when the agent, the event or the mapping
 * is not known.
 */
function agentRow(
  agent: string | undefined,
  event: string | undefined,
): {
  hooks: AgentRow["hooks"];
  mapping: HookEventName | undefined;
  row: HookEvent | undefined;
} {
  const table = tableJson as unknown as {
    readonly agents: readonly Pick<AgentRow, "id" | "hooks">[];
  };
  const hooks = table.agents.find((entry) => entry.id === agent)?.hooks;
  const mapping = HOOK_EVENTS.find((name) => name === event);
  const row = mapping === undefined ? undefined : hooks?.events[mapping];
  return { hooks, mapping, row };
}

/**
 * What the runner prints to allow `agent`'s `event` without running a
 * hook, with `warning` where the agent's row shows warnings
 * ({@link hookReply}). The runner answers this way below its Node floor,
 * so it uses only what older Node lines have.
 */
export function allowHook(
  agent: string | undefined,
  event: string | undefined,
  warning: string,
): HookOutput {
  const { hooks, row } = agentRow(agent, event);
  return hookReply(hooks, row, allow(warning));
}

/**
 * Answers the hook call of `agent` for the canonical `event`, both as the
 * hook line gives them, with the payload in `io.stdin`, and returns what to
 * print; the runner always exits 0.
 * - An agent without hooks in the agent table, an event that is not
 *   canonical or that the agent's row does not map, and an event whose row
 *   names no place for the command or file allow, with one warning.
 * - A payload about another tool than the row's `tools` allows, silently.
 * - A payload of another shape allows, with one warning, and the mismatch
 *   is recorded in the git folder (ADR 0058).
 * - Otherwise the installed packs' hooks for the event, then the
 *   project's own, run at once with
 *   the normalised input: `command` or `files`, absolute, resolved from the
 *   payload's `cwd` (on Windows, a path from the root of a drive takes the
 *   drive of `cwd`), and `cwd`, the payload's or else `io.cwd`.
 * Anything that goes wrong allows, with one warning.
 */
export async function runHook(
  agent: string | undefined,
  event: string | undefined,
  io: HookIo,
): Promise<HookOutput> {
  const { hooks, mapping, row } = agentRow(agent, event);
  const answer = (value: HookAnswer): HookOutput =>
    hookReply(hooks, row, value);
  try {
    if (agent === undefined || event === undefined)
      return answer(
        allow("keelson: hook takes an agent and an event, so it allowed."),
      );
    if (hooks === undefined)
      return answer(
        allow(
          `keelson: this runner has no hooks for the agent ${agent}, so it allowed.`,
        ),
      );
    if (mapping === undefined || row === undefined)
      return answer(
        allow(
          `keelson: this runner does not map the event ${event} for ${agent}, so it allowed.`,
        ),
      );
    const reading = readHookPayload(mapping, row, io.stdin);
    if (reading.kind === "other-tool")
      return answer({ decision: "allow", warnings: [] });
    if (reading.kind === "unmapped")
      return answer(
        allow(
          `keelson: ${agent}'s row does not say where its ${mapping} payload holds ${reading.field}, so no hook ran.`,
        ),
      );
    if (reading.kind === "mismatch") {
      recordHookMismatch(io.root, {
        agent,
        event: mapping,
        missing: reading.missing,
        time: io.now().toISOString(),
      });
      return answer(
        allow(
          `keelson: ${agent} sent a ${mapping} payload without ${reading.missing}, so no hook ran; keelson verify lists it.`,
        ),
      );
    }
    const lock = readLockfile(io.root);
    if (lock.state !== "valid")
      return answer(
        allow(
          `keelson: the lockfile is ${lock.state === "missing" ? "missing" : "not valid"}, so no hook ran.`,
        ),
      );
    const cwd = reading.cwd ?? io.cwd;
    const files =
      reading.kind === "files"
        ? reading.paths.map((path) => resolve(cwd, path))
        : [];
    const input =
      reading.kind === "command"
        ? { event: mapping, command: reading.command, cwd }
        : { event: mapping, files, cwd };
    const { hooks: all, warnings } = allHooks(io.root, lock.value);
    const planned = planHooks(io.root, all, mapping, input, files);
    const decided = await decide(
      io.root,
      agent,
      mapping,
      planned,
      io.limitMs ?? HOOK_TIME_LIMIT_MS,
    );
    return answer({
      ...decided,
      warnings: [...warnings, ...decided.warnings],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return answer(
      allow(`keelson: the runner failed (${message}), so it allowed.`),
    );
  }
}
