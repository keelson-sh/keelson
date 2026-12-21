# Catalog review and keelson-bench

Status: proposal, under discussion. Nothing on this page is decided until it
becomes an ADR. Open questions are numbered so answers can name them.

## Why

keelson's point for most people is not the CLI. It is finding the skills worth
using, among very many, and getting them into a project that every agent reads.
The catalog today is 23 packs in 5 bundles, 9 of them adapted from four outside
collections ([catalog](../catalog.md)). Three things came out of the
maintainer's tests on 2026-12-21:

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

## Order of work

1. Publish keelson 0.1.0 (in progress).
2. Decide this page's open questions; one ADR per decision.
3. Build parts 1, 2, 5 and 6 in the CLI and the catalog; part 3 in the catalog.
4. Catalog content: survey sources per category and language, add upstream
   entries, adapt the best.
5. keelson-bench MVP.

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

- **Q9. What makes 0.1.0 forward-compatible, before it is published?**
  - (a) Enforce `minKeelson` only: smallest; every later field forces an
    upgrade.
  - (b) Enforce `minKeelson`, and add an open `meta` object to manifests and
    bundles whose contents 0.1.0 does not check and that never changes what
    installs or runs: descriptive data never forces an upgrade.
  - (c) As (b), and warn instead of refusing on unknown top-level fields: fails
    open; a typo such as `requries` installs without its dependency.
  - (d) Add `category` and `language` now: rushed shape, and 23 releases.
  - Recommended: (b), about half a day, and no taxonomy decision needed now.
- **Q10. Where does browse metadata live?**
  - In each manifest (or `meta`): travels with the pack; a release per change.
  - A catalog index file, `catalog.json` at the catalog's root, checked by its
    CI: no releases; the category list is data in it.
  - Recommended: the index.
- **Q11. The upstream tier: install it, or list it?**
  - (a) No installable tier yet: the index lists upstream skills as pointers
    (URL, commit, licence), the same entries the bench needs; ADR 0027 already
    leaves unchanged collections to the skills CLI.
  - (b) A community source, plus a CLI change that refuses only on safety errors
    (symlinks, paths, secrets, size).
  - (c) The official catalog with a flag: official trust for unreviewed content.
  - Recommended: (a) now, (b) once browse shows demand.
- **Q12. Order against v1.** The roadmap's v1 done criteria do not include any
  of this. Options: all of it now; all after the v1 criteria; the index and
  `browse` now, the rest after. Recommended: the last.
- **Q13. Copied upstream content and manual markers** (only if Q11 is b).
  Install skills as upstream ships them, show their passive cost, and accept
  only skills under the 350-character description warning; or add markers at
  release (then the files are modified, and Apache-2.0 needs a change notice).
  Recommended: as upstream ships them.
- **Q14. The bot** (only if Q11 is b). A scheduled job that opens an issue
  listing new upstream commits, and a script the maintainer runs; a person
  reviews every pin move; a 7-day cooldown and one batched pull request per
  upstream per month. Recommended: that, with no new write credential.
- **Q15. Role bundles.** Recommended: no new bundles; a role can be a filter in
  the index.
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
