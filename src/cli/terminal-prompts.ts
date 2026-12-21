// The questions keelson asks on a terminal, drawn as lists you move through
// with the arrow keys, through @clack/prompts (ADR 0092). Each prompt writes
// to the stream it is given, standard error in the executable, so that
// standard output keeps only the command's report. A cancel (Ctrl-C) stops
// the command before it writes anything.

import {
  autocompleteMultiselect,
  confirm,
  isCancel,
  multiselect,
  select,
  text,
} from "@clack/prompts";
import type { Readable, Writable } from "node:stream";
import { CommandError, type Choice, type CommandIo } from "./command.ts";

/** The parts of the command io that ask the person something. */
export type Prompts = Pick<
  CommandIo,
  "ask" | "prompt" | "select" | "multiselect"
>;

/** Returns a prompt's answer, or stops the command when it was cancelled. */
function answered<T>(answer: T): Exclude<T, symbol> {
  if (isCancel(answer))
    throw new CommandError(
      "The command was cancelled, and nothing was written.",
      "Run it again to start over.",
    );
  return answer as Exclude<T, symbol>;
}

/** clack's option for a choice: value, label and hint, the absent left out. */
function option(choice: Choice): {
  value: string;
  label?: string;
  hint?: string;
} {
  return {
    value: choice.value,
    ...(choice.label === undefined ? {} : { label: choice.label }),
    ...(choice.hint === undefined ? {} : { hint: choice.hint }),
  };
}

/** The prompts on the given terminal streams. */
export function terminalPrompts(input: Readable, output: Writable): Prompts {
  const streams = { input, output };
  return {
    async ask(question, initial = false) {
      const answer = await confirm({
        ...streams,
        message: question,
        initialValue: initial,
      });
      return answered(answer);
    },
    async prompt(question) {
      const answer = await text({ ...streams, message: question });
      return answered(answer);
    },
    async select(question, choices) {
      const answer = await select({
        ...streams,
        message: question,
        options: choices.map(option),
      });
      return answered(answer);
    },
    async multiselect(question, choices, options = {}) {
      const ask =
        options.search === true ? autocompleteMultiselect : multiselect;
      const answer = await ask({
        ...streams,
        message: question,
        options: choices.map(option),
        required: false,
      });
      const ticked = new Set(answered(answer));
      return choices.map((choice) => choice.value).filter((v) => ticked.has(v));
    },
  };
}
