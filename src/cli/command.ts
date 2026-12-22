// What every command shares: the io it writes through, the global options,
// the run mode, and the error a command throws to stop (docs/spec/cli.md,
// "Common behavior").

/** Where a command prints. Library code never prints; commands use this. */
export interface Output {
  out(text: string): void;
  err(text: string): void;
}

/** One entry of a list question: what is shown, and the value it gives. */
export interface Choice {
  readonly value: string;
  /** The text shown; the value when absent. */
  readonly label?: string;
  /** A short note shown beside the entry. */
  readonly hint?: string;
}

/**
 * Everything a command may touch outside its arguments. Tests inject it. A
 * question the person cancels throws a {@link CommandError}, so the command
 * stops before it writes anything.
 */
export interface CommandIo extends Output {
  /** True when both stdin and stdout are terminals. */
  readonly terminal: boolean;
  /**
   * The environment variables: read for `CI`, and the environment git runs
   * in for git sources.
   */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The repository root: the folder keelson runs in. */
  readonly cwd: string;
  /**
   * Asks a yes/no question and resolves true only for yes; `initial` is the
   * answer Enter gives, no when absent. Commands call it
   * only in an interactive run ({@link runMode}).
   */
  ask(question: string, initial?: boolean): Promise<boolean>;
  /**
   * Asks for a line of text with a plain prompt and resolves to the answer,
   * or an empty string when none is given. Commands call it only in an
   * interactive run ({@link runMode}).
   */
  prompt(question: string): Promise<string>;
  /**
   * Asks the person to pick one of the choices from a list, and resolves to
   * its value. Commands call it only in an
   * interactive run ({@link runMode}).
   */
  select(question: string, choices: readonly Choice[]): Promise<string>;
  /**
   * Asks the person to tick any of the choices in a list, and resolves to
   * the values ticked, in list order. With `search`,
   * typing filters the list. Commands call it only in an interactive run
   * ({@link runMode}).
   */
  multiselect(
    question: string,
    choices: readonly Choice[],
    options?: { readonly search?: boolean },
  ): Promise<string[]>;
  /**
   * The current time, for the dates keelson records, such as script
   * consent. The system clock when absent; tests inject a fixed one.
   */
  readonly clock?: () => Date;
  /**
   * True when keelson runs from npm's npx cache and not from an install, so
   * the person has no `keelson` command to run. Such a run ends with a note
   * when its output names a keelson command (ADR 0104). False when absent.
   */
  readonly fromNpxCache?: boolean;
}

/** The options every command accepts (docs/spec/cli.md#global-options). */
export interface GlobalOptions {
  /** Accept the plan without asking. No decision is taken on the user's behalf. */
  readonly yes: boolean;
  /** Print the command's report as data. */
  readonly json: boolean;
}

export interface CommandInput {
  /** The positional arguments after the command name. */
  readonly args: readonly string[];
  /** The command's own boolean options, by name. */
  readonly options: Readonly<Record<string, boolean>>;
  /** The command's own options that take a value, by name, when given. */
  readonly values?: Readonly<Record<string, string>>;
  readonly globals: GlobalOptions;
  /** The usage text, for a command that rejects its arguments. */
  readonly usage: string;
}

/** One entry of the CLI's command table. */
export interface Command {
  /**
   * The command's name, such as `validate`. A subcommand is named with its
   * group, as in `source add`.
   */
  readonly name: string;
  /** The arguments as the usage text shows them, such as `<path>`. */
  readonly args: string;
  /** One sentence for the usage text. */
  readonly summary: string;
  /**
   * The command's own boolean options, name to one-line description. They
   * must not reuse a global option's name.
   */
  readonly options?: Readonly<Record<string, string>>;
  /**
   * The command's own options that take a value, such as `--workspace
   * <path>`: name to the value's placeholder and a one-line description.
   * They must not reuse another option's name.
   */
  readonly valueOptions?: Readonly<
    Record<string, { readonly value: string; readonly description: string }>
  >;
  /** Runs the command and returns its exit code. */
  run(input: CommandInput, io: CommandIo): number | Promise<number>;
}

/**
 * A failure the user can act on. The command changed nothing. The CLI prints
 * the message, any detail lines and the fix, and exits 1.
 */
export class CommandError extends Error {
  readonly fix: string;
  readonly details: readonly string[];
  constructor(message: string, fix: string, details: readonly string[] = []) {
    super(message);
    this.name = "CommandError";
    this.fix = fix;
    this.details = details;
  }
}

/**
 * How a writing command treats its plan:
 * - `interactive`: it asks to go ahead;
 * - `yes`: `--yes` accepts the plan without asking;
 * - `no-terminal`: no terminal, or in CI, without `--yes`; it shows the plan
 *   and changes nothing (ADR 0037).
 * Only `interactive` may ask any question; the others take no decision.
 */
export type RunMode = "interactive" | "yes" | "no-terminal";

/**
 * The run mode: `yes` with `--yes`; otherwise `no-terminal` when stdin or
 * stdout is not a terminal or the `CI` variable is set; otherwise
 * `interactive`.
 */
export function runMode(globals: GlobalOptions, io: CommandIo): RunMode {
  if (globals.yes) return "yes";
  if (!io.terminal || io.env.CI !== undefined) return "no-terminal";
  return "interactive";
}
