# ADR 0040: Name collisions refuse the install until adopt settles the choice

- **Status:** Superseded in part by
  [ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md): a collision with
  project-owned content is asked about; two packs sharing a name are still
  refused
- **Date:** 2026-12-15

## Context

Skill and rule folders are flat, so a skill or rule name is unique in a
repository whatever source it came from
([ADR 0007](0007-flat-native-layout.md)). When a pack's skill or rule name is
already used by another installed pack, or by project-owned content, the spec
says install stops and asks which to keep, and that nothing is replaced without
confirmation
([Lockfile and updates](../spec/lockfile-and-updates.md#conflicts)). It does not
say what the choices are, what each one removes, or how they are worded. Roadmap
stage 2 installs packs and needs an answer now; adopt, in stage 6, meets the
same question for every skill a repository already has.

## Decision

- **Stage 2 detects every skill or rule name collision,** with another installed
  pack or with project-owned content, **names both sides in the plan, and
  refuses the install:** the command exits non-zero and writes nothing.
- The same holds for any other path the pack installs to, such as its folders
  under `.agents/keelson/`, when another installed pack uses it or a file there
  does not belong to the pack.
- **The ask-which-to-keep flow and its choices are settled with adopt in
  stage 6.** Until then the spec's open questions record it.

## Consequences

- No install ever replaces another pack's files or project-owned content.
- A person who wants the pack's skill removes or renames the other side first,
  then adds the pack again.
- The spec's "asks which to keep" is not built yet; the Conflicts table says
  what keelson does now.

## Alternatives considered

- **Ask: cancel or replace.** Interactive runs offer cancel, or replace (remove
  the other pack entirely, or overwrite the project-owned files);
  non-interactive runs refuse. Complete now, but replacing project-owned files
  from a prompt is the riskiest path and its wording is not designed yet.

## Related

- [ADR 0002](0002-read-only-packs-and-project-layer.md),
  [ADR 0007](0007-flat-native-layout.md),
  [ADR 0014](0014-team-content-is-project-owned.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#conflicts),
  [Pack format](../spec/pack-format.md#skills), [Roadmap](../roadmap.md)
