---
name: discover
description:
  Reads an existing codebase and drafts project-owned rules for the conventions
  it actually follows, such as naming, structure, error handling and tests, each
  backed by the files that show it. Writes the rules the user confirms to
  .agents/rules/. Use when the user asks to run discover or to write down an
  existing codebase's conventions.
disable-model-invocation: true
metadata:
  opencode/autoinvoke: false
---

# Discover

Find the conventions this codebase already follows, show the user the evidence,
and write the ones the user confirms as project-owned rules in `.agents/rules/`.
An agent then follows the house style without being told each time.

A convention is worth a rule only when all of these hold:

- **The code shows it.** Several files in different places follow it, and few or
  none break it. Your own idea of good practice is not a convention.
- **An agent would get it wrong without it.** Skip what any competent engineer
  does by default, and what a formatter, linter or type checker in the
  repository already enforces: the tool is the rule.
- **It is engineering, not product.** How code is named, laid out, tested and
  how it handles errors. What the product does, who it is for and its domain
  words belong in the project brief and the glossary, not in a rule.

## Before you start

Read what the agents already get, so you do not write it again:

1. Every rule in `.agents/rules/`. Those listed in `.agents/keelson/lock.json`
   come from installed packs; the others are the project's own.
2. The entry files at the repository root and any nested instruction files, and
   the contributing guide if there is one.
3. The decision log (`docs.decisions`) and the glossary (`docs.glossary`), when
   the project has them. Use the glossary's terms in rule text.

A convention one of these already states is covered: leave it out, even when you
would word it better. When the code contradicts one of them, note it for the
user as a question; do not draft a rule that overrides it.

When the project already has its own rules, tell the user which ones and ask
whether discover should look only for what they do not cover. Never edit or
replace an existing rule without a yes.

## Read the codebase

Look at the code, not only the tree. For a large repository, sample: the most
recently changed files, a few files from each top-level source folder, and their
tests. If your agent can start a sub-agent, sub-agents with a fresh context can
read one area each and report candidates with evidence.

Look for conventions in these areas, and skip any the codebase is silent on:

- **Naming:** files, folders, types, functions, tests, enum members.
- **Structure:** where a new module, route, component or migration goes; what
  may import what; what a folder's index file exports.
- **Errors:** how failures are raised, wrapped, logged and shown to the user;
  what is never thrown.
- **Tests:** where they live, how they are named, what they build their data
  with, what they mock and what they never mock.
- **Data and boundaries:** where input is checked, how configuration is read,
  how the code talks to the database or outside services.
- **Commits and comments:** what the history and the code comments consistently
  do.

In a monorepo, a convention that holds in one workspace only is that
workspace's: scope its rule to that path.

For each candidate, keep:

- one sentence saying what the code does;
- two to five paths that show it, and the paths that break it, if any;
- the file patterns it applies to.

When the files are split between two ways of doing the same thing, that is not a
convention yet but a decision. Ask the user which way new code should go, and
draft the rule only from the answer.

## Confirm each draft

Put the candidates to the user the way the
[grilling skill](../grilling/SKILL.md) asks questions: read it before your first
question. Each candidate is one question. Recommend writing it, changing it or
leaving it out, with the evidence paths as the reason. Choose the style from how
the user writes, as grilling says; most users who run discover are engineers, so
a numbered round usually fits.

Write only what the user said yes to. A candidate the user turned down is not
written anywhere; one the user wants to think about is listed at the end as
open.

## Write the rules

One rule file per topic, at `.agents/rules/<name>.md`, where `<name>` is
lowercase letters and digits joined by hyphens and is not the name of any rule
already in that folder. The format is the same as a pack's rule:

```
---
description: <what it covers>. Read before <when>.
applies-to: ["<pattern>", "<pattern>"]
---

# <Title>

- <The convention, as an instruction.> See `<path>`.
- ...
```

- **Scope it.** Use `applies-to` with the narrowest patterns that cover the
  convention, such as `"src/api/**"` or `"**/*.test.*"`. Use `always: true` in
  place of `applies-to` only for a convention that holds for every change, such
  as how commits are written. An always rule sits in every session's context.
- **Short.** A few bullets per rule, each an instruction in the present tense,
  each naming one example file. Keep an always rule under about 30 lines. Leave
  out the reasoning unless an agent would otherwise argue with the rule.
- **No secrets.** Never copy a value from an environment file, a key, a token, a
  password, a private address or a connection string into a rule. Name where
  such a value is read from instead.
- **No facts.** A command, a package manager, a manifest path or the path of a
  long document is a fact. When you find one the facts file lacks, offer to
  write it to `.agents/project/facts.json` under its fixed key, and do not put
  it in a rule.

## Finish

1. List the rules you wrote, each with its `applies-to` or `always`.
2. Say that agents see new rules only after keelson's sync runs: ask the user to
   run `keelson sync`, or to ask you to. Run `keelson` when it is installed,
   otherwise `npx --yes @keelson-sh/keelson` (`--yes` so npx does not stop to
   ask): a bare `npx keelson` fetches an unrelated package. Sync lists the rules
   in the entry file's rule index and writes the rule copies that agents with
   scoped rules read.
3. List what is open: candidates the user wants to think about, and
   contradictions between the code and the existing instructions.
4. Ask the user to review the new files and commit them, or to ask you to. Do
   not commit without that.

## Out of scope

- Changing code to follow a convention. Discover writes down what the code does;
  it does not refactor.
- Rules for things the code does not do yet. Those are decisions: the grilling
  skill can interview for them.
- Editing pack-owned rules. A pack-owned rule that does not fit the project is
  changed by forking its pack, with `keelson fork`.
