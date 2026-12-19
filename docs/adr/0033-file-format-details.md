# ADR 0033: File format details for format 1

- **Status:** Superseded in part by
  [ADR 0076](0076-notice-file-optional-for-apache-origins.md): `noticeFile` is
  required only when the upstream has a NOTICE file
- **Date:** 2026-12-15

## Context

Building the schemas for the manifest, bundle, keelson file, lockfile and facts
file (roadmap stage 1) needed details the design left open: how a manifest names
a dependency in its own source, the shape of `origin`, naming rules for
everything but packs and skills, how strict each file is about fields it does
not know, the value formats in the lockfile, and how skill and rule frontmatter
is parsed.

## Decision

- **Schemas are written once, in TypeScript.** A small schema language in the
  CLI validates each file into findings with a rule id, a line and a one-line
  fix, and also generates the JSON Schema files in `schemas/`, which ship in the
  package for editors. Only checks JSON Schema can express go in that language;
  checks across fields, such as a namespace that must be a declared source, are
  separate code. A test fails when the committed JSON Schema files are stale,
  and another runs Ajv and the CLI's validators over every fixture and requires
  them to agree.
- **One naming rule.** Every name (pack, bundle, skill, rule, hook id, check id,
  MCP server name, long-fact name, agent id, source name) matches
  `^[a-z0-9]+(-[a-z0-9]+)*$` and has at most 64 characters, the Agent Skills
  format's own rule. A rule file is `rules/<name>.md`; hooks and checks are
  `.mjs` files under `hooks/` and `checks/`.
- **Dependencies.** In `requires` and `suggests`, a bare name is a pack in the
  same source and `official/<name>` is a pack in the official catalog. Any other
  namespace is an error, because a namespace is the consuming repository's
  choice and a source cannot know it. This keeps
  [ADR 0022](0022-dependencies-by-name.md)'s direction rule checkable.
- **Origin.** `origin` has `repository`, `path`, `commit`, `license` (SPDX),
  `modified` (always `true`), `licenseFile`, and `noticeFile`, which is required
  when the license is `Apache-2.0`. The upstream texts keep their own files,
  separate from the pack's own license, because the two can differ
  ([ADR 0027](0027-adapt-third-party-skills.md)).
- **Acknowledged overlap.** A skill entry may carry `overlaps`, a list of skill
  names whose trigger overlap it acknowledges. The validator's trigger-overlap
  check reads it.
- **Unknown fields.** A field a format does not define is an error in the
  manifest, bundle, keelson file and lockfile, so the format number keeps its
  meaning. In the facts file it is a warning: agents write into that file at run
  time and the key set grows with CLI releases. Known facts keys are
  type-checked. A workspace entry holds fact groups and `docs`, never `schema`,
  and workspaces do not nest.
- **Format number.** Every file carries `schema: 1`. A larger number stops
  validation with one finding that says to upgrade.
- **Value formats.** Content hashes are 64 lowercase hex characters; commits are
  40 or 64; `writtenBy` is `keelson <semver>`; `agentTable` is a date; paths are
  relative, with `/`, and have no `.` or `..` part. Licenses are checked as SPDX
  expression syntax, not against the SPDX list.
- **Not yet fixed.** `detect` accepts only `{ "anyFile": [...] }` until adopt
  settles its shape. Agent ids in the keelson file are checked against the agent
  table from stage 4. Which files and paths go into a pack's content hash, and
  what a per-file hash in the lockfile covers, are decided in stage 2, together
  with any lockfile entry for script consent.
- **Frontmatter is full YAML.** Skills and rules carry YAML frontmatter, and
  adapted third-party skills can use any YAML. The CLI parses it with `yaml`
  (eemeli/yaml), its one runtime dependency: pinned, no dependencies of its own,
  no install script, ISC license. The runner never parses YAML.
- **keelson's own JSON is parsed by its own parser,** which records the line of
  every value and key for findings and reports duplicate keys, which
  `JSON.parse` silently drops.

## Consequences

- Editors can validate pack manifests and keelson's files from the shipped
  schemas, and the schemas cannot drift from the CLI.
- A team source's packs can depend on each other and on official packs without
  knowing what a consuming repository calls the source.
- A newer CLI that adds a field must raise the format number, or the field is an
  error for older CLIs. `minKeelson` covers features that do not need a new
  format number.
- One runtime dependency in the CLI. A hand-written YAML subset would reject
  valid frontmatter in adapted skills.

## Alternatives considered

- **JSON Schema with Ajv at run time.** One source of truth, but Ajv adds four
  dependencies and its generic errors would need mapping to rule ids and fixes.
- **TypeScript validators only.** No editor support for pack authors.
- **Namespaced dependency names only.** A team source would hard-code the name
  one consuming repository happened to choose.
- **Fixed file names for upstream license texts.** One more convention to
  remember; explicit paths say where the texts are.
- **Unknown facts keys as errors.** An agent's improvised key, or a file from a
  newer CLI, would break the file for everyone.

## Related

- [ADR 0022](0022-dependencies-by-name.md),
  [ADR 0027](0027-adapt-third-party-skills.md),
  [ADR 0032](0032-build-and-test-foundations.md)
- [Pack format](../spec/pack-format.md),
  [Project layer](../spec/project-layer.md),
  [Lockfile and updates](../spec/lockfile-and-updates.md)
