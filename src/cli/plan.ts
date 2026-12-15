// A writing command's plan and how it is confirmed (docs/spec/cli.md,
// "Common behavior"; ADR 0037): the command builds a plan, this module
// prints it, asks to go ahead only in an interactive run, and applies it all
// or nothing.

import { runMode, type CommandIo, type GlobalOptions } from "./command.ts";
import { applyChanges, type FileChange } from "./writer.ts";

/** What a writing command will do, shown before anything is written. */
export interface Plan {
  /** The files to create, change or delete, applied in this order. */
  readonly changes: readonly FileChange[];
  /** Facts the person should know, one sentence each. */
  readonly notes: readonly string[];
  /** Things the person should check, one sentence each. */
  readonly warnings: readonly string[];
}

/**
 * - `applied`: every change was written;
 * - `unchanged`: the plan had no change, so nothing was asked or written;
 * - `declined`: the person answered no; nothing was written;
 * - `needs-yes`: no terminal, or CI, and no `--yes`; nothing was written.
 */
export type PlanOutcome = "applied" | "unchanged" | "declined" | "needs-yes";

export interface PlanResult {
  readonly outcome: PlanOutcome;
  /** 0 when the plan was applied or had nothing to do, otherwise 1. */
  readonly exitCode: number;
}

const EXIT_CODES: Readonly<Record<PlanOutcome, number>> = {
  applied: 0,
  unchanged: 0,
  declined: 1,
  "needs-yes": 1,
};

/** The plan as text: one line per file, then notes and warnings. */
export function formatPlan(plan: Plan): string {
  const lines =
    plan.changes.length === 0
      ? ["Nothing to change."]
      : [
          "Plan:",
          ...plan.changes.map((change) => `  ${change.action}  ${change.path}`),
        ];
  for (const note of plan.notes) lines.push(`Note: ${note}`);
  for (const warning of plan.warnings) lines.push(`Warning: ${warning}`);
  return `${lines.join("\n")}\n`;
}

function report(plan: Plan, outcome: PlanOutcome): string {
  const data = {
    outcome,
    changes: plan.changes.map(({ action, path }) => ({ action, path })),
    notes: plan.notes,
    warnings: plan.warnings,
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

async function decide(
  plan: Plan,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<PlanOutcome> {
  if (plan.changes.length === 0) return "unchanged";
  switch (runMode(globals, io)) {
    case "yes":
      break;
    case "no-terminal":
      io.err(
        "Nothing was changed, because keelson does not ask without a terminal or in CI.\n" +
          "Run the command again with --yes to apply this plan.\n",
      );
      return "needs-yes";
    case "interactive":
      if (!(await io.ask("Apply this plan?"))) {
        if (!globals.json) io.out("Nothing was changed.\n");
        return "declined";
      }
  }
  applyChanges(io.cwd, plan.changes);
  return "applied";
}

/**
 * Prints the plan, then applies it under `io.cwd` as the run mode allows:
 * an interactive run asks once and applies on yes; `--yes` applies without
 * asking; a run without a terminal, or in CI, without `--yes` writes nothing
 * and says to run again with `--yes` (ADR 0037). It takes no other decision.
 * With `--json`, stdout gets one JSON document with the outcome and the plan,
 * and the plan text an interactive run asks about goes to stderr. A failed
 * write is rolled back and thrown as a CommandError.
 */
export async function runPlan(
  plan: Plan,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<PlanResult> {
  const text = formatPlan(plan);
  if (!globals.json) io.out(text);
  else if (runMode(globals, io) === "interactive" && plan.changes.length > 0)
    io.err(text);
  const outcome = await decide(plan, globals, io);
  if (globals.json) io.out(report(plan, outcome));
  else if (outcome === "applied")
    io.out("Done. Review the diff, then commit it.\n");
  return { outcome, exitCode: EXIT_CODES[outcome] };
}
