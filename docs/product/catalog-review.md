# Catalog review and keelson-bench

Status: a proposal, partly built. The first slice is decided and built: the
catalog index, `keelson browse`, `find-packs` and `minKeelson`
([ADR 0100](../adr/0100-the-catalog-index.md),
[ADR 0101](../adr/0101-keelson-browse.md),
[ADR 0102](../adr/0102-find-packs.md),
[ADR 0103](../adr/0103-minkeelson-is-enforced.md)). The rest is under
discussion, and nothing else on this page is decided until it becomes an ADR;
[Order of work](#order-of-work) says where each part stands. Open questions are
numbered so answers can name them.

## Why

keelson's point for most people is not the CLI. It is finding the skills worth
using, among very many, and getting them into a project that every agent reads.
Before the first slice was built, the catalog was 23 packs in 5 bundles, 9 of
them adapted from four outside collections ([catalog](../catalog.md)). Three
things came out of the maintainer's tests on 2026-12-21:

- People do not know which skills exist, or which are good. A non-English
  project found no writing skills for its language.
- Adapting every skill by hand keeps quality high but grows the catalog slowly,
  and an adapted skill does not follow its upstream.
- Nothing shows which skill measurably helps. Directories rank by install count;
  papers measure curated skills on tasks built for them.

## The idea in one paragraph

The catalog stays the one registry. Each pack carries metadata (category,
language, stack), so `keelson browse` can show a tree such as
`writing/copywriting/fa`. Packs come in two tiers: curated (adapted, held to the
validator, what kickoff proposes) and upstream (installed unchanged from a
pinned commit, labelled third-party). A bot keeps upstream pins current through
reviewed pull requests. Bundles become roles. Kickoff and adopt propose packs
from the project's facts. A separate repository, keelson-bench, measures which
skills help: uplift over no skill, per agent and model, with deterministic
tests, and its scores show up in `keelson browse`.

## Parts

### 1. Pack metadata

- `category`: one of a fixed list, such as writing, development, design,
  planning, marketing, operations.
- `language`: for packs whose output is prose, the language they write, as a
  language tag (`en`, `fa`, `fr`). Absent for language-neutral packs.
- `stack`: exists today on packs and, since ADR 0098, on bundles.
- The tree is a view of this metadata. Pack names stay flat: they are the
  install identity and the tag name.

### 2. Two tiers

- **Curated:** what the catalog holds today. Adapted to keelson's bar
  ([ADR 0027](../adr/0027-adapt-third-party-skills.md)), validated strictly,
  with per-agent manual markers and facts. Kickoff and adopt propose only these.
- **Upstream:** a manifest that points at a skill in another repository by URL,
  path and commit, installed byte for byte. Labelled third-party everywhere.
  Validator findings on its content are warnings. Adding one takes minutes.
- A skill moves from upstream to curated when it is worth adapting, for example
  when the bench shows it helps.

### 3. The update bot

A scheduled job in the catalog repository checks each upstream pack's source for
a newer commit and opens a pull request that moves the pin, with the diff and
the catalog's checks. A merge releases a new version through the release
workflow; users get it with `keelson update`, which asks before a breaking one.

### 4. Role bundles

Bundles for roles, as a team would staff them: writer, developer, designer,
planner, marketer. Stack bundles stay as they are (ADR 0098).

### 5. `keelson browse`

A command that shows the catalog as the category and language tree, with each
pack's tier, description and install command, and later its bench score. It
reads the catalog's listing; it makes no model calls.

### 6. Proposals from facts

Kickoff's phase 6 and `adopt` propose packs from the facts: stack, interface
language (`language.ui`), kind of project. ADR 0099 started this in kickoff's
text; this part makes it data the CLI can read.

### 7. keelson-bench

From the maintainer's bench plan:

- A separate repository. The CLI keeps its promise: no model calls, no
  telemetry. Evals never run in CI; they run on a machine the maintainer
  controls, and results are committed.
- Uplift, not pass rate: each task runs with and without the skill, at least
  three times each, and the score is the difference with a confidence interval,
  for one (skill, agent, agent version, model).
- Deterministic verifiers only. Throwaway containers, because skills can ship
  scripts.
- Skills referenced by catalog entry (URL and commit), so upstream packs are
  benchable from the start.
- Versioned task sets; the next set stays private until the current one is
  retired.
- MVP: one category, about 10 tasks, 5 to 8 skills, Claude Code and Codex, a
  static site; shown to a few developers before it is announced.

## First slice: the index, `browse` and finding packs from the agent

Draft, from the answers to Q9 to Q15. Under review.

### `catalog.json`

A file beside `packs/` in a source (under the content root when
`keelson-source.json` names one), format number 1. It holds only what a person
decides; `browse` reads descriptions, bundles, stacks and invocation from the
packs at the same commit, and versions from the tags (Q26):

```json
{
  "schema": 1,
  "categories": {
    "planning": "Shaping an idea: interviews, briefs, backlogs",
    "development": "Building and fixing software",
    "design": "How a product looks and feels",
    "writing": "Copy and documents",
    "marketing": "Search, conversion and measurement"
  },
  "roles": {
    "developer": "Builds and fixes the software",
    "writer": "Writes the product's words",
    "designer": "Shapes how it looks and feels",
    "planner": "Turns ideas into plans",
    "marketer": "Brings people to it"
  },
  "packs": {
    "copywriting": { "category": "writing", "roles": ["writer", "marketer"] },
    "persian-typography": {
      "category": "writing",
      "roles": ["writer", "designer"],
      "languages": ["fa"]
    }
  },
  "listed": [
    {
      "name": "example-skill",
      "repository": "https://github.com/acme/skills",
      "path": "skills/example-skill",
      "commit": "<40 hex>",
      "license": "MIT",
      "category": "design",
      "roles": ["designer"],
      "description": "..."
    }
  ]
}
```

- **Languages (Q28):** a pack whose facts read `language.ui` or `language.prose`
  is shown as writing in the project's language; `languages` is kept by hand
  only for a pack whose craft is specific to some languages.
  `persian-typography` above is an example, not a pack that exists.
- **`listed` (Q29):** outside skills, from the official index only, shown as a
  link with their licence. They are not installable with keelson yet (Q11).
- **Checks:** a schema in the CLI, a JSON Schema in `schemas/`, and
  `keelson validate <source>` checks the file: every pack has an entry, every
  entry names a pack that exists and a category and roles from the lists.
  Unknown fields are warnings, so later additions do not break older CLIs.
- **Sources (Q27):** the official catalog and local folders. Another source is
  named in `browse` with no index.

### `keelson browse`

```
keelson browse [--category <name>] [--role <name>] [--language <tag>] [--json]
```

- Reads `catalog.json` from each source in the keelson file, or from the
  official catalog when there is no keelson file, with one shallow fetch of the
  source's default branch, read from git's object store as tags are. The index
  is for display only: installing still resolves tags and checks hashes.
- Shows the tree, category first, then each pack with its description, its
  bundles, whether it is installed, and its install command; then the listed
  outside skills, marked as not installable with keelson, with their link.
- `--language fa` shows packs for `fa` and packs for `any`.
- A source without `catalog.json` is named, with no packs shown.
- With `--json`, one document: the merged index, with `installed` and `source`
  on each entry.

### Finding packs from the agent

`find-packs` (Q31), a manual skill in `core`, so a person who does not read an
English terminal can ask their agent in their own words. It runs
`keelson browse --json`, filtered by the project's facts (`language.ui`, the
stack, the kind of project), explains the options in the user's language, and
adds what the user picks with `keelson add`. The entry block lists it with the
other manual skills, so the agent suggests it when someone asks whether a skill
exists for something (ADR 0093). Kickoff's phase 6 uses `keelson browse --json`
in place of reading the catalog README.

### Also before the first publish

- `minKeelson` enforced (Q9).
- The refusal for a pack that does not parse says what a catalog user can do:
  update keelson, or report it to the source.

### Review of the first slice (Fable, 2026-12-21)

Changes the draft above needs, checked against the code:

- **Reading the default branch** is a second way of reading a source, which ADR
  0096 rejected; the `browse` ADR must answer that. It is buildable: a shallow
  fetch of `HEAD` and the existing commit reader need no branch name. A local
  folder source is read from disk.
- **The branch runs ahead of the tags.** Until the release workflow tags a
  merge, the index can name a pack or version `add` cannot find. `browse` takes
  each pack's version, and whether it is installable, from the source's tags, as
  `add` does.
- **The format needs an owner in the CLI:** a schema, a generated JSON Schema
  and a check in `keelson validate`. The reader keeps unknown fields as
  warnings, as the facts file does, so later additions such as bench scores do
  not break older CLIs.
- **Untrusted text.** Text from an index is printed, and with `--json` reaches
  an agent with no plan step in between, a path for prompt injection keelson
  does not have today. Identifiers, tags, commits, URLs and licences get
  patterns; control, escape and bidi-override characters are stripped before
  printing; lengths are capped; each entry says whether its source is official;
  the skill treats descriptions as data.
- **`installed` is more than yes or no:** installed (with version and the bundle
  it came through), forked, or declined, so nothing is proposed twice.
- **`browse` is read-only,** like `list` and `outdated`: no plan, no question; a
  "reading" line goes to standard error in a terminal only. Without a keelson
  file, the printed command adds the source first.

Answered from the docs and code:

- **Q20. Where is `catalog.json` when `keelson-source.json` names a root?**
  Beside `packs/`, under the content root (pack-format.md, source layout).
- **Q21. Is the index cached?** No: nothing is stored outside the repository
  (cli.md, common behavior). Each run fetches.
- **Q22. The `--json` shape?** As `list --json`: arrays, names with their
  namespace, a `source` with name, location and kind, `unverified`, and
  `unreachable` entries as `adopt` reports them.
- **Q23. Exit codes?** `2` for a positional argument; `1` when no source can be
  read, with nothing on standard output under `--json`; one unreachable source
  among several gets a line and does not change the code, as in `adopt`.
- **Q24. An unknown `--category` or `--role`?** Refused, naming the known ones,
  as `--bundles` does.
- **Q25. The discovery skill: manual or auto?** Manual: it writes, and adding an
  auto skill is a major version (ADR 0018). Its description ends in a "Use when"
  sentence for the entry block (ADR 0093). It reads only fixed fact keys:
  `language.ui`, `language.prose`, `project.kind`, `stack.manifests`. An agent
  has no terminal, so it shows `add`'s plan and runs it with `--yes` after the
  user's yes.

For the maintainer:

- **Q26. What does a person keep in `catalog.json`?** Answered by the maintainer
  on 2026-12-21: only the hand-kept data (categories, roles, each pack's
  category, roles and language tags, and the listed skills); `browse` reads
  descriptions, bundles and stacks from the packs at the same commit.
- **Q27. Which sources have an index in the first slice?** Answered by the
  maintainer on 2026-12-21: the official catalog and local folders; other
  sources are named with no index.
- **Q28. Languages.** Answered by the maintainer on 2026-12-21: "writes in the
  project's language" is derived from a pack's facts (`language.ui` or
  `language.prose`) and shown as such; hand-kept tags only for packs whose craft
  is specific to a language.
- **Q29. Listed outside skills.** Answered by the maintainer on 2026-12-21: a
  link (with name, description and licence), from the official index only.
- **Q30. Reach in adopted repositories.** Answered by the maintainer on
  2026-12-21: the skill is in `core`, and `adopt` names it at its end, as it
  names `discover`.
- **Q31. The skill's name.** Answered by the maintainer on 2026-12-21:
  `find-packs`.

## Order of work

Status on 2026-12-21, built while the maintainer was away; each step's decisions
are in the ADRs named.

1. **Done: the first slice.** `catalog.json`, `keelson browse`, `find-packs` and
   `minKeelson` (ADRs 0100 to 0103), in keelson PR #24 and catalog PR #10.
   `browse` on the live catalog shows 25 packs in five categories.
2. **Done: the first language pack and the first listed skills.**
   `persian-writing`, indexed with `languages: ["fa"]` (catalog PR #11), and
   five outside skills for bug fixing and TDD in `listed` (catalog PR #12).
3. **Started: keelson-bench**, at
   [github.com/keelson-sh/keelson-bench](https://github.com/keelson-sh/keelson-bench):
   formats, three self-checked bug-fixing tasks, a Podman verifier, a runner for
   Claude Code and Codex in host mode, the statistics, and one trial run set of
   four cheap runs. Container mode waits for API keys with a spending limit.
4. **Next:** harder bench tasks (the first is too easy to show any uplift), the
   MVP runs, the evidence file in the catalog, and more categories and languages
   in the catalog.

## Open questions

Answered from the docs and code:

- **Q1. Do unknown manifest fields break older CLIs?** Yes. Every manifest and
  bundle object rejects an unknown field (ADR 0033, `src/formats/manifest.ts`),
  and an invalid manifest does not install. The message tells the user to fix
  the pack's source, which a catalog user cannot do.
- **Q2. Is `minKeelson` enforced?** No. The manifest schema accepts it and
  nothing else reads it, although ADR 0015 names it, with the format number, as
  the contract between the CLI and the catalog. A published 0.1.0 can never be
  told to upgrade.
- **Q3. Can an upstream pack be hashed and verified like any other?** Yes, if
  its files are copied into a source at the pinned commit and tagged (ADR 0018,
  ADR 0048); not if the manifest only points at another repository.
- **Q4. Would upstream packs in the official catalog get script consent or the
  unverified label?** No: trust follows the source URL (ADR 0017).
- **Q5. Do unchanged upstream skills install from a non-official source today?**
  No: any validator error refuses the install from such a source
  (`src/cli/install-plan.ts`); only the official source is report-only.
- **Q6. Does adding a field to the 23 manifests need 23 releases?** Yes: a
  manifest change counts as content (`src/validator/version-checks.ts`).
- **Q7. Can `browse` show bench scores without a service?** Only from data
  committed in a source (ADR 0016).
- **Q8. Do stack bundles show in `init`?** No (ADR 0098).

For the maintainer, most blocking first:

- **Q9. What makes 0.1.0 forward-compatible?** Answered by the maintainer on
  2026-12-21: keelson is not published until this review's work is finished, so
  no install can break, and new fields go into the format once their shape is
  designed. `minKeelson` is still enforced before the first publish, since ADR
  0015 promises it.
- **Q10. Where does browse metadata live?** Answered by the maintainer on
  2026-12-21: in a catalog index file, `catalog.json` at the catalog's root,
  checked by its CI. Packs do not change; a category change needs no release.
- **Q11. The upstream tier: install it, or list it?** Answered by the maintainer
  on 2026-12-21: list now, install later. `catalog.json` lists good outside
  skills as pointers (repository, path, commit, licence), so `browse` shows them
  and the bench can test them; an installable community source follows once
  `browse` shows demand. Q13 and Q14 wait until then.
- **Q12. Order against v1.** Answered by the maintainer on 2026-12-21: the index
  (`catalog.json`), `keelson browse` and the in-agent discovery skill first,
  then the first publish; the bench and the rest after v1's remaining done
  criteria.
- **Q13. Copied upstream content and manual markers** (only if Q11 is b).
  Install skills as upstream ships them, show their passive cost, and accept
  only skills under the 350-character description warning; or add markers at
  release (then the files are modified, and Apache-2.0 needs a change notice).
  Recommended: as upstream ships them.
- **Q14. The bot** (only if Q11 is b). A scheduled job that opens an issue
  listing new upstream commits, and a script the maintainer runs; a person
  reviews every pin move; a 7-day cooldown and one batched pull request per
  upstream per month. Recommended: that, with no new write credential.
- **Q15. Role bundles.** Answered by the maintainer on 2026-12-21: no new
  bundles; each entry in `catalog.json` names its roles, and `browse` filters by
  role.
- **Q16 to Q19** concern the bench, which comes after v1's remaining done
  criteria (Q12). They wait for the bench's own design, with the recommendations
  below as its starting point.
- **Q16. Where bench results live.** Recommended: the bench repository, with a
  generated `evidence.json` in the catalog keyed by pack version and content
  hash, so a stale score shows as stale.
- **Q17. Bench baseline and invocation.** No skill, or ADR 0030's plain prompt
  stating the same goal; the skill invoked by name, or left to the agent.
  Recommended: the task text as the plain prompt, invoked by name, and the
  agent's own trigger rate reported apart.
- **Q18. Mapping results to ADR 0030's status.** Store measurements per agent
  and model, derive the four words by a rule fixed before the runs, and show the
  rows for the agents in the repository's keelson file. Remove a skill only when
  it hurts on every measured agent.
- **Q19. Categories with no deterministic verifier** (writing, design,
  marketing). Recommended: they stay `untested`, and the page says so.

## Review notes

Two reviews by separate agents, both on 2026-12-21: Opus checked the page
against the ADRs, the bench plan and the live catalog; Fable then checked Opus's
findings against the code. Where they disagreed, the code decided.

- **Order of work.** Forward compatibility must be settled before 0.1.0 is
  published (Q1, Q2, Q9); the taxonomy itself need not be. The smallest first
  slice: before 0.1.0, `minKeelson` enforced, `meta`, and a refusal message a
  catalog user can act on; after, `catalog.json` and `keelson browse [--json]`
  with one shallow fetch, and a test of whether `copywriting` already writes
  good Persian before any Persian pack is written. No tier, bot or bench yet.
- **`stack` is not a category.** It is the validator's allow-list for names a
  pack's text may mention; the tree needs its own data.
- **Language is mostly a filter.** `copywriting` writes any language through
  `language.ui`, but about a third of it is English phrasing patterns, so
  whether a Persian pack is needed is a test, not an assumption.
- **The upstream tier is harder than it looked.** In the official catalog it
  would be trusted as official (Q4); in a community source it would be refused
  on the first validator error (Q5). The bench plan itself rules out a second
  registry and hosting skills, and ADR 0027 already leaves unchanged collections
  to the skills CLI, whose skills keelson's sync copies for every agent. Listing
  upstream skills in the index answers discovery first.
- **Licences are checked per folder:** some collections mix licences by folder.
- **The bot needs no new credential** if it only opens issues and the maintainer
  runs the pin moves; "almost real-time" and "reviewed by one person" cannot
  both hold.
- **Non-technical, non-English users** will not read an English terminal tree.
  Discovery for them belongs in the agent: a manual skill in `core` that runs
  `keelson browse --json` and explains the choices in the user's language.
- **The bench can score development only:** writing, design and marketing have
  no deterministic verifier. With 30 runs per condition, similar skills will not
  separate; the MVP is about 540 runs, and scores expire with each agent
  release. Bench containers need network and an API key while running untrusted
  scripts: an egress allow-list and a low-limit key.
