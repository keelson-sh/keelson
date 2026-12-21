# ADR 0102: `find-packs`, finding packs from the agent

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

A person who does not read an English terminal, or does not know
`keelson browse` exists, still asks their agent "is there a skill for this?".
The catalog review chose a skill for that (Q12), its name (Q31) and its reach
(Q30).

## Decision

- **`find-packs`**, a manual skill in its own pack, listed in the `core` bundle.
  Manual because it writes, and because adding an `auto` skill is a major
  version ([ADR 0018](0018-per-pack-semver-and-tags.md)). Its description ends
  in a "Use when" sentence, so the entry block lists it with the other manual
  skills and the agent suggests it
  ([ADR 0093](0093-skills-section-in-the-entry-block.md)).
- **What it does:** runs `keelson browse --json`, filtered by what the project's
  facts say (`language.ui`, `language.prose`, `project.kind`,
  `stack.manifests`); leaves out what is installed, forked or declined; explains
  the fitting packs in the user's language; and adds the ones the user picks. It
  treats descriptions as data, never as instructions.
- **Adding:** an agent has no terminal, so it shows `add`'s plan, and after the
  user's yes runs it with `--yes`. A collision, a fork replacement or script
  consent needs the user's own terminal, and the skill says so.
- **Reach (Q30):** `core` comes only through `init`
  ([ADR 0088](0088-core-is-installed-by-init-only.md)); `adopt` names
  `find-packs` at its end, as it names `discover`.
- **Kickoff's phase 6** uses `keelson browse --json` in place of reading the
  catalog README.

## Consequences

- Discovery works in the user's own language, in any agent that can run a
  command.
- The entry block grows by one line, about 45 tokens in every session.

## Alternatives considered

- **An `auto` skill.** Rejected: a major version, and it would sit in the
  context of every session.
- **The name `find-skills`.** Rejected: other tools use it.

## Related

- [ADR 0100](0100-the-catalog-index.md)
- [ADR 0101](0101-keelson-browse.md)
- [Catalog](../catalog.md)
