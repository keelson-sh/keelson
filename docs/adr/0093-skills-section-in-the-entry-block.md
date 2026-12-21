# ADR 0093: A skills section in the entry block

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Most users never name a skill: they write a request, and the agent has to pick
the skill whose description fits. The real sessions of 2026-12-21 sent four
plain requests (a bug, a feature, test-first work, a review) to an `init`
project with the recommended set, each in a fresh session:

- Kimi Code (K3, low effort) picked the right skill 4 times of 4. Claude Code
  with Sonnet and Codex with its default model, both at low effort, picked it 2
  times of 2.
- The small models did not: Claude Code with Haiku picked 1 of 4, and Codex with
  gpt-6-luna 0 of 4. They read the rule index in `AGENTS.md` every time, but did
  not look at the skills.
- Asked "I want to start a new website project for a bakery. Help me plan it.",
  no agent mentioned `kickoff`. It is a `manual` skill, so the agents that
  honour the marker do not show it to the model at all.

The entry block in `AGENTS.md` is the one text every agent reads, and it said
nothing about skills.

## Decision

- **A "Skills" section** follows "Project facts" in the entry block when
  `.agents/skills/` holds a skill. Its first sentence: "Before you start any
  task, check whether one of the skills in `.agents/skills/` fits it, even when
  the user does not name a skill. If one fits, load it (or read its `SKILL.md`)
  first and follow it." It names the folder and the file, so an agent without a
  skill tool knows where to look.
- **Manual skills are listed** after "These skills run only when the user asks
  for one by name. When a request fits one, suggest it by name and say what it
  does:", one line each, `- <name> — <when>`. `<when>` is the last sentence of
  the skill's description that starts with "Use ", which skill descriptions end
  with by convention, or the whole description when none does. The agent
  suggests the skill; it does not run it, so `manual` keeps its meaning.
- **The section is generic.** keelson names no pack in it. `kickoff` is listed
  because it is a manual skill that is installed, as is any other.
- The section is part of the block, so its hash, verify and the runner's sync
  cover it as they cover the rest
  ([ADR 0041](0041-keelsons-generated-files.md)).

## Consequences

- In the same shop project, Codex with gpt-6-luna then loaded `fix-bug` and
  `implement-feature` for the bug and the feature request, 2 of 2. Claude Code
  with Haiku still did not; the larger models were not affected.
- Haiku answered the bakery request with "Say 'run kickoff' and I'll start it":
  the manual skill is found without being run.
- The section costs about 190 tokens in every session with the recommended set's
  four manual skills (760 bytes), and about 50 with none. `keelson list` counts
  packs' skills and rules, not the entry block, so its total does not show it.
- Every project's `AGENTS.md` block changes on the next writing command, and the
  expected adapter fixtures hold the section.

## Alternatives considered

- **A kickoff line only, or an always rule in the kickoff pack.** Rejected: it
  fixes one skill, and keelson's block would name a pack, or every pack with a
  manual skill would need its own rule.
- **List every skill in the block.** Rejected: agents already list `auto` skills
  to the model, and the descriptions would sit in the context twice.
- **Make kickoff `auto`.** Rejected: kickoff is a long interview that writes
  files; it should start only when the person asks for it, which is why it is
  manual.

## Related

- [ADR 0041](0041-keelsons-generated-files.md)
- [ADR 0049](0049-project-owned-skills-and-rules-in-stage-4.md)
- [Adapters](../spec/adapters.md#entry-files-and-rules)
