// A writing command's plan and how it is confirmed (docs/spec/cli.md,
// "Common behavior"; ADR 0037): the command builds a plan, this module
// prints it, asks its questions and to go ahead only in an interactive run,
// and applies it all or nothing.

import { runMode, type CommandIo, type GlobalOptions } from "./command.ts";
import { withoutLinks } from "./links.ts";
import { applyChanges, type FileChange } from "./writer.ts";

/**
 * A decision the plan needs from the person, such as script consent. Only
 * an interactive run asks it; `--yes` never answers it (docs/spec/cli.md,
 * "Common behavior").
 */
export interface PlanQuestion {
  /** What needs a yes, as a phrase, such as "the scripts of dev/example-pack". */
  readonly about: string;
  /** One line per thing it covers, shown with the plan. */
  readonly items: readonly string[];
  /** The yes/no question asked, one sentence. */
  readonly question: string;
}

/** What a writing command will do, shown before anything is written. */
export interface Plan {
  /**
   * Lines shown before the files, as they are, such as an update's packs
   * with their old and new versions.
   */
  readonly summary?: readonly string[];
  /**
   * Symbolic links removed before the files are written, so real files
   * take their place (ADR 0068); made again if the writing fails.
   */
  readonly unlinks?: readonly string[];
  /** The files to create, change or delete, applied in this order. */
  readonly changes: readonly FileChange[];
  /**
   * Work other than file changes, such as creating git tags, one line each,
   * shown after the files. A plan with steps has `apply`, which does them
   * after the files are written.
   */
  readonly steps?: readonly string[];
  /** Does the {@link Plan.steps}, all or nothing; throws a CommandError on failure. */
  readonly apply?: () => Promise<void>;
  /** The lines printed once the plan is applied, instead of the default. */
  readonly done?: readonly string[];
  /**
   * The agent report's table, one line each
   * (docs/spec/adapters.md#reporting-what-an-agent-cannot-use), shown
   * after the files and questions under its own heading.
   */
  readonly report?: readonly string[];
  /** Facts the person should know, one sentence each. */
  readonly notes: readonly string[];
  /** Things the person should check, one sentence each. */
  readonly warnings: readonly string[];
  /** Decisions that each need a yes before the plan is applied, in order. */
  readonly questions?: readonly PlanQuestion[];
  /** More fields for the `--json` report, such as an update's packs. */
  readonly data?: Readonly<Record<string, unknown>>;
}

/**
 * - `applied`: every change was written;
 * - `unchanged`: the plan had no change, so nothing was asked or written;
 * - `declined`: the person answered no; nothing was written;
 * - `needs-yes`: no terminal, or CI, and no `--yes`; nothing was written;
 * - `needs-consent`: the plan has questions and the run is not interactive,
 *   so nobody could answer them; nothing was written.
 */
export type PlanOutcome =
  "applied" | "unchanged" | "declined" | "needs-yes" | "needs-consent";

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
  "needs-consent": 1,
};

/**
 * The plan as text: the summary lines, then one line per file and step, then what
 * each question is about with its items, then the agent report, then
 * notes and warnings. A plan
 * with no file or step says "Nothing to change." in place of the files,
 * unless `options.nothingToChange` is false, for a caller that says
 * instead why nothing changes.
 */
export function formatPlan(
  plan: Plan,
  options: { readonly nothingToChange?: boolean } = {},
): string {
  const steps = [
    ...(plan.unlinks ?? []).map((path) => `remove-link  ${path}`),
    ...plan.changes.map((change) => `${change.action}  ${change.path}`),
    ...(plan.steps ?? []),
  ];
  const nothing =
    options.nothingToChange === false ? [] : ["Nothing to change."];
  const lines = [
    ...(plan.summary ?? []),
    ...(steps.length === 0
      ? nothing
      : ["Plan:", ...steps.map((step) => `  ${step}`)]),
  ];
  for (const question of plan.questions ?? []) {
    lines.push(
      `Needs your yes: ${question.about}:`,
      ...question.items.map((item) => `  ${item}`),
    );
  }
  const report = plan.report ?? [];
  if (report.length > 0)
    lines.push("Agent report:", ...report.map((line) => `  ${line}`));
  for (const note of plan.notes) lines.push(`Note: ${note}`);
  for (const warning of plan.warnings) lines.push(`Warning: ${warning}`);
  return `${lines.join("\n")}\n`;
}

/** True when the plan has a file to change or a step to do. */
export function hasWork(plan: Plan): boolean {
  return (
    plan.changes.length > 0 ||
    (plan.steps ?? []).length > 0 ||
    (plan.unlinks ?? []).length > 0
  );
}

function report(plan: Plan, outcome: PlanOutcome): string {
  const data = {
    outcome,
    changes: [
      ...(plan.unlinks ?? []).map((path) => ({ action: "remove-link", path })),
      ...plan.changes.map(({ action, path }) => ({ action, path })),
    ],
    notes: plan.notes,
    warnings: plan.warnings,
    ...(plan.questions === undefined || plan.questions.length === 0
      ? {}
      : { questions: plan.questions.map((question) => question.about) }),
    ...plan.data,
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

async function decide(
  plan: Plan,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<PlanOutcome> {
  if (!hasWork(plan)) return "unchanged";
  const mode = runMode(globals, io);
  const questions = plan.questions ?? [];
  if (questions.length > 0 && mode !== "interactive") {
    io.err(
      "Nothing was changed, because keelson gives no consent with --yes, without a terminal or in CI.\n" +
        questions
          .map((question) => `Missing consent: ${question.about}.\n`)
          .join("") +
        "Run the command again in a terminal and answer each question to apply this plan.\n",
    );
    return "needs-consent";
  }
  switch (mode) {
    case "yes":
      break;
    case "no-terminal":
      io.err(
        "Nothing was changed, because keelson does not ask without a terminal or in CI.\n" +
          "Run the command again with --yes to apply this plan.\n",
      );
      return "needs-yes";
    case "interactive":
      for (const question of questions) {
        if (!(await io.ask(question.question))) {
          if (!globals.json) io.out("Nothing was changed.\n");
          return "declined";
        }
      }
      if (!(await io.ask("Apply this plan?"))) {
        if (!globals.json) io.out("Nothing was changed.\n");
        return "declined";
      }
  }
  withoutLinks(io.cwd, plan.unlinks ?? [], () => {
    applyChanges(io.cwd, plan.changes);
  });
  await plan.apply?.();
  return "applied";
}

/**
 * Prints the plan, then applies it as the run mode allows, writing its
 * files under `io.cwd` and then doing its steps with `plan.apply`:
 * an interactive run asks the plan's questions in order, then whether to
 * apply it, and applies only when every answer is yes; `--yes` applies
 * without asking; a run without a terminal, or in CI, without `--yes` writes
 * nothing and says to run again with `--yes` (ADR 0037). A plan with
 * questions is never applied in a run that is not interactive: it writes
 * nothing and names the missing consent. It takes no other decision.
 * With `--json`, stdout gets one JSON document with the outcome and the plan,
 * and the plan text an interactive run asks about goes to stderr. A failed
 * write is rolled back and thrown as a CommandError. Once applied, it prints
 * `plan.done`, or says to review the diff and commit it.
 */
export async function runPlan(
  plan: Plan,
  globals: GlobalOptions,
  io: CommandIo,
): Promise<PlanResult> {
  const text = formatPlan(plan);
  if (!globals.json) io.out(text);
  else if (runMode(globals, io) === "interactive" && hasWork(plan))
    io.err(text);
  const outcome = await decide(plan, globals, io);
  if (globals.json) io.out(report(plan, outcome));
  else if (outcome === "applied")
    io.out(
      `${(plan.done ?? ["Done. Review the diff, then commit it."]).join("\n")}\n`,
    );
  return { outcome, exitCode: EXIT_CODES[outcome] };
}
