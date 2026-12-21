# ADR 0098: Stack bundles wait for the stack

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

`init` lists every bundle of the official catalog but `core`
([ADR 0096](0096-init-lists-the-catalogs-bundles.md)). Two of them were for one
stack, under names that did not say so: `backend` held the Python and Django
rule, and `web-frontend` the TypeScript and React rules. Testing the 0.1.0
tarball, the maintainer ticked them at `init` and found Django and React rules
in a project whose stack was not decided yet. Kickoff decides the stack in phase
4 and proposes the matching bundle in phase 6, and `adopt` suggests a pack whose
`detect` finds the stack's files; `init` was the one place that offered a stack
before it was known.

## Decision

- **A `stack` field in `bundle.json`**, optional: a non-empty list of distinct
  lowercase names of the technologies the bundle is for, such as
  `["python", "django"]`. The validator checks it under `bundle-field`. A bundle
  without it is one any project can use.
- **`init` lists only bundles without a `stack`.** `--bundles` may still name a
  stack bundle, for a script that knows its stack.
- **Kickoff and `adopt` add stack bundles.** Kickoff's phase 6 proposes the
  bundle for the stack decided in phase 4; `adopt` suggests a bundle whose
  packs' `detect` finds the stack's files, as before.
- **The catalog renames the two stack bundles** to say their stack:
  `web-frontend` becomes `typescript-react` and `backend` becomes
  `python-django`, each with its `stack`. Their setup packs follow the
  `<bundle>-setup` convention ([ADR 0089](0089-bundle-setup-packs.md)):
  `typescript-react-setup` and `python-django-setup`. A pack and a bundle share
  one name space in a source, so the `python-django` pack becomes `django`.
- The old names' 0.1.0 tags are deleted, as the 1.x tags were
  ([ADR 0097](0097-versions-below-1-0-0.md)); otherwise `init` would list
  `backend` and `web-frontend` as bundles without a stack.

## Consequences

- `init` offers `software-engineering` and `websites-marketing`, neither tied to
  a stack. A new project gets its stack's rules from kickoff, after the person
  has chosen the stack.
- A bundle name now says its stack, so a later `go`, `rails` or `vue` bundle
  sits beside the existing ones.
- `testing` stays in `python-django` for now, though it is not about one stack;
  where it belongs is part of the catalog review to come.

## Alternatives considered

- **Derive a stack bundle from its packs' `detect`.** Rejected: implicit, and a
  stack pack without `detect`, such as a setup pack, would let its bundle into
  `init`'s list.
- **Keep offering them, with clearer names only.** Rejected: the stack would
  still be chosen before kickoff decides it.
- **Keep the pack name `python-django`, and name the bundle differently**, such
  as `django-stack`. Rejected by the maintainer: the bundle names
  `typescript-react` and `python-django` read the same way.

## Related

- [ADR 0089](0089-bundle-setup-packs.md)
- [ADR 0096](0096-init-lists-the-catalogs-bundles.md)
- [ADR 0097](0097-versions-below-1-0-0.md)
- [Pack format](../spec/pack-format.md#bundles)
