# Phase 0: Gauge

Find out enough to choose how to run the interview. Ask two or three opening
questions, in the user's language, one at a time, since no mode is set yet:

1. What kind of thing is this: a website, an app, a dashboard, a game, a
   command-line tool, a library, something else?
2. How much have you built before: never, a little, or is it your work?
3. How big is it meant to be: a weekend project, or a real product people will
   rely on?

## The languages

Read `language.prose` in the facts file. When it is set, use it. When it is not,
ask which language the project's documents should be written in, and recommend
the language the user is writing in. Write the answer at once, since documents
are written from phase 2:

```
keelson facts set language.prose <code>
```

Use keelson's `facts set` command, run the way the user ran keelson before.

## Choose the modes

The two modes are independent: an engineer with a weekend idea gets technical
and small.

**Audience mode** sets how you ask. It can change at any time.

|                   | Plain                                                                        | Technical                                              |
| ----------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| For               | Someone who has not built software                                           | An engineer                                            |
| Questions         | One at a time                                                                | The whole open set at once, numbered, as grilling does |
| Technical choices | A recommended default with a one-sentence reason; the user says yes or why.  | Direct choices with trade-offs                         |
| Words             | Everyday language. A domain term is explained once and added to the glossary | The usual terms                                        |

**Depth mode** scales the work to the project.

|                    | Small (a weekend)                                | Full (a real product)                                         |
| ------------------ | ------------------------------------------------ | ------------------------------------------------------------- |
| Scenarios          | Two or three                                     | As many as the product has distinct uses, usually five to ten |
| Mocks              | Only if the look is the point                    | Yes, for each main screen or flow                             |
| Decision checklist | Defaults throughout, shown as one list to accept | Each item discussed                                           |
| Brief              | One page                                         | Two to three pages                                            |

Say which audience mode and which depth mode you will use, each with a
one-sentence reason drawn from the answers, and what that means for the user:
how you will ask, and roughly how many scenarios, mocks and decisions to expect.
Ask for a yes. Depth mode changes later only with the user's yes.

## Complete when

You have said which audience mode and depth mode you will use, and the user
agreed. Write the progress file, with the kind of project and the interview
language, then read [phase-1-goal.md](phase-1-goal.md).
