---
name: fix-bug
description:
  Finds and fixes the root cause of a bug, crash, failing test or performance
  regression. Builds a command that reproduces the failure, shrinks it, tests
  ranked hypotheses, then fixes the cause with a regression test. Use when
  something is broken, throws, fails or got slower.
---

# Fix a bug

Work through the phases in order. Skip a phase only when you can say why it does
not apply.

Before you start, read the parts of the project's glossary (`docs.glossary`) and
decision log (`docs.decisions`) that cover the code involved, when the project
has them.

## Keep secrets out

You will show commands, output and captured data. Replace every secret in them
with `<REDACTED>` first. Pass credentials through environment variables, so they
stay out of what you show. Quote only the lines of a captured request or log
that carry the signal; they often hold auth headers. If the redacted output is
not enough to find the bug, say so and ask the user.

## 1. Build a feedback loop

Everything else depends on this phase. With a fast pass/fail signal that goes
red on this bug, the cause can be found: bisecting, hypotheses and logging all
feed on it. Without one, reading code rarely finds the cause. Spend most of your
effort here.

Read the error message and the whole stack trace first. Note the files, lines
and error codes they name. Check what changed recently: commits, dependencies,
config and the environment.

Ways to build a loop, roughly in this order:

1. A failing test at the level that reaches the bug: unit, integration or end to
   end. Run it with the test command (`commands.test`).
2. A script that sends HTTP requests to the app running locally, started with
   the dev command (`commands.dev`).
3. A command-line run with a fixed input, compared with a known-good output.
4. A headless browser script that drives the interface and checks the page, the
   console or the network.
5. A captured request, payload or event log saved to disk and replayed through
   the code path on its own.
6. A small harness that starts only the part of the system the bug needs, with
   its dependencies faked, and calls the failing path once.
7. A loop over many random inputs, when the output is only sometimes wrong.
8. A bisect script, when the bug appeared between two known states (commits,
   versions, data sets), so that `git bisect run` can drive it.
9. A differential run: the same input through the old and the new version, or
   two configs, with the outputs compared.
10. Steps for the user, as a last resort, when a person has to click: write
    numbered steps, ask for each observation in a fixed form, and run the loop
    the same way each time.

Then tighten the loop. Make it faster: cache setup, skip unrelated startup,
narrow the tests. Make the signal sharper: check the exact symptom, not only
"did not crash". Make it repeatable: fix the time, seed random numbers, isolate
the file system and the network.

**A bug that does not happen every time.** Aim for a higher reproduction rate,
not a clean repro. Run the trigger many times, in parallel, under load, with
delays added in the suspect window. A bug that fails half the time can be
debugged; one that fails once in a hundred runs cannot yet.

**When you cannot build a loop,** stop and say so. List what you tried. Ask the
user for access to an environment that reproduces it, for a captured artifact
(log, trace, recording, with secrets removed), or for permission to add
temporary logging where the bug happens. Do not move on to hypotheses without a
loop.

The phase is done when you can name one command that you have already run, and
show the command and its output, that:

- runs the code path of the bug and checks the symptom the user reported, so it
  goes red now and green once the bug is fixed;
- gives the same answer each run, or a known, high failure rate;
- takes seconds, not minutes;
- runs without a person, except for the steps in item 10.

If you find yourself reading code to build a theory before this command exists,
stop and build the loop first.

## 2. Reproduce and shrink

Run the loop and watch it go red. Confirm that:

- it shows the failure the user described, not a nearby one;
- it fails on every run, or often enough to work with;
- you have captured the exact symptom (message, wrong output, timing), so you
  can check the fix against it later.

Then shrink the repro to the smallest case that still goes red. Remove inputs,
callers, config, data and steps one at a time, and run the loop after each cut.
A small repro leaves fewer suspects and becomes the regression test later. Stop
when removing any remaining part makes the loop go green.

## 3. Form hypotheses

Write down three to five hypotheses, ranked, before you test any of them. One
hypothesis anchors you on the first idea that fits.

Each hypothesis states a prediction that could prove it wrong: "If X is the
cause, then changing Y makes the bug go away, and changing Z makes it worse." A
hypothesis without a prediction is a hunch; sharpen it or drop it.

When the symptom shows up far from where it starts, trace the bad value back:
what passed it in, and what passed it to that caller, until you reach the place
it first went wrong. Rank hypotheses about that source above ones about the
place the error appears.

Show the ranked list to the user. They often know which one is likely, or which
ones they already ruled out. Go on with your own ranking if they do not answer.

## 4. Test one hypothesis at a time

Each probe tests a prediction from step 3. Change one thing at a time.

- Prefer a debugger or an interactive session where the environment allows it.
- Otherwise add logs at the boundaries that tell the hypotheses apart. Do not
  log everything and search the output.
- Start every temporary log line with one unique tag, such as `[DEBUG-a4f2]`, so
  one search finds them all for removal.
- For a performance regression, measure instead of logging: take a baseline with
  a timer, a profiler or a query plan, then bisect.

When a hypothesis fails, form a new one from what the probe showed. Do not stack
another change on top of the last one.

## 5. Fix it and add a regression test

Write the regression test before the fix, when there is a fitting place for it:
one where the test runs the real pattern of the bug as it happens at the call
site. A test that is too shallow, such as one caller when the bug needs two,
gives false confidence. When no such place exists, say so in your report: the
design prevents locking the bug down, and that is a finding.

When there is a fitting place:

1. Turn the shrunk repro into a failing test there. If the test-driven
   development skill (`tdd`) is installed, follow [its cycle](../tdd/SKILL.md).
2. Watch it fail. If you forced the failure by changing code or a fixture,
   compare with an unchanged copy to prove the change took effect.
3. Fix the cause, in one change.
4. Watch the test pass.
5. Run the loop from step 1 on the original, unshrunk case.

If a fix does not work, go back to step 3 with what you learned. After three
fixes have failed, stop fixing. Each new failure in a different place points at
the design, not at one more cause. Tell the user what you tried and ask whether
the design should change before you try again.

## 6. Clean up

Before you call the bug fixed:

- The loop from step 1 no longer reproduces the bug.
- The regression test passes, or your report says why there is none.
- No line with your debug tag is left: search for it.
- Throwaway scripts and harnesses are deleted, or kept in a clearly marked debug
  folder when the user wants them.
- The commit message or the pull request states the hypothesis that proved
  right, so the next person learns from it.
