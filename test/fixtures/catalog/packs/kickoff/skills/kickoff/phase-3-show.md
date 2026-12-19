# Phase 3: Show

People respond to something they can see far better than they answer questions
about it. A mock exists to get that reaction, and then it is thrown away.

## Whether to build mocks

Build mocks for anything with a visible surface: for full depth, one set for
each main screen or flow; for small depth, only if the look is the point. When
you build none, the phase still runs: say why there are none and what the brief
will say instead, and ask for a yes. A phase is never skipped.

## The form follows the kind of project

| Project                      | Mock                                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| Website, app or dashboard    | One self-contained HTML file per variant, with no build step and no dependencies, opened in a browser |
| Game                         | A storyboard, or the smallest playable sketch of the core loop                                        |
| Command-line tool or library | An invented transcript or usage example                                                               |

## Building them

- **Two or three variants** of the same screen or flow.
- **Each variant differs in one thing that matters:** the flow, the layout, the
  tone, what comes first. Three variants of one idea in different colors teach
  nothing. Before you build, name the one thing each variant changes, and say it
  to the user.
- **Small.** Minutes each, not hours. A mock that takes long to build is already
  a prototype, and the user starts defending it. No real data, no back end, no
  working sign-in.
- **Invented data is labelled as invented,** on the mock itself, so nobody takes
  a made-up price or name for a decision.
- **Use the scenarios' words** from phase 2 and the glossary, in the language of
  the product's interface when the user has named one.
- **Where they go:** `.kickoff/mocks/`, one file or folder per variant, named
  for what differs (`a-one-page-order.html`, `b-step-by-step-order.html`). Never
  anywhere else in the repository.

A mock is not the design. Do not run a full design process on it; the real
interface is designed after scaffolding, with the project's design skill if it
has one.

## Getting the reaction

Tell the user how to open each variant: the path, and in plain mode, what to
double-click or paste into the browser. Then ask what they like and dislike in
each, and which one is closer. A mix is a fine answer: play the mix back as a
description and ask for a yes. When the reaction changes an earlier answer,
reopen that scenario or the goal and say so.

## Complete when

One variant is chosen, or a mix is described, and what was rejected and why is
written down in the progress file, for the brief's "Chosen look and flow". Keep
the mocks until kickoff ends. Then read
[phase-4-decisions.md](phase-4-decisions.md).
