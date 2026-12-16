---
description: "How the docs and ADRs are written. Read before editing Markdown in docs/ or the README."
paths:
  - "docs/**/*.md"
  - "README.md"
  - "AGENTS.md"
  - ".agents/**/*.md"
---

# Writing docs

- Plain English, present tense, short sentences. Say what keelson does, not what
  it might do. No marketing words.
- Each term has one meaning, defined in `docs/spec/concepts.md`. Use it in that
  meaning everywhere.
- Link the ADR that explains a decision, and the spec page that defines a term
  or format.
- Prettier formats Markdown: tables are aligned and prose is wrapped at 80
  columns. Run the format command (`commands.format`) rather than wrapping by
  hand.
- ADRs follow the template in `docs/adr/README.md`. Record the reasons and the
  rejected options. An accepted ADR is not rewritten: a new ADR supersedes it.
- Do not create new Markdown pages unless the user asks. Decisions go into ADRs
  and the spec pages they change; code contracts go into doc comments.
