# ADR 0068: What `adopt` detects, asks and writes

- **Status:** Superseded in part by
  [ADR 0106](0106-a-project-mcp-entry-stands-in-for-a-packs.md): a project MCP
  server with a pack's server's name is written in place of the pack's, not
  refused; and by [ADR 0107](0107-one-question-for-every-shared-name.md): one
  question for two or more shared names, and `--collisions`
- **Date:** 2026-12-19

## Context

`keelson adopt` brings an existing repository under keelson
([User journeys](../product/user-journeys.md#adopt-an-existing-repository)). The
docs said that it reads what needs no judgment, asks only for what it could not
detect, suggests packs, asks before replacing a symlink, and prints the CI step
for verify. They did not say:

- which package managers, commands and workspace manifests it reads, or what it
  does when two candidates fit one fact;
- how it tells which agents a repository is set up for, when most files in the
  agent table are read by several agents;
- what it does without a terminal with a fact it cannot settle;
- how it treats symlinks, the project's own skills in a second skills folder,
  and a repository that already has some of keelson's files;
- which sources it suggests from, and what its CI step looks like.

[ADR 0020](0020-one-install-per-monorepo.md) listed npm workspaces, uv and Cargo
as the workspace manifests. That left a pnpm or yarn repository with no
detection.

## Decision

### Detection (D4)

- **Package managers from lockfiles:** `package-lock.json` (npm),
  `pnpm-lock.yaml` (pnpm), `yarn.lock` (yarn), `bun.lock` or `bun.lockb` (bun),
  `uv.lock` (uv), `Cargo.lock` (Cargo). Each lockfile names one candidate. Two
  candidates in one folder are a fact two candidates fit. A folder with no
  lockfile has no manager, and its script commands are left out and named.
  package.json's `packageManager` field is not read.
- **Commands from package.json scripts** by name: a script named exactly `test`,
  `lint`, `build`, `dev` or `format`, or `<name>:*` such as `test:unit`, is a
  candidate for that command. A command is written as `<manager> run <script>`
  for npm, pnpm, yarn and bun. `commands.install` comes from the manager:
  `npm ci`, `pnpm install --frozen-lockfile`, `yarn install`,
  `bun install --frozen-lockfile`.
- **Conventional commands offered for confirmation:** for Cargo, `cargo build`,
  `cargo test`, `cargo clippy` (lint) and `cargo fmt` (format); for uv, only
  `uv sync` (install). In a terminal each is one yes/no question, and yes is the
  default: the question shows `[Y/n]`, and Enter is yes.
- **Workspaces** from package.json `workspaces`, `pnpm-workspace.yaml`
  (`packages`), `[tool.uv.workspace]` and Cargo `[workspace]` (`members`), and
  no others: adopt does not scan subfolders for manifests. Patterns are expanded
  on disk. `!pattern` and `exclude` leave paths out, and a match counts only
  when it holds that kind's manifest (`package.json`, `pyproject.toml`,
  `Cargo.toml`). A `*` or `**` never enters `node_modules` or `.git`.
  `pnpm-workspace.yaml` is read with keelson's existing `yaml` dependency
  ([ADR 0032](0032-build-and-test-foundations.md)), and only its top-level
  `packages` list is used. A workspace list adopt cannot read is named in one
  line, and adopt goes on. A workspace's manager is its own lockfile's, else the
  manager of the list that declares it; package.json `workspaces` gives the
  root's.
- **Facts per workspace.** The root's `stack.manifests` lists the root's
  manifests only. Each workspace lists its own manifests, and records any other
  fact only where its value differs from the root's.
- **Two candidates for one fact** are asked about in a terminal. That includes
  two scripts or two lockfiles. The question lists the values by number; the
  answer is a number, and Enter leaves the fact out.
- **Tracker from the git remote:** `origin`, or else the only remote.
  `github.com` gives `tracker.type` `github` and `tracker.cli` `gh`;
  `gitlab.com` gives `gitlab` and `glab`. For any other host, a terminal asks
  for `tracker.type` as free text, and an empty answer leaves it out.
- **Agents.** An agent counts as set up when a path that only its row in the
  agent table names exists. Its row's first entry file also counts unless it is
  `AGENTS.md`, which every agent reads, so `CLAUDE.md` counts for Claude Code.
  Names are compared with their exact case. In a terminal adopt shows each agent
  it found with the path that showed it, and asks "Use these agents?". On a no,
  or when it found none, it asks which agents the project uses, as `init` does:
  the answer is agent ids separated by spaces, and an id the agent table does
  not have asks again. Without a terminal it uses the agents it found. When it
  found none, the keelson file lists none, and a note points to
  `keelson agents add`. A keelson file that already lists agents keeps them.
- **Existing skills and rules** stay project-owned. Skills in `skills-lock.json`
  stay with the skills CLI, and keelson only copies them during sync
  ([ADR 0027](0027-adapt-third-party-skills.md)).

### Suggestions and `detect` (D5)

- Adopt suggests packs from every source in the keelson file. Without a keelson
  file it writes one with `official`, as `init` does. A source it cannot reach
  is reported in one line, and adopt goes on without suggestions from that
  source.
- A pack's `detect` stays `anyFile` only in v1. This closes the open question on
  its shape ([Pack format](../spec/pack-format.md)).
- Roadmap stage 6's real runs add a git source first, such as the throwaway
  private repository.
- A hint's files are looked for at the repository root and in every workspace
  adopt detected, so a monorepo whose root is JavaScript still matches a Python
  pack through `services/api`. The suggestion names each file that matched, such
  as `services/api/pyproject.toml`.
- A pack is read at its newest version that is not a pre-release. A pack or
  bundle in a reachable source that cannot be read, or that has only pre-release
  versions, is left out without a word; `add` still reports it when it is named.
- A bundle has no `detect`. It is suggested when at least one pack it lists is
  suggested, and its line names those packs.
- A pack or bundle the keelson file lists already is not suggested.
- An unreachable source does not change the exit code.

### Picking and installing packs

- In a terminal adopt shows one numbered list, bundles first, then packs. Each
  line names what matched and each skill or rule name the pack, or a bundle's
  packs, shares with the project's own (journey step 4). The answer is numbers
  separated by spaces; Enter installs none, and a number not on the list asks
  again. The question comes after the fact questions and before the plan.
- A chosen bundle is subscribed to as `add <bundle>` subscribes, and its packs
  are installed through it. A pack that a chosen bundle lists is not installed
  again as a direct pack. A chosen pack is installed as `add <pack>` installs
  it, into `packs`, with the packs it requires. The packs a chosen pack suggests
  are listed, not offered.
- The packs and bundles a keelson file without a lockfile already lists, such as
  one a teammate wrote by hand, are installed in the same plan, at a pinned
  version where the keelson file pins one.
- Everything is installed in adopt's one plan through `add`'s planner: required
  packs, validation and consent for a source that is not official, and the
  install-time facts check
  ([ADR 0070](0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)),
  which checks the facts adopt writes in the same plan and writes its answers
  into the same facts file.
- A name a pack shares with the project's skill or rule is asked about as
  [ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md) says: keep, the
  default, leaves the pack out with the packs that need it; replace installs it.
  That includes a skill adopt moves from a second skills folder: replace leaves
  the move out, and the pack's copy takes the old path, while git keeps the
  person's version.
- A skill `skills-lock.json` lists gets the same question, with a note that
  `skills-lock.json` still lists it and the skills CLI could write over the
  pack's copy. Adopt never edits `skills-lock.json`.
- Without a terminal, or with `--yes`, suggestions are listed with the `add`
  command for each and none is installed
  ([CLI](../spec/cli.md#common-behavior)). A pack the keelson file lists whose
  name the project uses is left out and named, and the exit code stays 0.
- Any other refusal of a pack to install, such as a validation error, stops
  adopt with exit 1 and writes nothing.

### MCP servers and hook lines keelson did not write

These arise when a pack to install writes a server or a hook line under a name
the repository already uses, and the lockfile does not list it
([Adapters](../spec/adapters.md#mcp-config)).

- **An MCP server** that holds exactly what keelson would write is taken as
  keelson's entry, with a note. One that differs is asked about as a skill is:
  keep, the default, leaves the pack and the packs that need it out; replace
  writes the pack's entry. Without a terminal it is kept.
- **keelson's hook line** for an agent and event that holds exactly what keelson
  would write is taken as keelson's entry, with a note. Such a line is usually
  left from an earlier keelson setup whose lockfile was deleted. One that
  differs stops adopt with exit 1, naming the file and the entry, and nothing is
  written.
- The repository's own servers under other names stay where they are, in each
  agent's MCP file. Adopt does not move them into `.agents/project/mcp.json`.
- A project server in `.agents/project/mcp.json` with a pack's server name is
  still refused, as two packs with one name are
  ([ADR 0065](0065-project-owned-hooks-checks-and-mcp-entries.md)).

### Symlinks (D6)

- Adopt looks for symlinks in the places keelson writes:
  - `AGENTS.md`, `.gitattributes` and the whole `.agents/` tree;
  - for each agent, its pointer file, native rules folder, MCP files, hook file
    or hook folder, and second skills folder, and the parents of each of these.
- It asks once and lists every symlink. Yes replaces them with real copies in
  the same plan.
- No, or a run without a terminal and without `--yes`, stops adopt with nothing
  written. It names each symlink and exits non-zero. `--yes` replaces them.
- keelson cannot keep its copies verified beside a symlink
  ([ADR 0011](0011-generated-copies-not-symlinks.md)), so a partial adopt is not
  offered.
- How each kind of link is replaced:
  - A pointer file that links to `AGENTS.md`, such as `CLAUDE.md`, becomes a
    file holding only the pointer. It imports `AGENTS.md`, so nothing is lost,
    and the agent does not load the text twice.
  - A link at or inside a second skills folder is removed, and sync's copies
    take its place.
  - Any other link becomes a real copy of its target.
  - A broken link, or one whose target is outside the repository, stops adopt
    with exit 1 and is named. A copy from outside could commit private content.
- Adopt looks for symlinks in the places of the agents it found, and asks before
  the agents question. When the person then chooses agents whose places hold
  more symlinks, it asks once more, about those links only, right after the
  agents question.
- This is an exception to "`--yes` never replaces project-owned content"
  ([CLI](../spec/cli.md#common-behavior)). A symlink replaced by real copies of
  its target loses no content.

### Facts adopt cannot settle without a terminal (D7)

- Adopt writes the facts it is sure of, leaves the others out, and names each
  one: "commands.test: test and test:unit both fit" or "commands.lint: not
  found". That covers two candidates, a conventional command that needs a yes, a
  tracker host it does not know, and each root fact not found. Only the root's
  facts are named as not found: a workspace's missing fact falls back to the
  root's value.
- The exit code is 0. A missing fact never stops anything: the install-time
  facts check
  ([ADR 0070](0070-facts-in-the-lockfile-and-the-install-time-facts-check.md))
  reports it, and a skill asks for it at run time.

### The CI step (D8)

- When `.github/workflows/` exists, adopt prints a GitHub Actions step,
  `- run: node .agents/keelson/runner.mjs verify`, plus `checks`. When
  `.gitlab-ci.yml` exists, it prints the GitLab job's script line. Otherwise it
  prints the plain command.
- Adopt never edits CI files; the person pastes the snippet.
- The GitHub snippet is two steps,
  `- run: node .agents/keelson/runner.mjs verify` and
  `- run: node .agents/keelson/runner.mjs checks`, with no setup-node step. The
  GitLab snippet says to add `- node .agents/keelson/runner.mjs verify` and
  `- node .agents/keelson/runner.mjs checks` to the job's `script:`. The plain
  snippet is both commands. When both CI files exist, both snippets are printed.
  `checks` is always included.
- The snippets are printed once adopt has written.

### The discover suggestion

- Adopt suggests the discover skill (journey step 6) only when that can be acted
  on: when a pack named `discover` from any source in the keelson file is in the
  plan, it says to run the discover skill; when a source has one but it is not
  in the plan, it says to add it with `keelson add`, then run it. Otherwise it
  prints nothing. The discover pack comes with roadmap stage 8.

### A repository already partly under keelson

- A lockfile means keelson already manages the repository. Adopt refuses with
  exit 1 and points to `sync`, `add`, `agents` and `facts set`.
- A keelson file without a lockfile, such as one `source add` wrote, is kept
  with its sources. Adopt adds no `official` to it. Its agents are kept, unless
  it lists none; adopt then uses the agents it settles.
- A facts file is kept with every value it holds. Adopt writes only the keys it
  lacks, and does not ask about a key it sets. Where adopt found another value
  for a set key, a note names both.

### The project's own skills in a second skills folder

A skill folder in a second skills folder that a listed agent needs, such as
`.claude/skills/review/`, is handled in one of three ways
([Adapters](../spec/adapters.md#skills-folders)):

- If `.agents/skills/` lacks it, the skill moves to `.agents/skills/<name>/` in
  the plan. Sync's copy puts the same bytes back at the old path, and the plan
  names each move.
- If `.agents/skills/<name>/` holds the same bytes, the second copy is taken as
  keelson's copy.
- If the two differ, adopt stops with exit 1, writes nothing, and names both
  paths.

A second folder no listed agent needs is left alone. A native rule copy's path
held by a file keelson did not write stops adopt, as it stops sync.

### Order, output and exit codes

- **Order:**
  1. the symlink question;
  2. what adopt found;
  3. the agents question, then the symlink question again for links in the
     places of agents chosen there;
  4. the fact questions: managers, then two-candidate commands (the root, then
     each workspace in path order), then conventional commands, then the
     tracker;
  5. a line for each source it cannot reach, then the suggestions to pick from;
  6. the name questions for the packs to install, then the facts check;
  7. the plan, its consent questions and its yes;
  8. once written, the CI step and the discover suggestion.
- **One plan, all or nothing:** the facts file, the keelson file, the packs it
  installs and everything `sync` writes.
- **`--json`** adds:
  - `detected`: `agents` with `id` and `from`, `packageManager`, `manifests`,
    `commands`, `workspaces`, `tracker`, `skills`, `rules`, `skillsLock`;
  - `undecided`: `key`, `workspace` when it is one, `reason` and `candidates`;
  - `symlinks` and `moved`;
  - `suggested`, each with `name`, `kind` (`pack` or `bundle`), `source`,
    `matched` and `shared`; `unreachable`, each with `source` and `reason`;
    `installed`; `collisions` as `add` gives them; and `ci`, a list of the
    snippets printed, each with `kind` (`github`, `gitlab` or `plain`) and
    `lines`;
  - sync's plan data, and the facts check's `missingFacts` when packs are
    installed.
- **Exit codes:**
  - `0` when written;
  - `1` when a run without a terminal and without `--yes` only showed the plan,
    when the symlink question or a skill that differs stops it, when the
    repository already has a lockfile, when sync's checks refuse, when a pack to
    install is refused for a reason other than a name, when a hook line keelson
    did not write differs from its own, or when a run that is not interactive
    needs consent;
  - `2` when given an argument.

## Consequences

- pnpm, yarn and bun repositories are detected as well as npm, uv and Cargo
  ones. Go and Poetry repositories get no detection; their facts are set with
  `keelson facts set`.
- A polyglot repository with no workspace manifest gets no workspaces. Its
  per-folder facts are set with `facts set --workspace`.
- A repository that only has `AGENTS.md` shows no agent, because every agent
  reads that file. A terminal asks which agents it uses.
- Adopt can run in CI, and its exit code tells whether it wrote, not whether
  every fact was found.
- Adopt settles MCP entries and hook lines that keelson did not write under
  names it writes ([Adapters](../spec/adapters.md#mcp-config)) as it installs
  packs. Every other command still refuses them.
- A team server in `.mcp.json` reaches only the agents that read that file;
  another agent gets it only when the team moves it to
  `.agents/project/mcp.json` by hand.

## Alternatives considered

- **Detection only from [ADR 0020](0020-one-install-per-monorepo.md)'s list**
  (npm with `package-lock.json`, uv and Cargo, with commands only from
  package.json scripts). A pnpm or yarn repository would get no detection.
- **Also Go (`go.mod`, `go.work`) and Poetry.** These need more parsers and
  fixtures.
- **Reading package.json's `packageManager` field.** Rejected for v1, so the
  lockfile stays the one source for the manager.
- **Commands from scripts with the exact name only.** Two scripts could then
  never fit one fact, and `test:unit` beside `test` would be ignored.
- **Taking the first candidate by a fixed order**, such as `test` before
  `test:*`. That is a judgment adopt should not make.
- **uv test and lint commands from pyproject's dependencies**, such as
  `uv run pytest` when pytest is listed. That is a guess at how the project runs
  its tools.
- **Writing conventional commands without a terminal.** They need a yes, and a
  run without a terminal takes no decision.
- **Reporting left-out facts with a non-zero exit**, as a decision left undone.
  A missing fact never blocks anything.
- **Scanning subfolders for manifests** to find workspaces that no workspace
  manifest declares. That goes beyond the repository's own declarations.
- **Every manifest at the root's `stack.manifests`**, and **every value written
  in each workspace.** Workspace values fall back to the root, so repeating them
  only adds noise.
- **Workspace patterns as literal paths only.** Most workspace lists use globs.
- **A hand-written reader for `pnpm-workspace.yaml`.** keelson already depends
  on `yaml`, so a second reader would only duplicate it.
- **Agents with no question**, changed later with `keelson agents`; and **one
  question per row** of the agent table. A question about the whole list is
  shorter, and `init`'s question covers a no.
- **Mapping more hosts**, such as Bitbucket and Codeberg, to a tracker; and
  **never asking about the tracker.**
- **Skipping the agents a symlink affects**, leaving the keelson file with fewer
  agents; and **never asking, always replacing**, so the plan's general yes
  would be the only yes.
- **A literal copy of `AGENTS.md` for a `CLAUDE.md` symlink.** Claude Code would
  load the text twice: once from the copy and once through the pointer.
- **No suggestions until roadmap stage 7**, and **suggesting only from sources
  added by hand**, with adopt never writing `official`.
- **Printing only the plain command** for the CI step, and **writing a CI
  file**, such as `.github/workflows/keelson.yml`.
- **A repository with any keelson file refused**, or **overwritten** with what
  adopt detects.
- **One yes/no question per suggestion**, as `add` asks about `suggests`; and
  **bundles and packs as two separate questions.** One numbered list is shorter
  when a catalog suggests many packs.
- **A non-zero exit when a source cannot be reached.** Suggestions are optional,
  and adopt goes on without them.
- **`detect` in bundle.json**, a format change; **a bundle suggested only when
  every pack it lists with a hint matches**; and **suggesting packs only.**
- **`detect` checked at the root only.** A stack that lives only in a workspace
  would never get a suggestion.
- **One line for each pack that cannot be read** in a reachable source.
- **An MCP server keelson did not write always asked about**, even when it is
  what keelson writes; and **refused**, as sync refuses it.
- **A differing hook line asked about** as a server is. keelson's line has no
  variant a team writes on purpose.
- **The discover suggestion always printed**, or **left out until stage 8**; and
  **only `official/discover`** counting.
- **The keelson file's packs pointed to `keelson add`** instead of installed,
  and **left as an open question.**
- **Replace never offered for a skill `skills-lock.json` lists.**
- **The repository's own MCP servers imported** into `.agents/project/mcp.json`.
- **One CI step joined with `&&`**, and **only the GitHub snippet** when both CI
  files exist.
- **Second-folder skills refused**, to be moved by hand; and **asking keep or
  replace per skill.**

## Related

- [ADR 0007](0007-flat-native-layout.md),
  [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0013](0013-all-agents-in-two-tiers.md),
  [ADR 0020](0020-one-install-per-monorepo.md),
  [ADR 0027](0027-adapt-third-party-skills.md),
  [ADR 0037](0037-no-terminal-runs-and-command-rule.md),
  [ADR 0038](0038-resolve-apart-from-install.md),
  [ADR 0067](0067-asking-which-to-keep-on-a-name-collision.md),
  [ADR 0069](0069-what-facts-set-accepts.md),
  [ADR 0070](0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)
