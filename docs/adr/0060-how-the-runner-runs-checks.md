# ADR 0060: How the runner runs checks: staged files, failures, limit, paths, order

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The runner's `checks` and `keelson checks` run the checks of the installed
packs, from the lockfile's `checks` lists
([ADR 0056](0056-hooks-and-checks-in-the-lockfile.md)). The pack format gives a
check's input, `{ "root", "files", "facts" }`, and its return, a list of
`{ "file", "line", "message" }`. `files` is the list of changed files when the
runner is called for a commit, and `null` for the whole repository, as in CI
([Pack format](../spec/pack-format.md#checks)).

The docs did not say how the runner learns which files a commit changes, or
which of them it passes. A lockfile entry can name a check script that is not in
the repository: an official pack whose manifest names a missing script installs
with that validator finding as a warning. For a hook,
[ADR 0058](0058-hook-limit-and-mismatch-record.md) settled that the runner
allows with one warning; what a check does was open
([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).

The docs also did not give a check's time limit, what happens when a check
throws or returns something outside the format, the form of the paths in `files`
and in a finding, whether checks run one after another or at once, and what the
runner does without a facts file, without a lockfile, without git or without
checks. Hooks run in workers with 10 seconds each, and get absolute paths (ADR
0058); a check of a whole repository in CI may need longer.

## Decision

**Staged files.** "`runner.mjs checks` checks the whole repository
(`files: null`). `runner.mjs checks --staged` asks git for the staged files
(`git diff --cached --name-only`) and passes them. The pre-commit line is a
single fixed command." `keelson checks` takes `--staged` too. "`--staged` leaves
out deleted files (`--diff-filter=d`) and submodules, and runs git in the root
with `--relative`." Names are read NUL-separated (`-z`), so a name reaches the
check exactly as written. "Git missing, not a repository or git failing: exit 1
with one line saying `--staged` needs a git repository. Nothing staged: run the
checks with `files: []`."

**A missing script.** "`checks` reports a missing script as a finding, so CI
fails. A check that cannot run must not pass silently." Reading the lockfile and
verify stay as they are.

**Time limit.** "60 seconds per check, in a worker, using `runHookModule` as it
is. A check still running at 60 seconds is stopped and reported as a finding."

**Failures and the return format.** "A check that throws or returns something
outside the format yields one finding for that check, saying what went wrong,
like a missing script. A finding needs non-empty string `file` and `message`;
`line` may be left out (a finding about a whole file) and when given must be a
positive integer; anything else makes the whole return invalid, handled the same
way." The finding about a check that could not run names the check's installed
script as its file. The other checks still run and report.

**Paths.** "`files` are relative to the root, with `/`. A finding's `file` is
printed relative too, and an absolute path inside the root is turned into a
relative one."

**Several checks.** "All checks at once, each in its own worker, as hooks run;
results printed by pack name, then manifest order, then the order the check
returned its findings."

**Facts.** `facts` is the whole content of the facts file, `workspaces`
included, so a check resolves a file's workspace itself
([Project layer](../spec/project-layer.md#workspaces)). "Facts file missing:
`{}`. Not valid JSON: exit 1 with one line, no check runs. Valid JSON that
breaks the schema: passed as is." A facts file that exists but cannot be read is
handled as one that is not valid JSON: exit 1 with one line that names the
reason, and no check runs.

**Exit codes and output.** "Missing or invalid lockfile: exit 1 with one line,
as verify does. No checks installed: exit 0 with one line." Any finding exits 1;
a usage error exits 2. "A check's console output is hidden, as for hook
modules." `keelson checks` and the runner's `checks` are the same code and print
the same text, and with `--json` the same data.

## Consequences

- A pre-commit hook runs one fixed line,
  `node .agents/keelson/runner.mjs checks --staged`, with no other tool. Git
  gives the files, from the index the commit uses.
- A check never opens a deleted file, and never gets a submodule's folder as a
  file. A check that must see deletions has to compare with git itself.
- An official pack whose release lacks a check script fails CI, with a finding
  that names the script, while its hooks keep failing open (ADR 0058).
- A check that loops costs a CI job at most 60 seconds, and a run of many checks
  takes about as long as its slowest one.
- A finding reads the same on every machine and in CI logs, such as
  `src/app.ts:12`; a check joins `root` and a file to open it.
- A check that needs a fact gets the facts file as it is, and reports a missing
  fact itself.
- A check cannot print to explain itself: what it has to say goes into a
  finding.

## Alternatives considered

- **Files as arguments** (`runner.mjs checks [file…]`): a pre-commit tool such
  as lint-staged supplies the list, and the runner does not call git. A
  repository then needs that tool for the pre-commit line.
- **Both `--staged` and file arguments**, together an error. More to build and
  test.
- **Install refuses an official pack whose manifest names a missing module or
  script, or verify reports it as an error.** Install would refuse a pack the
  validator only warns about.
- **No time limit.** A check that loops holds a commit or a CI job until the CI
  job's own limit.
- **10 seconds, as for hooks.** Too short for a check of a whole repository.
- **A check that cannot run is a runner error, not counted as a finding.** It
  would not show among the findings in the text or in `--json`.
- **A finding requires all three fields strictly.** A finding about a whole
  file, such as a missing test, has no line to give.
- **Absolute paths both ways, as for hooks.** Findings would differ from one
  machine to another, and in CI logs.
- **Absolute paths in, either form out.**
- **One check after another.** A run takes as long as all its checks together.
- **Fail open, with exit 0 and a warning, for `--staged` without git and for a
  facts file that is not valid JSON or cannot be read.** Checks would pass
  without running.
- **A check's console output passed to standard error.** The findings are the
  report; anything else a check prints is noise in CI logs.

## Related

- [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0031](0031-node-version-policy.md),
  [ADR 0056](0056-hooks-and-checks-in-the-lockfile.md),
  [ADR 0058](0058-hook-limit-and-mismatch-record.md)
- [Pack format](../spec/pack-format.md#checks), [CLI](../spec/cli.md#checks),
  [Lockfile and updates](../spec/lockfile-and-updates.md#where-verify-runs)
