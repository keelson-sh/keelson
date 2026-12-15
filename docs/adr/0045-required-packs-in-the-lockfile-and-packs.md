# ADR 0045: Required packs are recorded in the lockfile and added to `packs`

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

A pack's manifest may name packs it `requires`
([ADR 0022](0022-dependencies-by-name.md)). `add` installs them too, and
`remove` refuses while an installed pack requires the one removed. Two things
were not settled:

- **Where `requires` is recorded.** `pack.json` is not installed
  ([ADR 0035](0035-hash-inputs-consent-optional-facts.md)), and the lockfile had
  no field for it, so `remove` had nothing in the repository to read it from
  ([Lockfile and updates](../spec/lockfile-and-updates.md#open-questions)).
- **How a required pack is recorded in the keelson file.** `add myteam/a` may
  also install `myteam/b` because `a` requires it. The keelson file's `packs`
  lists packs added directly; whether `b` belongs there, and what happens to `b`
  when `a` is removed, was not said.

## Decision

- **Each lockfile pack entry has an optional `requires` list:** the packs the
  pack requires, as namespaced names resolved at install, such as
  `["official/git-guard", "myteam/notes"]`. A bare name in the manifest becomes
  the pack's own namespace; `official/<name>` stays as it is. The field is
  present only when the manifest requires something. `remove` reads it offline.
- **Stages 4 and 5 decide their own fields later.** The lockfile keeps no other
  manifest data for now: hook events, `match` patterns, check descriptions and
  MCP entries stay an open question.
- **A required pack is written into `packs` like a direct add.** When
  `add myteam/a` also installs `myteam/b` because `a` requires it, `b` goes into
  `packs`, and the plan says "required by myteam/a". Removing `a` later leaves
  `b` installed; the person removes `b` separately if they want.

## Consequences

- `remove` refuses while a dependant is installed using only the lockfile, with
  no network and no access to the source.
- Lockfile format 1 gains one optional field, and older lockfiles stay valid.
- The keelson file's `packs` names every pack installed outside a bundle,
  whether the person named it or a pack required it, so the keelson file alone
  says what the repository wants.
- A pack that was installed only because another required it stays after the
  dependant is removed. Nothing tracks orphans.

## Alternatives considered

- **Manifest subset now:** the lockfile entry keeps a copy of every manifest
  field keelson needs later (requires, hooks, checks, mcp). One format change,
  but it shapes stage 4–5 data before those stages are designed.
- **Install `pack.json` as a keelson-owned file listed in the lockfile.** Keeps
  all data, but changes ADR 0035's hash rule, which leaves `pack.json` out.
- **Re-read the source:** record nothing; `remove` fetches the dependants'
  manifests. No format change, but `remove` then needs network and source
  access.
- **Derived, auto-removed:** `b` is not written into `packs`; it is installed
  because `a` requires it, and removing `a` also removes `b` when nothing else
  requires it. Cleaner intent, but adds orphan tracking to `remove` and
  `update`.

## Related

- [ADR 0022](0022-dependencies-by-name.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md),
  [ADR 0038](0038-resolve-apart-from-install.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#the-lockfile),
  [CLI](../spec/cli.md#add), [Pack format](../spec/pack-format.md)
