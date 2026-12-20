# ADR 0034: Validator rule ids and the details of its checks

- **Status:** Superseded in part by
  [ADR 0086](0086-product-names-in-their-own-casing.md): company and product
  names are matched in their own casing, and some phrases are skipped
- **Date:** 2026-12-15

## Context

The validator spec lists its checks, but building `keelson validate` (roadmap
stage 1) needed details it left open: stable rule ids, the exact `manual`
markers, how a fact is spotted in text, how a link into another pack is told
apart from a broken one, how trigger overlap is measured and acknowledged, how
the catalog's CI asks for the strict overlap rule, the syntax of an exemption,
the starting values of every pattern check, the fields of `keelson-source.json`,
and which version checks belong to `validate`.

## Decision

- **Rule ids.** Every finding carries a stable kebab-case rule id, listed in
  [Validator](../spec/validator.md) and in one registry in the CLI. A test fails
  if a rule has no failing fixture or is missing from the spec. The fixture
  source passes every rule.
- **Manual markers,** as each agent documents them:
  `disable-model-invocation: true` in the frontmatter (Claude Code, Cursor);
  `opencode/autoinvoke: false` under the frontmatter's `metadata` (OpenCode);
  and `agents/openai.yaml` in the skill folder with
  `policy: { allow_implicit_invocation: false }` (Codex). A `manual` skill has
  all three; an `auto` skill has none set to the manual value. Agents whose
  marker is unknown need nothing.
- **Facts in text.** A short fact is its key in inline code (`commands.test`); a
  key in a fact group outside the fixed set is an error. A long fact is
  `docs.<name>` in inline code, and `facts.reads` lists the bare name. A hook or
  check that contains a key also counts as naming it. There is no place yet for
  an optional short fact; that is a later question.
- **Links resolve as installed.** A pack's `skills/` and `rules/` mirror
  `.agents/`, so links resolve as if the pack root were `.agents/`. A link onto
  a skill or rule the pack does not have is a link into another pack: checked
  fully when the whole source is validated, and reported as `link-unchecked` (a
  warning) when that pack cannot be seen. A link that leaves `skills/` and
  `rules/` is unresolved, because it would not resolve once installed.
- **Trigger overlap** is the Jaccard similarity of the two descriptions' word
  sets, common words removed, at 0.5 or more. A skill entry's `overlaps`
  acknowledges a pair; both entries must. The overlap is a warning, and an error
  under `keelson validate --strict`, which the catalog's CI uses.
- **Exemptions.** `<!-- keelson-ignore <rule-id>: <reason> -->` in Markdown, or
  the same after `//` or `#` in a script, exempts the next line, or its own line
  when it trails text. A rule id and a reason are required. Only the pattern
  rules can be exempted: `stated-command`, `stack-name`, `product-name`,
  `fact-unknown`, `fact-unlisted` and `secret`. A malformed or unused exemption
  is a warning, and the report counts the ones applied.
- **Starting values** for every pattern check and threshold live in one module
  in the CLI: tokens are UTF-8 bytes divided by 4; commands, stack and tool
  names, and company and product names are curated lists matched as whole words,
  ignoring case, with everyday English words left out; secrets are well-known
  token shapes plus a long literal assigned to a key, token or password; a
  sentence is conditional when it has "if", "when" or "unless".
- **Implicitly listed files.** `pack.json`, `README.md` and `NOTICE.md` at a
  pack's root need no listing.
- **Rules have structure.** A rule has a one-line `description` and exactly one
  of `applies-to` or `always: true`, and no other key.
- **`keelson-source.json`** is
  `{ "schema": 1, "root": "<path>", "name": "<name>" }`, with `root` and `name`
  optional, `name` never `official`, and no other field.
- **Across a source,** the validator also checks name collisions between packs
  and bundles, that bundles list existing packs and no bundles, and that bare
  dependency names exist.
- **Version checks are built in stage 3,** with `release` and tag listing,
  because they compare against the previous tag. `keelson validate <path>` reads
  files only.
- **Exit codes:** `0` with no error, `1` with an error, `2` when the path is
  neither a pack nor a source or the command line is wrong.

## Consequences

- Findings can be filtered, exempted and tracked by id across CLI versions.
- Validating one pack alone cannot check its links into other packs; the
  source's CI validates the whole source.
- Every pattern check will sometimes be wrong. The exemption syntax and the
  counted report keep that visible, and the lists are tuned in one place.
- A strict catalog is one flag away, without a setting in the source.

## Alternatives considered

- **Markers as the adapter docs first wrote them,** with Codex's key at the top
  of `openai.yaml` and OpenCode's at the top of the frontmatter. Neither agent
  reads them there.
- **Long facts as bare backticked names.** A long fact missing from
  `facts.reads` could not be caught unless it was one of the convention names.
- **Cross-pack links as errors when the pack cannot be seen.** A team pack
  linking to an official skill could never pass.
- **Exemptions listed in the manifest by line number.** The numbers drift with
  every edit.
- **Strictness set in `keelson-source.json`.** A source-file setting the format
  did not have, where a flag in CI is enough.

## Related

- [ADR 0022](0022-dependencies-by-name.md),
  [ADR 0030](0030-static-checks-now-evals-later.md),
  [ADR 0033](0033-file-format-details.md)
- [Validator](../spec/validator.md), [Pack format](../spec/pack-format.md),
  [Adapters](../spec/adapters.md), [CLI](../spec/cli.md#validate)
