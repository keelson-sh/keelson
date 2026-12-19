# ADR 0073: Licenses of the Anthropic and Vercel skills in the launch set

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The [launch set](../catalog.md#launch-set) has three packs whose upstream
licenses were not confirmed: `frontend-design` and `webapp-testing` from
anthropics/skills, and the `react` pack's best-practice and composition skills
from vercel-labs/agent-skills. Until they were confirmed, nothing derived from
them could be published ([catalog](../catalog.md#upstream-licenses),
[risks](../risks.md#open-questions)).

Checked through GitHub on 2026-12-19:

- anthropics/skills has no license file at its root, but the
  `skills/frontend-design` and `skills/webapp-testing` folders each carry their
  own `LICENSE.txt` with the Apache License 2.0. Neither folder has a NOTICE
  file.
- vercel-labs/agent-skills has no license file. Its README's License section
  says "MIT", and each skill's `SKILL.md` front matter says `license: MIT`. No
  copyright notice appears anywhere.

The MIT license asks that its copyright and permission notice stay with every
copy. With no notice upstream, a pack could only ship a notice keelson wrote
itself.

## Decision

- **`frontend-design` and `webapp-testing` are adapted under Apache 2.0.** Each
  pack ships the skill folder's `LICENSE.txt` unchanged and a prominent
  statement that its files were changed from the upstream. There is no upstream
  NOTICE file to carry. The manifest's `origin` names the upstream repository,
  path and commit ([pack format](../spec/pack-format.md)).
- **The `react` pack's skills are written fresh from the idea.** Nothing is
  taken from vercel-labs/agent-skills. The pack's rule was already to be written
  fresh ([ADR 0028](0028-write-rules-and-skills-fresh.md)).

## Consequences

- The open question in [risks](../risks.md#open-questions) is closed, and the
  [upstream licenses](../catalog.md#upstream-licenses) table records the result
  and its date.
- The `react` pack has no `origin` and ships no upstream license text.
- If vercel-labs/agent-skills later adds a license file with a copyright notice,
  adapting its skills can be proposed again in a new ADR.

## Alternatives considered

- **Adapt the Vercel skills as MIT** with the standard MIT text naming the
  upstream owner, citing the README and the front matter. Rejected: the notice
  would be one keelson wrote, not one the upstream published, which is too thin
  a basis for redistributing changed copies in a public catalog.
- **Write all three packs fresh.** Rejected: the Anthropic skills carry a clear
  per-folder Apache 2.0 license, and adapting them under it is what
  [ADR 0027](0027-adapt-third-party-skills.md) allows.

## Related

- [ADR 0027](0027-adapt-third-party-skills.md)
- [ADR 0028](0028-write-rules-and-skills-fresh.md)
- [Official catalog](../catalog.md#licensing-and-attribution)
