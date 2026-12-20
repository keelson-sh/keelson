---
description:
  What to run and report before you call a change done, by the size of the
  change. Read before you finish any change.
always: true
---

# Definition of done

Pick the level by what the change can break, not by how many lines it has. When
unsure, take the higher level. Each level also does everything the levels before
it ask for.

1. **Text only** (a typo, a comment, doc wording): re-read the changed lines in
   context. Run the format command (`commands.format`) when it covers the file.
2. **One behavior** (a bug fix, a small change in one place): add or update a
   test that fails without the change. Run the tests (`commands.test`) and the
   linter (`commands.lint`).
3. **A feature, or a change across modules or to a public interface**: run the
   build (`commands.build`) and the full test suite. Use the change the way a
   user would: run it, call it, open it. Update the docs that describe the
   changed behavior.
4. **A migration, a data or config change, a dependency upgrade, or anything
   hard to undo**: say how to roll it back, and try it on a copy or on realistic
   data first. Find everything that reads the changed data. Ask before you run
   anything against shared or production data.

A check counts only when you ran it on the final version of the change and read
its output. Leave no debug output, commented-out code or stray files behind.

Report what changed, each command you ran and its result, each check you did not
run and why, and failures that were there before your change, kept apart from
the ones you caused. Never report a check you did not run as passed.
