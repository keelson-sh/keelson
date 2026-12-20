---
name: tdd
description:
  Develops test first, one behavior at a time. Writes a failing test and watches
  it fail, writes the least code that makes it pass, then cleans up with the
  tests green. Use when the user asks for TDD or test-first work, or before
  writing code for a behavior that a test can pin down.
---

# Test-driven development

Write the test first. Watch it fail. Write the least code that makes it pass.
Clean up. Repeat for the next behavior.

A test you never saw fail proves nothing: it may pass whatever the code does.
Watching it fail for the expected reason is what shows it can catch a break.

## When it applies

Use it for new behavior, bug fixes, refactoring and changes in behavior. Ask the
user before you skip it, for example for a throwaway prototype, generated code
or a config file.

If you already wrote the code, write the test now, then undo or set aside the
code change and run the test to see it fail. Restore the change only after you
saw the failure. A test written after the code, and only seen passing, is not
test-first.

## The cycle

### 1. Red: write one failing test

Write one small test for the next behavior:

- It tests one behavior. An "and" in its name means two tests.
- Its name says what should happen, as in "retries a failed call three times".
- It calls the real code. Use a test double only for what is slow or external.

Before you write the test body, name the production change that would make it
fail. If you cannot name one, the test checks nothing; rethink it. For the rules
that keep tests honest, read [writing-good-tests.md](writing-good-tests.md)
whenever you write or change a test, add a test double or add test-only code.

### 2. Watch it fail

Run the test with the test command (`commands.test`), limited to the one test
where the command allows it. Confirm that:

- it fails, rather than erroring out;
- the failure message is the one you expect;
- it fails because the behavior is missing, not because of a typo or a broken
  setup.

If it passes, it tests behavior that already exists: change the test. If it
errors, fix the error and run it again until it fails for the right reason.

### 3. Green: write the least code that passes

Write the simplest code that makes this test pass. Add no options, no other
features and no cleanup of other code. The next test asks for the next piece.

### 4. Watch it pass

Run the test again, then the whole suite (`commands.test`). Confirm that the new
test passes, the other tests still pass, and the output has no new errors or
warnings.

If the new test fails, fix the code, not the test. If another test fails, fix it
now.

### 5. Refactor

With every test green, remove duplication, improve names and extract helpers.
Run the tests after each change. Add no behavior in this step.

Then write the next failing test.

## Example: a bug fix

The bug: an empty email address is accepted.

1. Red: a test submits the form with an empty email and expects the error "Email
   required".
2. Watch it fail: the test reports that it expected "Email required" and got no
   error.
3. Green: the submit function returns that error when the email is empty or only
   spaces.
4. Watch it pass: the test passes, and so does the suite.
5. Refactor: if other fields need the same check, extract it.

## When it is hard

| Problem                        | What it tells you                                              |
| ------------------------------ | -------------------------------------------------------------- |
| You do not know how to test it | Write the call you wish existed and its assertion first.       |
| The test is complicated        | The design is complicated. Simplify the interface.             |
| Everything has to be faked     | The code is too coupled. Pass dependencies in.                 |
| The setup is huge              | Extract setup helpers. If it is still huge, simplify the code. |
| Existing code has no tests     | Add tests for the part you change before you change it.        |

## Before you finish

- Every new function or behavior has a test.
- You watched each test fail, for the reason you expected, before you wrote the
  code.
- Each piece of code was the least that made its test pass.
- The whole suite passes and the output is clean.
- Tests use real code; test doubles only where unavoidable.
- Edge cases and error paths have tests.

If a box stays empty, go back to the cycle for that behavior.
