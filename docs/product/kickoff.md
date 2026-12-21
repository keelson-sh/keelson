# Kickoff

Kickoff is a skill, run by the user's own agent, that finds out what the user
actually wants before any code exists, writes it down in the repository, and
gets the project scaffolded. Then it ends.

- **It runs in the user's agent.** The CLI makes no model calls. The interview
  uses the user's own model and subscription
  ([ADR 0003](../adr/0003-kickoff-runs-in-the-users-agent.md)).
- **The user starts it.** It is a `manual` skill. `init` installs it in the core
  bundle, whichever other bundles the person picks, and prints how to start it
  (see [Start a new project](user-journeys.md#start-a-new-project)).
- **It is built from parts that stand alone.** The questioning technique is the
  `grilling` pack, which kickoff requires. The backlog is a separate pack
  ([ADR 0026](../adr/0026-first-backlog-is-optional.md)).
- **It loads one phase at a time.** Each phase is a separate file in the skill
  folder, and the agent reads only the phase it is in, so a long interview does
  not carry every phase's instructions in context. The pattern follows pstack's
  single mode that routes to playbooks.
- **It leaves no method behind.** When kickoff ends, the team works however it
  likes, with packs installed. See [positioning](positioning.md).

## How it asks

The rules adapt the grilling skill from mattpocock/skills.

- **Every question carries a recommended answer,** worded so that "yes" accepts
  it.
- **Facts are the agent's job, and decisions are the user's.** The agent looks
  up what can be looked up and never asks the user for it. It never decides for
  the user.
- **Nothing is assumed silently.** Whatever the agent could not ask is listed in
  the project brief under "Assumed", where the user confirms or corrects it.
- **Play it back.** After the user describes something, the agent restates it in
  its own words and asks for a yes or a no.

How many questions come at once depends on the [audience mode](#audience-mode).

## Phases

| Phase                | What happens                                                                                                                                                                                                                                           | Complete when                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| 0. Gauge             | Two or three opening questions: what kind of thing this is (game, software, website, dashboard), how much the user has built before, and how big it is meant to be.                                                                                    | The agent has said which audience mode and depth mode it will use, and the user agreed.                           |
| 1. Goal              | The user describes the idea. The agent plays it back, and pushes back where the description and the stated purpose do not fit.                                                                                                                         | The user said yes to one paragraph: what it is, who it is for, and what a first version must do.                  |
| 2. Scenarios         | The agent walks through concrete scenarios, one person doing one thing step by step, and asks about the edges: what happens when it fails, when there is no data, when two people do it at once. New domain words go into the glossary as they appear. | Each scenario has a yes, and every edge case raised is decided or deferred on purpose.                            |
| 3. Show              | For anything with a visible surface, the agent builds two or three throwaway [mocks](#mocks) and the user reacts.                                                                                                                                      | One variant is chosen, or a mix is described, and what was rejected and why is written down.                      |
| 4. Decisions         | Everything an engineer settles before starting: stack, hosting, data, sign-in, payments, languages, and so on. The agent works through a checklist for this kind of project.                                                                           | No checklist item is unanswered. Each is decided, defaulted with the user's agreement, or deferred with a reason. |
| 5. Write-up          | The agent writes the project brief, the decision log, the glossary and the facts file.                                                                                                                                                                 | The user read the project brief and said yes to it.                                                               |
| 6. Scaffold          | The agent runs the stack's official generator, adds the bundles that fit, and applies their conventions.                                                                                                                                               | The project's dev command runs. The agent ran it and saw it work, and did not merely report success.              |
| 7. Backlog, optional | A separate skill, offered at the end.                                                                                                                                                                                                                  | The user accepted or declined it.                                                                                 |

A phase is never skipped because the user seems to know what they want. That
impression is how the wrong thing gets built. A phase can be short.

The glossary and the decision log are written as words and decisions come up,
and a progress file in `.kickoff/` records each finished phase, so an interview
can stop and continue in a later session
([ADR 0079](../adr/0079-kickoff-scratch-folder-resume-and-scaffold.md)).

## Modes

The two modes are set in phase 0 and are independent: an engineer with a weekend
idea gets technical and small.

### Audience mode

Audience mode can change at any time during the interview.

|                   | Plain                                                                            | Technical                                              |
| ----------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------ |
| For               | Someone who has not built software                                               | An engineer                                            |
| Questions         | One at a time                                                                    | The whole open set at once, numbered, as grilling does |
| Technical choices | A recommended default with a one-sentence reason. The user says yes or asks why. | Direct choices with trade-offs                         |
| Words             | Everyday language. A domain term is explained once and added to the glossary.    | The usual terms                                        |

### Depth mode

Depth mode scales the work to the project.

|                    | Small (a weekend)                                | Full (a real product)                                         |
| ------------------ | ------------------------------------------------ | ------------------------------------------------------------- |
| Scenarios          | Two or three                                     | As many as the product has distinct uses, usually five to ten |
| Mocks              | Only if the look is the point                    | Yes, for each main screen or flow                             |
| Decision checklist | Defaults throughout, shown as one list to accept | Each item discussed                                           |
| Brief              | One page                                         | Two to three pages                                            |

## Mocks

People react to something they can see far better than they answer questions
about it. A mock exists to get that reaction.

- **Form depends on the kind of project.**

  | Project                      | Mock                                                                                                  |
  | ---------------------------- | ----------------------------------------------------------------------------------------------------- |
  | Website, app or dashboard    | One self-contained HTML file per variant, with no build step and no dependencies, opened in a browser |
  | Game                         | A storyboard, or the smallest playable sketch of the core loop                                        |
  | Command-line tool or library | An invented transcript or usage example                                                               |

  Invented data is labelled as invented.

- **Variants differ in one thing that matters,** such as the flow, the layout or
  the tone. Three variants of the same idea in different colors teach nothing.
- **Mocks are thrown away.** They are written to kickoff's scratch folder,
  `.kickoff/`, which ignores itself, and deleted when kickoff ends
  ([ADR 0079](../adr/0079-kickoff-scratch-folder-resume-and-scaffold.md)). The
  chosen one is described in the project brief. A mock never becomes the
  codebase: the project is built from the official generator.
- **Mocks are small.** A mock that takes long to build is already a prototype,
  and the user starts defending it.

## Output documents

Kickoff registers every document in the facts file's `docs` map, so skills find
them later (see [project layer](../spec/project-layer.md)).

The interview is held in the user's language. The documents are written in the
language recorded as `language.prose` in the facts file.

The documents are small files in folders, each folder with a `README.md` index,
so none grows into one long file
([ADR 0099](../adr/0099-small-indexed-documents.md)):

| File                                           | Contents                                           | Written                          |
| ---------------------------------------------- | -------------------------------------------------- | -------------------------------- |
| `docs/README.md`                               | The map of the documents (`docs.index`)            | Always                           |
| `docs/product/README.md`                       | The brief, as the user confirmed it (`docs.brief`) | Always                           |
| `docs/product/scenarios/<name>.md`             | One confirmed scenario each                        | Always                           |
| `docs/product/brand.md`                        | Assets, colours, type, images, tone (`docs.brand`) | For anything people see          |
| `docs/decisions/README.md`, `<nnnn>-<slug>.md` | The decision index, and one file per decision      | Always                           |
| `docs/glossary.md`                             | Domain terms                                       | Always                           |
| `.agents/project/facts.json`                   | Short project facts                                | Always                           |
| `docs/work/planned/first-milestone/README.md`  | First-milestone task list (`docs.backlog`)         | Only if the user accepts phase 7 |

### The brief

```
# <name>
## What it is            the paragraph the user confirmed
## Who it is for
## Scenarios             one line each, linked to its file
## Not in the first version
## Chosen look and flow  from the mocks, with what was rejected and why
## Assumed               whatever was not asked, for the user to confirm
## Open questions
```

### Decisions

One short file per decision, never rewritten; a changed decision is a new file
that names the one it replaces. The index lists each with its number, title,
date and status:

```
# 0007: payments go through the provider's hosted checkout

Date: 2027-01-12
Status: decided
Why: no card data touches our server, and the shop is small.
Rejected: a custom payment form (compliance work), cash on delivery only.
```

### The brand

Asked in phase 3, before the mocks: the assets that exist, colours, type for the
interface language and its script, the style of images, the tone of voice, and
sites the user likes. An answer the user did not give is listed as open.

### `docs/glossary.md`

One entry per domain term:

```
**Order** — a customer's confirmed purchase. Not a cart, which is unconfirmed.
Avoid: "transaction".
```

### `.agents/project/facts.json`

The facts file, in the format given in the
[project layer reference](../spec/project-layer.md).

### The first backlog

An ordered list for the first milestone, in `docs/work/planned/`. Each task has
a one-line outcome and how to tell it is done. When building starts, its folder
moves to `docs/work/in-progress/`.

## Handoff to scaffolding

Phase 6 turns the confirmed decisions into a running project.

1. The agent proposes the stack's official generator and runs it after a yes.
   keelson ships no starter templates
   ([ADR 0004](../adr/0004-official-generators-for-scaffolding.md)).
2. The agent runs `keelson add` for the bundles that fit the stack, and proposes
   packs for the other facts the interview settled, such as writing in the
   interface language.
3. The agent applies the bundles' conventions (lint presets, formatter config,
   CI workflows): for each bundle it added, it follows the bundle's setup skill,
   `<bundle>-setup`, when that skill is installed
   ([ADR 0089](../adr/0089-bundle-setup-packs.md),
   [catalog](../catalog.md#bundle-setup-packs)). The CLI does not install
   conventions; the files they touch belong to the project. For a bundle without
   a setup skill, the generator's own setup stays, the agent writes the
   `commands` facts from what the generator produced, and it adds the CI step
   that runs `verify` after a yes. The generator writes into the folder beside
   keelson's files without replacing any of them
   ([ADR 0079](../adr/0079-kickoff-scratch-folder-resume-and-scaffold.md)).
4. The agent runs the project's dev command and confirms it works.

## First backlog (optional)

After scaffolding, kickoff offers one more step: a short ordered list of small
tasks, each sized for one session, covering the first milestone only, written to
`docs/work/planned/first-milestone/README.md`. There is no task tracking, no
phases and no orchestration.

The backlog skill is its own pack, `first-backlog`, so it can be measured and
removed on its own without touching the interview
([ADR 0026](../adr/0026-first-backlog-is-optional.md)). It is the first
candidate for a behavior eval: the backlog skill against a plain "plan the first
steps from this brief" prompt, on the same briefs (see
[validator](../spec/validator.md)).

## Out of scope

- Planning past the first milestone, tracking tasks or running the build. The
  agent's own plan mode and the team's own habits take over.
- Writing product code. Scaffolding is the generator's output plus conventions.
- Interviewing for a feature in an existing project. The `grilling` pack does
  that on its own.

## Known limitations

- **The agent sets the ceiling.** The same skill runs on many agents and models,
  and a weak model asks worse questions and builds worse mocks. The watched v1
  test runs on one agent and records which agent and model were used (see
  [roadmap](../roadmap.md)).
- **Interview fatigue.** A user who is asked too much stops answering carefully.
  Depth mode is the control, and the skill offers to stop a phase when the
  answers get shorter.
- **Overlap with agent plan modes.** Agent OS retired its spec writing and task
  breakdown on the grounds that agents' plan modes now do them, and the same
  pressure applies to kickoff (see [positioning](positioning.md)). The backlog
  is the most exposed part, which is why it is a separate pack and the first
  eval candidate.
