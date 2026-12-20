---
name: implement-feature
description:
  Builds a new feature or a change in behavior, starting from the data it works
  on. Names the data, its shape and invariants, then the interface, then writes
  code and tests and proves the change works. Use when asked to add a feature or
  change what the code does.
---

# Implement a feature

Work in this order. Each step builds on the one before it.

## 1. Understand the change

- Say in one or two sentences what the change does and for whom.
- Read the code and docs the change touches until you can say how that part
  works today.
- If the request leaves a choice open that changes what you build, ask the user
  before you go on: one question, with options and your recommendation.

## 2. Name the data

Find the data the feature creates, reads or changes, and write it down before
any other code:

- **Name.** Use the project's terms for it (`docs.glossary`). Use an existing
  type when one already describes the data.
- **Shape.** Its fields, their types, which are optional, and where the data
  lives: in memory, in storage, or sent between systems.
- **Invariants.** What must always hold: allowed values and ranges, uniqueness,
  links to other data, and which state changes are allowed.

Prefer a shape that cannot hold an invalid state, such as one status field
instead of two flags that must agree. If the shape changes stored data, the
change is also a migration: plan how existing data is converted.

When the shape changes stored data or a public interface, show it to the user
and wait for a yes before you go on.

## 3. Design the interface

Write the functions, endpoints, commands or components that take and return the
data, in terms of the shape from step 2. Include their error cases. Give callers
the smallest interface that serves them.

## 4. Write the tests and the code

- Write tests for the invariants and the interface first, where you can, and see
  them fail.
- Check the invariants in one place, where the data enters, rather than in every
  function that uses it.
- Build in small steps. Run the tests (`commands.test`) after each one.
- Change only what the feature needs. Note unrelated problems in your report
  instead of fixing them.

## 5. Prove it works

- Run the full test suite (`commands.test`), the linter (`commands.lint`) and
  the build (`commands.build`), and read their output.
- Use the feature the way a user would. When it runs as an app or a server,
  start it with the dev command (`commands.dev`) and try it.
- Report the data shape and its invariants, the interface, the files you
  changed, each command you ran with its result, and anything you did not check.
