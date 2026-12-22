# Official catalog

The official catalog is the set of packs that keelson's maintainers publish in
`keelson-sh/keelson-catalog`. The CLI treats it as one git source among others
([ADR 0015](adr/0015-separate-cli-and-catalog-repos.md),
[ADR 0016](adr/0016-curated-catalog-plus-git-sources.md)). This page lists what
the catalog contains at launch, what follows later, what stays out, and the
rules for adapting and licensing third-party content.

The packs in the bundle tables are candidates. Each upstream skill is read in
full before it is adapted, and the [launch set](#launch-set) is the subset that
ships in v1.

## Principles

- **Small first.** The launch catalog is the smallest set that meets the
  [v1 done criteria](roadmap.md#v1-done-criteria), and it grows from use.
  (gstack, for comparison, installs ten of its 66 skills by default and
  publishes why.)
- **Adapted, not mirrored.** A third-party skill enters only when it is worth
  having and has been rewritten to pass the validator
  ([ADR 0027](adr/0027-adapt-third-party-skills.md)).
- **One skill per pack,** unless skills only work together
  ([ADR 0006](adr/0006-small-packs-and-bundles.md)).
- **Everything starts as untested.** Every pack ships with the evidence status
  "untested" until evals exist
  ([ADR 0030](adr/0030-static-checks-now-evals-later.md),
  [validator](spec/validator.md)).
- **keelson's own rules and skills are written fresh.** Where a row says
  "written fresh", the pack is written from scratch, or adapted from a
  third-party source whose license allows it, after comparing the best community
  options for the topic ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md)).

## Bundles and candidate packs

Packs are grouped into bundles
([ADR 0006](adr/0006-small-packs-and-bundles.md)). Adding a bundle subscribes
the repository to it ([ADR 0021](adr/0021-bundles-are-subscriptions.md)).

### `core`

Installed by `init`. `adopt` does not offer it; `keelson add official/core` adds
it to an existing repository
([ADR 0088](adr/0088-core-is-installed-by-init-only.md)).

| Pack                 | What it is                                                                                                                                                                                                                                                             | Source / license                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `kickoff`            | The kickoff interview ([kickoff](product/kickoff.md)). Manual. Requires `grilling`.                                                                                                                                                                                    | New                                                                  |
| `grilling`           | The questioning technique, usable on its own                                                                                                                                                                                                                           | mattpocock/skills (MIT)                                              |
| `first-backlog`      | The optional backlog step after kickoff ([ADR 0026](adr/0026-first-backlog-is-optional.md)). Manual. Suggested by `kickoff`.                                                                                                                                           | New                                                                  |
| `discover`           | Reads a codebase and drafts project-owned rules for its conventions ([adopting an existing repo](product/user-journeys.md)). Manual.                                                                                                                                   | New. The idea comes from Agent OS's discover-standards.              |
| `read-only-guard`    | An edit hook that tells the agent when it edited a pack-owned file, a file a lockfile pack entry lists, that the edit will fail verify and that changing it means forking its pack ([read-only enforcement](spec/lockfile-and-updates.md#preventing-violations-early)) | New                                                                  |
| `working-agreements` | Three rules: decisions made with the user are written into the repository, the agent asks instead of guessing, and the project's documents stay small files in indexed folders ([ADR 0099](adr/0099-small-indexed-documents.md))                                       | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md)) |
| `find-packs`         | Finds packs that fit the project in the catalogs it uses, explains them in the user's language and adds the ones the user picks ([ADR 0102](adr/0102-find-packs.md)). Manual.                                                                                          | New                                                                  |

### `software-engineering`

Installed by `init` when the person ticks it in the bundles list, or with
`init --bundles software-engineering`
([ADR 0096](adr/0096-init-lists-the-catalogs-bundles.md)). Otherwise
`keelson add official/software-engineering` adds it.

| Pack                    | What it is                                                                                                                                                                                                          | Source / license                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `git-guard`             | A hook that blocks the git commands of the [lose-work set](#git-guards-lose-work-set) and a push to the default branch. The first real test of hooks across agents ([ADR 0024](adr/0024-canonical-hook-events.md)). | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md)), after mattpocock/skills' git guard (MIT) |
| `fix-bug`               | Reproduce, find the root cause, fix, prove it                                                                                                                                                                       | Superpowers' systematic-debugging (MIT) or mattpocock's diagnosing-bugs (MIT)                                  |
| `implement-feature`     | Build a change from a named data shape                                                                                                                                                                              | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                           |
| `tdd`                   | Test-first development                                                                                                                                                                                              | Superpowers (MIT)                                                                                              |
| `code-review`           | Asking for and responding to review. Its skill is named `review-loop`, because Claude Code ships a built-in `/code-review` command.                                                                                 | Superpowers (MIT)                                                                                              |
| `prove-it-works`        | Verify against the real artifact before calling a task done                                                                                                                                                         | Superpowers' verification-before-completion (MIT); the same idea appears in pstack                             |
| `to-spec`, `to-tickets` | Turn a conversation into a spec, and a spec into tracker tickets. Manual.                                                                                                                                           | mattpocock/skills (MIT)                                                                                        |
| `correct`               | Turn a repeated agent mistake into a check, at the highest level that works                                                                                                                                         | pstack (MIT)                                                                                                   |
| `verify-skill`          | Generate a project-owned skill that proves the app behaves                                                                                                                                                          | pstack's create-verification-skill (MIT)                                                                       |
| `engineering-quality`   | A rule: a definition of done in proportion to the change                                                                                                                                                            | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                           |
| `writing-for-agents`    | How to write skills, rules and entry files                                                                                                                                                                          | mattpocock/skills (MIT)                                                                                        |

### `typescript-react`

A stack bundle, `"stack": ["typescript", "react"]`: `init` does not list it;
kickoff proposes it once the stack is decided, and `adopt` suggests its packs
from the repository ([ADR 0098](adr/0098-stack-bundles.md)).

| Pack                                         | What it is                                                                                                                                                                                                       | Source / license                                                                                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript`                                 | Rule                                                                                                                                                                                                             | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                                                                                                            |
| `react`                                      | Rule, plus one skill, `react-components`, for writing and reviewing components ([ADR 0006](adr/0006-small-packs-and-bundles.md))                                                                                 | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md), [ADR 0073](adr/0073-licenses-of-the-anthropic-and-vercel-skills.md)); the skill's idea comes from vercel-labs/agent-skills |
| `frontend-design`                            | Design guidance that rejects generated-looking defaults                                                                                                                                                          | Anthropic's skill (Apache 2.0, [ADR 0073](adr/0073-licenses-of-the-anthropic-and-vercel-skills.md))                                                                                             |
| `webapp-testing`                             | Drive a real browser to test a web app, with a Playwright MCP entry                                                                                                                                              | Anthropic's skill (Apache 2.0, [ADR 0073](adr/0073-licenses-of-the-anthropic-and-vercel-skills.md))                                                                                             |
| `semantic-html`, `break-ui`, `mobile-native` | Markup, worst-case data, mobile browser quirks                                                                                                                                                                   | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md)); Emil Kowalski's skills (MIT) for `break-ui` and `mobile-native`                                                           |
| `storybook`                                  | Rule and a stories skill                                                                                                                                                                                         | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                                                                                                            |
| `typescript-react-setup`                     | The bundle's [setup pack](#bundle-setup-packs). Manual. Sets up ESLint, Prettier, `tsc` in strict mode and a CI workflow that runs the project's check and keelson's `verify`, and writes `testing-conventions`. | New                                                                                                                                                                                             |

### `python-django`

A stack bundle, `"stack": ["python", "django"]`, offered the same way
([ADR 0098](adr/0098-stack-bundles.md)). `rust`, `error-reporting` and
`interface-design` are candidates for other bundles.

| Pack                  | What it is                                                                                                                                                                                              | Source / license                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `django`              | Rule                                                                                                                                                                                                    | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                     |
| `rust`                | Rule                                                                                                                                                                                                    | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                     |
| `testing`             | Rule: what to test and how coverage is judged. Reads `testing-conventions` when present; the project's file wins where they differ ([ADR 0090](adr/0090-testing-conventions-is-a-shared-long-fact.md)). | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                     |
| `error-reporting`     | Rule for error reporting and tracing                                                                                                                                                                    | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md)), vendor-neutral or as a Sentry pack |
| `interface-design`    | Compare a small and a wide API shape before coding                                                                                                                                                      | Written fresh ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md))                                     |
| `python-django-setup` | The bundle's [setup pack](#bundle-setup-packs). Manual. Sets up ruff, pytest and the same CI workflow as `typescript-react-setup`, and writes `testing-conventions`.                                    | New                                                                                                      |

### `websites-marketing`

| Pack                                       | What it is                 | Source / license       |
| ------------------------------------------ | -------------------------- | ---------------------- |
| `copywriting`, `copy-editing`              | Page copy                  | Marketing Skills (MIT) |
| `seo-audit`, `site-architecture`, `schema` | Search and site structure  | Marketing Skills (MIT) |
| `cro`, `analytics`                         | Conversion and measurement | Marketing Skills (MIT) |

### `dashboards`

A sub-bundle of the frontend packs. It has no content yet. It starts as the
`typescript-react` packs plus one new skill on presenting data, which is still
to be written.

### Bundle setup packs

A bundle's setup, the tool conventions a new project gets when the bundle is
added, lives in its own manual pack named `<bundle>-setup`, with one skill of
the same name. The bundle lists the pack
([ADR 0089](adr/0089-bundle-setup-packs.md)).

- In phase 6, kickoff follows the `<bundle>-setup` skill of each bundle it
  added, when that skill is installed
  ([kickoff](product/kickoff.md#handoff-to-scaffolding)).
- A setup pack writes the `testing-conventions` long fact and lists it in
  `facts.writes`
  ([ADR 0090](adr/0090-testing-conventions-is-a-shared-long-fact.md)).
- The skill picks the CI system from the CI files first (GitHub Actions for
  `.github/workflows/`, GitLab CI for `.gitlab-ci.yml`, both when both exist),
  then from the git remote's host (GitHub or GitLab), and asks the user when
  both tell it nothing. Unlike adopt's [CI step](spec/cli.md#adopt), which
  prints plain commands when there is no CI file, the skill writes a workflow,
  so it needs a CI system ([ADR 0089](adr/0089-bundle-setup-packs.md)).
- After showing them, the skill sets with `keelson facts set` the `commands`
  facts it made true: `commands.lint`, `commands.format` and `commands.test`. It
  writes `testing-conventions` to `docs/testing.md`, or keeps an existing file
  and registers its path.
- A setup pack has no `detect`: it comes with its bundle or by name, and `adopt`
  does not suggest it, because an existing repository already has its own lint
  and CI setup.
- Like `first-backlog`, a setup pack can be measured and removed on its own. The
  files it set up belong to the project and stay.
- The convention is a name only: the bundle and pack formats do not change, and
  the CLI does not treat setup packs differently.

| Bundle             | Setup pack               |
| ------------------ | ------------------------ |
| `typescript-react` | `typescript-react-setup` |
| `python-django`    | `python-django-setup`    |

`core`, `software-engineering` and `websites-marketing` have no tool
conventions, so they have no setup pack. Both setup packs are written in the
catalog repository.

### Later

Game-development packs come after v1.

## Launch set

v1 ships about twenty-five packs: the ones the [test plan](roadmap.md#test-plan)
exercises, and the first packs that came out of the
[catalog review](product/catalog-review.md).

| Bundle                 | Packs in the launch set                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------- |
| `core`                 | all: `kickoff`, `grilling`, `first-backlog`, `discover`, `read-only-guard`, `working-agreements`, `find-packs` |
| `software-engineering` | `git-guard`, `fix-bug`, `implement-feature`, `tdd`, `code-review`, `engineering-quality`                       |
| `typescript-react`     | `typescript`, `react`, `frontend-design`, `webapp-testing`, `typescript-react-setup`                           |
| `python-django`        | `django`, `testing`, `python-django-setup`                                                                     |
| `websites-marketing`   | `copywriting`, `seo-audit`, `site-architecture`                                                                |

The remaining candidate packs follow after launch, one pack at a time. One
launch pack is in no bundle: `persian-writing`, a rule for writing Persian text
and the first language pack. `keelson browse --language fa` and the `find-packs`
skill find it.

The catalog repository is
[github.com/keelson-sh/keelson-catalog](https://github.com/keelson-sh/keelson-catalog),
with `master` as its default branch. It holds the launch set's packs and the
five bundles of the table above. The two setup packs are there too:
`typescript-react-setup` in `typescript-react`, and `python-django-setup` in
`python-django`, all at 0.1.0 ([ADR 0097](adr/0097-versions-below-1-0-0.md),
[ADR 0098](adr/0098-stack-bundles.md)). Its protections are in
[Sources and trust](spec/sources-and-trust.md#recommended-protections-for-the-catalog-repository).
The CLI repository's tests use byte-for-byte copies of `git-guard` and
`read-only-guard` in `test/fixtures/catalog/packs/`
([ADR 0063](adr/0063-guard-packs-local-catalog-and-lose-work-set.md)), and, for
`init`'s tests, of the `core` bundle and the other packs it lists:
`working-agreements`, `kickoff`, `grilling`, `first-backlog`, `discover` and
`find-packs`, and of the `software-engineering` bundle and the packs it lists
besides `git-guard`: `engineering-quality`, `implement-feature`, `tdd`,
`fix-bug` and `code-review`, all from the catalog's commit 1124ac5, with a
`catalog.json` that holds the entries of the copied packs and one listed outside
skill ([ADR 0077](adr/0077-what-init-checks-asks-and-writes.md),
[ADR 0096](adr/0096-init-lists-the-catalogs-bundles.md),
[ADR 0097](adr/0097-versions-below-1-0-0.md)). The `git-guard` copy is the pack
at its version 0.2.0
([ADR 0108](adr/0108-git-guard-blocks-a-push-to-the-default-branch.md)). A
change to any of them is copied to the other place by hand.

### git-guard's lose-work set

`git-guard` blocks, before an agent runs it, a git command that throws away work
that cannot be recovered or rewrites shared history
([ADR 0063](adr/0063-guard-packs-local-catalog-and-lose-work-set.md)), and,
since its version 0.2.0, a push to the default branch
([ADR 0108](adr/0108-git-guard-blocks-a-push-to-the-default-branch.md)):

| Blocked                                                              | Not blocked                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------- |
| `push --force`, `-f`, `--force-with-lease`, or a `+` refspec         | `push` of another branch without them                   |
| `push --delete`, `-d`, or a `:branch` refspec                        |                                                         |
| `push` to the default branch; `push --all`, `--branches`, `--mirror` | `push` of any other branch, of a tag, and `push --tags` |
| `reset --hard`                                                       | `reset` in any other mode                               |
| `clean -f`                                                           | `clean -n` or `--dry-run`, with or without `-f`         |
| `checkout -- <path>`, `checkout .`                                   | `checkout <branch>`, `checkout -b <branch>`             |
| `restore`, unless with `--staged` and without `--worktree`           | `restore --staged`                                      |
| `branch -D`, or `--delete` with `--force`                            | `branch -d`                                             |
| `stash drop`, `stash clear`                                          | `stash`, `stash pop`, `stash list`                      |
| `filter-branch`                                                      |                                                         |
| `reflog expire`, `gc --prune=now`                                    | `reflog`, `gc`                                          |

It reads the command as a shell splits it: commands joined with `&&`, `||`, `;`,
`|` or a new line, inside `( )`, `$( )`, backticks, `sh -c` and `eval`; quoted
words; variable assignments and `sudo`, `env` or `command` before `git`; and
git's own options before the subcommand, such as `-C <dir>` and
`-c <key>=<value>`. Combined short options count, as in `clean -xdf`. Text that
only mentions a command, in a commit message, an `echo` or a here-document, is
not blocked. The block reason names the command and says the person can run it
themselves.

The default branch is `main`, `master`, and the branch the remote's HEAD names
in the clone. A push is to it when a refspec's destination is that branch, or
when it has no refspec while that branch is checked out. The guard asks git for
the checked-out branch in the folder the push runs in, following a `cd <dir>`
earlier in the command line and git's `-C <dir>`. When git cannot say, the push
is allowed, so an agent can always push its own branch and open a pull request.

Packs marked "written fresh" are written from scratch or adapted from a
third-party source under [ADR 0028](adr/0028-write-rules-and-skills-fresh.md).
This roughly doubles the writing needed before v1 compared with adapting
existing text.

## What stays out

| Content                                                                                                                                    | Why                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Team-specific skills, such as a team's tracker CLI or house writing style                                                                  | Project-owned, not a pack ([ADR 0014](adr/0014-team-content-is-project-owned.md))                                                  |
| Impeccable (a large folder with its own engine download), the Caveman skills, prompt-master, and the Marketing Skills that are not adapted | Left to the skills CLI, unchanged ([ADR 0027](adr/0027-adapt-third-party-skills.md))                                               |
| The Superpowers skills for writing and executing plans, running subagents, git worktrees and finishing a branch                            | Agents now do this themselves. Agent OS retired the same kind of feature in its version 3 ([positioning](product/positioning.md)). |

## Making a third-party skill generic

Every adapted skill or rule goes through these steps:

1. Commands, stack names and tracker names become facts read from the
   [project layer](spec/project-layer.md). Setup steps whose only job is to
   record such facts (for example mattpocock's `setup-matt-pocock-skills`) are
   removed, because the project layer does that job
   ([ADR 0009](adr/0009-skills-read-facts-at-run-time.md)).
2. Names of the source project's product, its paths, fonts and locale specifics
   are removed.
3. Bundled collections are split into one pack per skill
   ([ADR 0006](adr/0006-small-packs-and-bundles.md)).
4. Shell hooks are rewritten as Node modules against the two canonical events
   ([ADR 0023](adr/0023-checks-are-node-scripts.md),
   [ADR 0024](adr/0024-canonical-hook-events.md)).
5. `.mdc` rules become plain Markdown with `applies-to`
   ([pack format](spec/pack-format.md)).
6. Descriptions are cut to the budget, and each skill is marked `auto` or
   `manual` ([pack format](spec/pack-format.md),
   [validator](spec/validator.md)).
7. Links between skills follow the `requires` and `suggests` rules
   ([ADR 0022](adr/0022-dependencies-by-name.md)).

Rules need the most care. A project's rules mix general engineering judgment
with that project's own architecture, and only the general part belongs in a
public catalog.

## Licensing and attribution

`keelson-catalog` is MIT-licensed. Each adapted pack keeps its upstream's terms
([ADR 0027](adr/0027-adapt-third-party-skills.md)):

- The manifest's `origin` field names the upstream repository, path and commit
  ([pack format](spec/pack-format.md)).
- The pack ships the upstream license text.
- The validator fails a pack that declares an `origin` without a license text
  ([validator](spec/validator.md)).

Per license:

- **MIT:** the copyright and permission notice stay with the pack.
- **Apache 2.0:** the pack also carries the upstream NOTICE file when the
  upstream has one, and each file changed from the upstream starts with one line
  stating that it was changed
  ([ADR 0076](adr/0076-notice-file-optional-for-apache-origins.md)).
- **Unknown terms, or terms that do not allow redistributing a changed copy:**
  the skill is not adapted. The pack is written fresh from the idea, or left
  out.

keelson's rules are written fresh after comparing the best community rule sets
for each topic ([ADR 0028](adr/0028-write-rules-and-skills-fresh.md)).

## Upstream licenses

As checked on 2026-12-15, and on 2026-12-19 for anthropics/skills and
vercel-labs/agent-skills
([ADR 0073](adr/0073-licenses-of-the-anthropic-and-vercel-skills.md)).

| Upstream                      | License                                                                  | Basis                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| obra/superpowers              | MIT                                                                      | License file                                                                                                                                            |
| mattpocock/skills             | MIT                                                                      | License file                                                                                                                                            |
| coreyhaines31/marketingskills | MIT                                                                      | License file                                                                                                                                            |
| emilkowalski/skills           | MIT                                                                      | License file                                                                                                                                            |
| cursor/plugins (pstack)       | MIT                                                                      | README                                                                                                                                                  |
| garrytan/gstack               | MIT                                                                      | README. Ideas only; no content taken.                                                                                                                   |
| pbakaus/impeccable            | Apache 2.0                                                               | Its repository. Not adapted in v1.                                                                                                                      |
| anthropics/skills             | Apache 2.0 for `frontend-design` and `webapp-testing`; other skills vary | Each skill folder's own `LICENSE.txt`; no license file at the root and no NOTICE file in those folders. Other skills are checked one by one before use. |
| vercel-labs/agent-skills      | MIT stated, with no license file or copyright notice                     | README and `SKILL.md` front matter. Not adapted: the `react` skills are written fresh.                                                                  |
