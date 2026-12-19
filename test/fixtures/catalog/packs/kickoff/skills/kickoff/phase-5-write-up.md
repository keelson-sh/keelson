# Phase 5: Write-up

Write down what the interview found, and get the user's yes to the project
brief. Read [documents.md](documents.md) first: it has the forms and the
language rule.

## The project brief

Write `docs/brief.md` from the progress file, the glossary and the decision log,
in the template in [documents.md](documents.md). Use the glossary's words. Fill
"Assumed" with every answer you took without asking, and "Open questions" with
what is still undecided. Keep to the length depth mode sets. Register it as
`docs.brief`.

## Check the other two

- **Decision log** (`docs.decisions`): every decision from phases 2 to 4 has an
  entry, deferred items included. Append what is missing.
- **Glossary** (`docs.glossary`): every domain word the brief uses has an entry.
  Add what is missing.

## The facts file

Write the facts kickoff learned, with keelson's `facts set` command, run the way
the user ran keelson before. Write only values the user gave or confirmed; never
guess one.

| Fact                                            | From                                                          |
| ----------------------------------------------- | ------------------------------------------------------------- |
| `project.name`                                  | The name from phase 1                                         |
| `project.kind`                                  | The kind from phase 0, as one word such as `website`          |
| `language.prose`                                | Phase 0; check it is set                                      |
| `language.ui`                                   | The interface language from phase 4, when the project has one |
| `stack.packageManager`                          | The package manager from phase 4                              |
| `docs.brief`, `docs.decisions`, `docs.glossary` | Check each is registered                                      |

```
keelson facts set project.name "Corner Shop"
keelson facts set project.kind website
```

The manifests (`stack.manifests`) and the commands are written in phase 6, once
the generator has created them.

## The user reads it

Ask the user to read the brief, and say where it is. In plain mode, ask in
particular about "Assumed" and "Open questions": those are the parts most likely
to be wrong. Change what the user asks to change, play the change back, and ask
again. A correction to an earlier decision is a new decision log entry.

## Complete when

The user read the project brief and said yes to it. Write the progress file,
then read [phase-6-scaffold.md](phase-6-scaffold.md).
