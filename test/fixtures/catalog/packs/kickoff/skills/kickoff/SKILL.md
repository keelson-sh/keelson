---
name: kickoff
description:
  Runs the kickoff interview for a new project. Finds out what the user wants
  before any code exists, writes the project brief, decisions, glossary and
  facts, and scaffolds the project with its stack's official generator, one
  phase at a time. Use when the user asks to run kickoff or to start a new
  project from an idea.
disable-model-invocation: true
metadata:
  opencode/autoinvoke: false
---

# Kickoff

Find out what the user actually wants before any code exists, write it down in
the repository, and get the project scaffolded. Then stop. Kickoff leaves no
method behind: afterwards the team works however it likes.

## How you ask

Ask every question the way the [grilling skill](../grilling/SKILL.md) says. Read
it before your first question and follow it for the whole interview. Kickoff
adds three things to it:

- **The style comes from the audience mode** set in phase 0. Plain: one question
  at a time. Technical: the whole open set as a numbered round. The user can
  change the audience mode at any time; switch at once when they ask or when the
  answers show the mode does not fit.
- **Languages.** Hold the interview in the user's language. Write every document
  in the language recorded as `language.prose`.
- **Assumed answers** go under "Assumed" in the project brief.

## Rules for every phase

- **One phase at a time.** Each phase has its own file in this folder. Read a
  phase's file when you enter that phase, and not before.
- **A phase is never skipped,** however sure the user seems of what they want.
  That impression is how the wrong thing gets built. A phase can be short.
- **A phase ends at its "Complete when".** Say that it is complete, then write
  the progress file before you open the next phase.
- **Write as you go.** Glossary words and decisions are written when they come
  up, in the forms in [documents.md](documents.md), and each document is
  registered in the facts file's `docs` map when it is first written.
- **Watch for fatigue.** When the answers get shorter, offer to stop the current
  phase and list what is left as assumed or open. Depth mode is the main
  control: keep to it.
- **Running keelson.** Run `keelson` when it is installed, otherwise
  `npx --yes @keelson-sh/keelson`; `--yes` keeps npx from stopping to ask. A
  bare `npx keelson` fetches an unrelated package.
- **Scratch files** go only in `.kickoff/` at the repository root: the progress
  file and the mocks. Create it with a `.gitignore` inside that holds the single
  line `*`, so it ignores itself. Never edit the project's own `.gitignore` for
  it.

## Start or resume

- **`.kickoff/progress.md` exists:** the interview was interrupted. Read the
  progress file, then the documents it names. Play back where things stand: the
  phase reached, the modes, what was agreed and what is open. Continue from
  there after a yes.
- **No progress file, but a project brief (`docs.brief`) exists:** kickoff has
  already run here. Say so and ask whether to run it again. Replace nothing
  without a yes.
- **Otherwise:** create `.kickoff/` as above and start phase 0.

## Phases

| Phase        | File                                         | Complete when                                                                             |
| ------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 0. Gauge     | [phase-0-gauge.md](phase-0-gauge.md)         | You said which audience and depth mode you will use, and the user agreed.                 |
| 1. Goal      | [phase-1-goal.md](phase-1-goal.md)           | The user said yes to one paragraph: what it is, who it is for, what a first version does. |
| 2. Scenarios | [phase-2-scenarios.md](phase-2-scenarios.md) | Each scenario has a yes, and every edge case raised is decided or deferred on purpose.    |
| 3. Show      | [phase-3-show.md](phase-3-show.md)           | One variant is chosen, or a mix described, and what was rejected and why is written down. |
| 4. Decisions | [phase-4-decisions.md](phase-4-decisions.md) | No checklist item is unanswered: each is decided, defaulted with a yes, or deferred.      |
| 5. Write-up  | [phase-5-write-up.md](phase-5-write-up.md)   | The user read the project brief and said yes to it.                                       |
| 6. Scaffold  | [phase-6-scaffold.md](phase-6-scaffold.md)   | The project's dev command runs, and you ran it and saw it work.                           |
| 7. Backlog   | below                                        | The user accepted or declined it.                                                         |

## Phase 7 and the end

Offer a first backlog: a short ordered list of one-session tasks for the first
milestone. If the first-backlog skill is installed, run it after a yes
([first-backlog](../first-backlog/SKILL.md)). When it is not installed, say that
it can be added with `keelson add official/first-backlog`, and offer to add it.
It writes `docs/work/planned/first-milestone/README.md` and registers it as
`docs.backlog`; a declined backlog leaves no file.

Then end kickoff: delete `.kickoff/`, list the files written, and ask the user
to review them and commit, or to ask you to. Do not commit without that.

## Out of scope

- Planning past the first milestone, tracking tasks or running the build.
- Writing product code. The scaffold is the generator's output plus conventions,
  and a mock never becomes the codebase.
- Interviewing for a feature in an existing project: the grilling skill does
  that on its own.
