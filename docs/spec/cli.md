# CLI reference

Run keelson from the repository root:

```
npx @keelson-sh/keelson <command> [arguments] [options]
```

The npm package is `@keelson-sh/keelson` and the command it installs is
`keelson`. After `npm install -g @keelson-sh/keelson`, or
`npm install -D @keelson-sh/keelson` in the repository, `keelson <command>` and
`npx keelson <command>` run it too. Without one of those installs, `npx keelson`
does not run this CLI: it asks the registry for the unscoped name `keelson`,
which another account holds
([ADR 0087](../adr/0087-the-scoped-package-name.md)), so the examples below use
the scoped name. keelson's messages name commands as `keelson <command>`; a run
through npx without an install ends with a note that gives the scoped form
([Common behavior](#common-behavior)).

Terms are defined in [Concepts](concepts.md). Command names are part of the v1
design. Every command on this page is implemented: [`init`](#init),
[`adopt`](#adopt), [`validate`](#validate), [`source`](#source), [`add`](#add),
[`remove`](#remove), [`update`](#update), [`outdated`](#outdated),
[`list`](#list), [`why`](#why), [`browse`](#browse), [`sync`](#sync),
[`verify`](#verify), [`repair`](#repair), [`checks`](#checks), [`fork`](#fork),
[`fork diff`](#fork-diff), [`fork upstream`](#fork-upstream),
[`agents`](#agents), [`facts`](#facts), [`release`](#release) and the runner's
`verify`, `checks`, `sync` and `hook` ([The runner](#the-runner)). `source add`
takes a git URL or a local folder, and `add` reads packs from both
([Lockfile and updates](lockfile-and-updates.md#fetch-mechanics)). `add`
installs one pack, with the packs it requires, or subscribes to one bundle.

## Common behavior

These rules apply to every command.

- **Nothing is committed.** A command changes the working tree. A person reviews
  the diff and commits.
- **A plan before a change.** Any command that writes shows what it will do
  first and asks to go ahead. Without a terminal, or in CI, and without `--yes`,
  it prints the plan, says to run again with `--yes` to apply it, and exits
  non-zero without writing
  ([ADR 0037](../adr/0037-no-terminal-runs-and-command-rule.md)).
- **Questions in a terminal.** A command asks with lists: the arrow keys move,
  Space ticks an entry where several can be picked, and Enter goes on. Ctrl-C on
  any question stops the command; it writes nothing and exits non-zero
  ([ADR 0092](../adr/0092-list-prompts-through-clack.md)).
- **Non-interactive runs take no decisions.** With `--yes`, without a terminal,
  or in CI, a command never accepts a major version, never installs a newly
  offered bundle pack, never gives script consent and never replaces
  project-owned content. It reports those and exits non-zero if something was
  left undone ([ADR 0021](../adr/0021-bundles-are-subscriptions.md)). One
  exception: `--yes` lets [`adopt`](#adopt) replace a symlink with real copies
  of its target, which loses no content
  ([ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)). Another:
  `--collisions replace` on [`add`](#add) and [`adopt`](#adopt) is the person's
  own decision to replace the project's skills and rules that share a pack's
  name ([ADR 0107](../adr/0107-one-question-for-every-shared-name.md)). It also
  never installs a suggested pack; it lists it, and the exit code does not
  change for it ([`add`](#add)).
- **All or nothing.** A command that fails leaves the repository as it found it.
- **A run through npx without an install.** When keelson runs from npm's npx
  cache, a folder named `_npx`, and what the command printed names a keelson
  command, such as `keelson add`, the run ends with one note on standard error:
  the commands are run as `npx @keelson-sh/keelson <command>`, or keelson is
  installed with `npm install -g @keelson-sh/keelson`. Standard output and the
  exit code are the same as from an install. Nothing is added with `--json`,
  `--help` or `--version`, and an installed keelson prints no note
  ([ADR 0104](../adr/0104-a-closing-note-for-a-run-through-npx.md)).
- **No telemetry, no model calls, nothing stored outside the repository**
  ([PRD](../product/prd.md)).

### Global options

| Option      | Effect                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `--yes`     | Accept the plan without asking. Decisions listed above are still not taken. |
| `--json`    | Print the command's report as data.                                         |
| `--version` | Print keelson's version, from its package, and exit 0. Runs no command.     |

### Exit codes

| Code     | Meaning                                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`      | The command did everything it was asked to do.                                                                                                           |
| non-zero | The command failed and changed nothing, or a check failed, or a non-interactive run left a decision undone. Each command below lists its specific cases. |

### Requirements

| Component                                                             | Runs on                                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| The CLI                                                               | Node 24 or later, on Linux, macOS and Windows.                                                                              |
| The runner and every pack script                                      | Node 22 or later, the oldest Node LTS line that still receives security fixes, so an older CI image or install still works. |
| Commands that fetch (`add`, `update`, `repair`, `outdated`, `browse`) | git ([Lockfile and updates](lockfile-and-updates.md#fetch-mechanics)).                                                      |

Each Node floor moves up when its Node line reaches end-of-life: Node 22 ends in
April 2027, and the runner's floor then becomes Node 24. If Node is missing or
older than the runner's floor, the runner skips with a one-line notice and
blocks nothing ([ADR 0031](../adr/0031-node-version-policy.md)). The exceptions
are `verify` and `checks` in CI, which fail instead
([ADR 0044](../adr/0044-verify-below-the-node-floor.md),
[ADR 0061](../adr/0061-checks-below-the-node-floor.md)). The runner file starts
on Node 12.20 or later, so it prints its line on any Node from there up to the
floor; on an older Node it cannot start
([ADR 0062](../adr/0062-runner-starts-on-node-12.md)). CI tests the floors: the
CLI on Node 24 on Linux, macOS and Windows, and the runner on Node 22 and on
older lines down to Node 12 ([Roadmap](../roadmap.md)). The CLI has few
dependencies, all pinned, and none with an install script. The runner has none.

## Command summary

| Group                  | Commands                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Setting up             | [`init`](#init), [`adopt`](#adopt)                                                                                                    |
| Packs                  | [`add`](#add), [`remove`](#remove), [`update`](#update), [`outdated`](#outdated), [`list`](#list), [`why`](#why), [`browse`](#browse) |
| Consistency            | [`sync`](#sync), [`verify`](#verify), [`repair`](#repair), [`checks`](#checks)                                                        |
| Forks                  | [`fork`](#fork), [`fork diff`](#fork-diff), [`fork upstream`](#fork-upstream)                                                         |
| Sources, agents, facts | [`source`](#source), [`agents`](#agents), [`facts`](#facts)                                                                           |
| Pack authors           | [`validate`](#validate), [`release`](#release)                                                                                        |
| Without keelson        | [The runner](#the-runner)                                                                                                             |

## Setting up

### init

```
keelson init [--core-only | --bundles <names>]
```

Sets up keelson in a new folder
([ADR 0077](../adr/0077-what-init-checks-asks-and-writes.md)):

1. Asks which agents the project uses, as [`adopt`](#adopt) asks when it found
   none: a list to tick, of the verified rows, then the checked rows
   ([Adapters](adapters.md#row-states)), each by name, and a last entry,
   "Another agent…", which opens a list of every other known agent that typing
   filters. Nothing ticked is no agents
   ([ADR 0092](../adr/0092-list-prompts-through-clack.md)). Without a terminal,
   or with `--yes`, the keelson file lists no agents and a note points to
   `keelson agents add <id>`.
2. Installs `core` always, and asks which other bundles to install: a list to
   tick of every bundle the official catalog has but `core` and the stack
   bundles, those with a `stack` ([ADR 0098](../adr/0098-stack-bundles.md)),
   each at its newest release that is not a pre-release, with its description,
   and none ticked. The question names `core`'s packs, which are always
   installed. It reads the catalog for the list, eight names at a time, and says
   so before it asks. `--bundles <names>` takes `core` and the bundles named,
   separated by commas, with or without `official/`, a stack bundle too, and
   skips the question; a name the catalog does not have stops init, naming the
   bundles it has. `--core-only` takes `core` only and skips the question;
   giving both is a usage error. With `--yes`, and in the plan a run without a
   terminal shows, it takes `core` only
   ([ADR 0096](../adr/0096-init-lists-the-catalogs-bundles.md)).
3. Offers to create a git repository when the folder is not in one, after the
   bundles question. `git init` runs only after the plan is applied. With
   `--yes` or without a terminal it does not run `git init`; a note gives the
   command.
4. Installs the chosen bundles from the official catalog: the keelson file gets
   the source `official` and subscribes to `official/core` and each bundle
   chosen, as [`add`](#add) subscribes to a bundle. The official catalog needs
   no script consent, so `git-guard`'s hook installs with `--yes` too.
5. Writes the project layer skeleton, the facts file holding only
   `{ "schema": 1 }`, and everything [`sync`](#sync) writes: `AGENTS.md` with
   the keelson block and the adapter files. The plan notes the facts the
   installed packs need, as [`add`](#add) does: a long fact a core pack writes,
   such as kickoff's documents, is not noted, and a link between the installed
   packs is not reported as unchecked
   ([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)).
6. Prints how to start kickoff ([Kickoff](../product/kickoff.md)) in one line
   naming the chosen agents: "Open <agent> in this folder and ask it to run the
   kickoff skill." With no agents, it names `keelson agents add` first.

It writes in one plan, all or nothing. A folder that holds anything other than
`.git/`, `README*`, `LICENSE*`, `COPYING*`, `.gitignore`, `.gitattributes`,
`.editorconfig` and `.DS_Store` already has code: `init` stops, names the first
few other paths and points to `adopt`. A folder with
`.agents/keelson/config.json` or `.agents/keelson/lock.json` is already set up:
`init` stops and points to `add` and `sync`.

**Exit codes:** `0` when written, also when no git repository was created.
Non-zero when the folder already has code or is already set up, when the
official catalog cannot be reached, and when a run without a terminal and
without `--yes` only showed the plan. `2` when given an argument.

| Option              | Effect                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `--core-only`       | Install the core bundle only, without asking which bundles.                                        |
| `--bundles <names>` | Install core and these bundles of the official catalog, separated by commas, without asking which. |

```
mkdir corner-shop && cd corner-shop
npx @keelson-sh/keelson init
```

### adopt

```
keelson adopt [--collisions <keep|replace>]
```

Brings an existing repository under keelson
([User journeys](../product/user-journeys.md#adopt-an-existing-repository),
[ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md)). It detects,
asks, suggests packs, and writes keelson's files and the packs chosen in one
plan, then prints the CI step for verify.

1. **Symlinks.** It lists every symlink in a place keelson writes: `AGENTS.md`,
   `.gitattributes`, the `.agents/` tree, and each agent's pointer file, native
   rules folder, MCP files, hook file or folder and second skills folder, with
   their parents. It asks once whether to replace them with real copies. No, or
   a run without a terminal and without `--yes`, stops adopt with nothing
   written and names each one; `--yes` replaces them. A pointer file that links
   to `AGENTS.md` becomes a file holding only the pointer. A link in a second
   skills folder gives way to sync's copies. Any other link becomes a copy of
   its target. A broken link, or one that points outside the repository, stops
   adopt. It looks in the places of the agents it found; when the person then
   chooses agents whose places hold more symlinks, it asks once more, about
   those only, after the agents question.
2. **What it found.** It shows what it detected without judgment:
   - the package manager, from the lockfiles: npm, pnpm, yarn, bun, uv and
     Cargo;
   - the manifests, for `stack.manifests`;
   - the workspaces that package.json `workspaces`, `pnpm-workspace.yaml`,
     `[tool.uv.workspace]` and Cargo `[workspace]` declare, with their patterns
     expanded on disk (`*` and `**` never enter `node_modules` or `.git`), and
     only the top-level `packages` list read from `pnpm-workspace.yaml`;
   - the tracker host, from the git remote `origin` or the only remote;
   - the agents the repository is set up for, each with the path that shows it;
   - the skills and rules that stay project-owned, and an existing
     `skills-lock.json`, whose skills stay with the skills CLI.
3. **Agents.** In a terminal it asks "Use these agents?". On a no, or when it
   found none, it asks which agents the project uses, as `init` does, from a
   list to tick. Without a terminal it uses the agents it found; with none, the
   keelson file lists none and a note points to [`agents add`](#agents).
4. **Facts.** Commands come from package.json scripts named `test`, `lint`,
   `build`, `dev` or `format`, or `<name>:*`, as `<manager> run <script>`, and
   the install command from the manager. For Cargo it offers `cargo build`,
   `cargo test`, `cargo clippy` and `cargo fmt`, and for uv `uv sync`, each
   asked with yes as the default. In a terminal it asks which value fits where
   two do, from a list of the values and "Leave it out", then each offered
   command, then the tracker type for a host other than GitHub or GitLab.
   Without a terminal it leaves each of those out and names it, such as
   "commands.test: test and test:unit both fit", and names each root fact it did
   not find; a workspace's missing fact falls back to the root's and is not
   named. A workspace records its own manifests and each value that differs from
   the root's ([Project layer](project-layer.md#who-fills-the-project-layer)).
5. **Suggestions.** It reads every source in the keelson file. A source it
   cannot reach gets one line, and adopt goes on without it; the exit code does
   not change. It suggests each pack, at its newest version that is not a
   pre-release, whose `detect` finds a file at the root or in a workspace, and
   each bundle that lists such a pack; not one the keelson file lists already. A
   pack or bundle that cannot be read is left out without a word. In a terminal
   it shows one list to tick, bundles first, each entry naming what matched and
   the skill and rule names it shares with the project's own; nothing ticked
   installs none ([ADR 0092](../adr/0092-list-prompts-through-clack.md)).
   Without a terminal, or with `--yes`, it lists each with its `add` command and
   installs none.
6. **Packs.** The packs and bundles the keelson file lists, and those picked,
   are installed in the same plan as [`add`](#add) installs them: a bundle is
   subscribed to and its packs come through it, with required packs, validation
   and consent for a source that is not official, and the install-time facts
   check, which checks the facts adopt writes. A name a pack shares with the
   project's skill or rule, a skill moved from a second skills folder or one
   `skills-lock.json` lists included, is asked about as `add` asks: one question
   first for two or more names, then per name; keep, the default and the only
   choice without a terminal unless `--collisions` is given, leaves the pack out
   and names it ([ADR 0107](../adr/0107-one-question-for-every-shared-name.md)).
   For a skill `skills-lock.json` lists, a note says the skills CLI could write
   over the pack's copy; adopt never edits `skills-lock.json`. An MCP server or
   keelson's hook line already in an agent's file under a name keelson writes,
   which keelson did not write, is taken as keelson's when it holds what keelson
   writes. A server that differs is asked about the same way; a hook line that
   differs stops adopt. The repository's own servers under other names stay
   where they are.
7. **The plan.** In one plan, all or nothing, it writes:
   - the facts file;
   - the keelson file, with the source `official` when there was none, and the
     packs and bundles installed;
   - the packs' files;
   - everything [`sync`](#sync) writes.

   The project's own skills in a second skills folder are handled as part of the
   plan:
   - a skill that `.agents/skills/` lacks moves there, and sync copies it back;
   - a skill that `.agents/skills/` holds with the same bytes stays as keelson's
     copy;
   - a skill that differs from the one in `.agents/skills/` stops adopt, naming
     both paths.

8. **The CI step.** Once written, it prints the step that runs
   `node .agents/keelson/runner.mjs verify` and `checks` in CI: two GitHub
   Actions steps when `.github/workflows/` exists, the lines for the job's
   `script:` when `.gitlab-ci.yml` exists, both when both do, and the plain
   commands otherwise. It never edits a CI file. When a source has a pack named
   `discover`, it then suggests adding it, or running its skill when the plan
   installed it; otherwise it says nothing about it. In the same way it names
   `find-packs`, the skill that finds packs from the agent
   ([ADR 0102](../adr/0102-find-packs.md)).

An existing keelson file keeps its sources, and its agents unless it lists none.
An existing facts file keeps every value; adopt writes only the keys it lacks,
and a note names a key where it found another value. A repository with a
lockfile is refused: keelson already manages it.

With `--json`, the report also holds `detected`, `undecided` (each fact left
out, with its `reason` and any `candidates`), `symlinks` and `moved`;
`suggested` (each with `name`, `kind`, `source`, `matched` and `shared`),
`unreachable` (each with `source` and `reason`), `installed`, `collisions` as
`add` gives them, and `ci` (each snippet with its `kind` and `lines`); sync's
`skillFolders`, `duplicateSkills` and agent report; and `missingFacts` when
packs are installed.

**Exit codes:** `0` when written, whatever facts were left out. Non-zero when a
run without a terminal and without `--yes` only showed the plan, when the
symlink question or a differing skill stops it, when the repository already has
a lockfile, when a pack to install is refused for a reason other than a name,
when a hook line keelson did not write differs from its own, and in the cases
`sync` refuses. A source it cannot reach, a suggestion left uninstalled and a
pack left out for a kept name do not change it. `2` when given an argument, or a
`--collisions` value that is neither `keep` nor `replace`.

```
cd services-monorepo
npx @keelson-sh/keelson adopt
```

## Packs

### add

```
keelson add <pack | bundle> [--collisions <keep|replace>]
keelson add <pack>@<version>
```

Installs a pack, or subscribes to a bundle and installs its packs. Before
writing, it shows required and suggested packs, missing facts, and what each
agent cannot use. A pack from a non-official source is validated and, if it has
scripts, needs script consent
([Sources and trust](sources-and-trust.md#script-consent)).

`<pack>@<version>` installs that version and pins it.

A skill or rule name of a pack in the plan that project-owned content already
uses, a fork's included, is asked about in a terminal, per name: "The skill
review of dev/example-pack is already used by your project at
.agents/skills/review/. Replace yours with the pack's?". The files replacing
deletes or writes over are listed first. No, the default, keeps yours, and the
pack is not installed; its other names are not asked, and a pack in the plan
that requires it is not installed either. A bundle's pack left out this way,
kept out or requiring a pack kept out, is recorded under `declined` for the
bundle, with a note saying why. Yes deletes your content at those paths, the
whole skill folder or the rule file, and installs the pack in the same plan.
With `--yes`, without a terminal or in CI, nothing is asked: `add` names each
collision and exits non-zero, writing nothing. A name another installed pack, or
another pack in the plan, uses is refused with no question
([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md)).

With two or more such names left to ask about, `add` first lists them and asks
once, "Your project already uses these names. Which do you want?": "Keep all of
mine", which Enter gives, "Use all of the packs'", or "Choose one by one", which
asks per name as above. The answer holds for the rest of the run. A fork is
always asked about on its own.

`--collisions keep` or `--collisions replace` gives that answer for every skill
and rule name without a question, in a terminal or not. `keep` leaves the pack
out, as a keep answered in a terminal does. `replace` plans the replacement,
which still needs `--yes` or a yes to be applied. It does not settle a fork, and
it changes nothing when the pack is already installed
([ADR 0107](../adr/0107-one-question-for-every-shared-name.md)).

Adding a pack that was forked asks once, "dev/tdd was forked as tdd. Replace the
fork with the pack?", after saying whether the fork is unmodified or has changes
of its own. Yes removes the fork's `forks` entry, deletes its files that the
pack does not install again, writes the pack's files over the rest and adds the
pack to `packs`. Git still has the fork's content. No, the default, keeps the
fork and installs nothing; a run without questions keeps it and exits non-zero.
A fork of another pack that uses one of the pack's names is asked about per
name, like other project-owned content; replacing deletes only that name's files
and drops them from the fork's `files`.

With `--json`, the report holds each choice as
`collisions: [{ pack, kind, name, path, choice }]`, where `kind` is `skill`,
`rule` or `fork` and `choice` is `keep` or `replace`.

Besides the pack's files, `add` writes the pack into `packs` in the keelson
file, its entry into the lockfile, the runner, the keelson block in
`.gitattributes` ([Lockfile and updates](lockfile-and-updates.md#content-hash),
[ADR 0041](../adr/0041-keelsons-generated-files.md)), and the adapter files, as
[`sync`](#sync) writes them, in the same plan. The keelson file must exist and
name the pack's source; `source add` creates it.

On a pack that is installed, `add <pack>` removes any pin, then does exactly
what [`update <pack>`](#update) does: the newest newer version of the same major
is applied, and a newer major version is asked about, or with `--yes`, without a
terminal or in CI, reported and left undone. An installed, unpinned pack that is
up to date changes nothing. `add <pack>@<version>` on an installed pack moves it
to that version and pins it, with no major question, also with `--yes`; a lower
version is allowed. The edited-file refusal applies as for `update`. When the
pack's update is refused, or left undone for a yes it does not get, `add` writes
nothing, the pin included, and names each reason; only a newer major version
left undone in a non-interactive run lets `add <pack>` still remove the pin and
apply what `update` applies
([ADR 0046](../adr/0046-add-on-an-installed-pack-and-unpinning.md)). A pack that
came through a bundle keeps its bundle.

`add <bundle>` subscribes the repository to the bundle
([ADR 0021](../adr/0021-bundles-are-subscriptions.md)). It reads the bundle at
its newest version that is not a pre-release, of any major, and writes the
bundle into `bundles` in the keelson file and into the lockfile's `bundles` with
that version and commit. Each pack the bundle lists that is not declined for it
is installed at the pack's newest version that is not a pre-release, with the
bundle as `via` in its lockfile entry, and is not written into `packs`. A listed
pack that is already installed keeps its version and how it came: a direct pack
stays direct, and a pack that came through another bundle keeps that bundle. The
listed packs, the packs they require and the suggestions accepted are installed
in one plan, all or nothing, and each follows every rule below as if it were
added on its own. A bundle is always followed at its newest allowed version, so
`add <bundle>@<version>` is refused, and so is a bundle whose source has only
pre-release versions of it.

A pack's required packs are installed with it, in the same plan, all or nothing
([ADR 0022](../adr/0022-dependencies-by-name.md)). A bare name in `requires` is
a pack of the same source, and `official/<name>` is a pack of the keelson file's
`official` source; when the keelson file has no `official` source, `add` refuses
and says to run `keelson source add official <url>`. Each required pack that is
not installed is installed at its newest version that is not a pre-release,
together with the packs it requires in turn. A required pack that is already
installed is left at its version. Each required pack is validated, needs consent
and follows its source's rules as if it were added on its own, and name
collisions are checked across every pack in the plan. The plan names each
required pack with "required by" and the pack that requires it. A required pack
is written into `packs` like a direct add, and stays installed when the pack
that required it is removed. The lockfile entry of each installed pack records
the packs it requires, as `requires`
([ADR 0045](../adr/0045-required-packs-in-the-lockfile-and-packs.md)).

Suggested packs are offered once per add, for every pack the plan installs: the
named pack or the bundle's packs, and their required packs. An interactive run
asks one yes/no question, default no, for each suggested pack that is not
installed and not already in the plan. A yes installs it like a direct add, into
`packs`, with the packs it requires; the packs it suggests are not offered. A no
is not recorded. With `--yes`, without a terminal or in CI, the plan lists each
suggested pack and installs none, and a suggestion does not by itself make the
exit non-zero: it is optional, not a decision left undone. A suggested
`official/<name>` while the keelson file has no `official` source is listed with
the way to add the source, and not asked about.

Hooks, checks and MCP entries from a local folder need a yes that names each
one, and scripts from a non-official source need script consent. A run with
`--yes`, without a terminal or in CI gives neither: when the plan needs one, it
prints the plan, names the missing consent, and exits non-zero without writing.
The pack's MCP entries are recorded in its lockfile entry and written into the
agents' MCP config, as [`sync`](#sync) writes them
([ADR 0051](../adr/0051-mcp-entries-in-the-lockfile.md)). The plan shows the
agent report, and with `--json` holds it as `agents` and `notInstalled`, as for
[`sync`](#sync). The pack's hooks are recorded in its lockfile entry, and the
agents' hook config calls the runner for their events, as [`sync`](#sync) writes
it ([ADR 0059](../adr/0059-hook-config-writer.md)). The pack's checks are
recorded in its lockfile entry, and [`checks`](#checks) runs them.

The pack's `facts` are recorded in its lockfile entry. For every pack the plan
installs, the plan names each fact it needs that the root of the facts file does
not set: a short fact in `facts.requires`, and a long fact named in
`facts.reads` with no entry in `docs` that no pack in the plan or the lockfile
lists in `facts.writes`
([ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)). An
interactive run asks once whether to enter the missing short facts, then asks
for each with a plain prompt, and the plan writes the answers into the facts
file. A missing fact never stops the add and never changes the exit code. With
`--json`, the plan holds them as `missingFacts`, each with its `key`, the
`packs` that need it and `long`
([Project layer](project-layer.md#install-time-facts-check),
[ADR 0070](../adr/0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)).

The plan shows the pack's validator warnings. A `link-unchecked` warning is left
out when the linked file belongs to a pack in the plan or the lockfile
([Validator](validator.md#triggers-and-links),
[ADR 0082](../adr/0082-quiet-install-for-packs-that-fill-each-other.md)).

Without a version, `add` installs the newest version of the pack that is not a
pre-release, of any major. When the source has only pre-release versions of it,
`add` refuses and says to name a version. `<pack>@<version>` installs that exact
version, a pre-release included, and writes the pack into both `packs` and
`pinned`. A version the source does not have is refused, and the refusal lists
the versions it has. A local folder holds one version of each pack, so only that
version can be named. Like `update`, `add` stops, writing nothing, when the tag
of a version the lockfile records from a git source it lists has moved
([Lockfile and updates](lockfile-and-updates.md#fetch-mechanics)).

**Exit codes:** non-zero on a validation error, a name collision with another
pack, a name collision with project-owned content in a run without questions and
without `--collisions`, missing consent, a refused install, a moved tag, or a
version named for a bundle. On an installed pack, the exit codes of
[`update`](#update) apply.

```
npx @keelson-sh/keelson add official/software-engineering
npx @keelson-sh/keelson add official/grilling@0.1.1
npx @keelson-sh/keelson add myteam/release-notes
```

### remove

```
keelson remove <pack | bundle>
```

Removes a pack's files and its entries in the lockfile and adapter files.
Refuses while another installed pack requires it, and names each dependant
([ADR 0022](../adr/0022-dependencies-by-name.md)). It reads that from the
`requires` of each pack's lockfile entry, so it needs no access to the sources
([ADR 0045](../adr/0045-required-packs-in-the-lockfile-and-packs.md)). A fork
whose recorded `requires` names the pack refuses it the same way, named as the
fork ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)); so does it for
a pack of a bundle that `remove <bundle>` would take. Removing a pack that came
through a bundle records it under `declined` for that bundle in the keelson
file, so `update` does not offer it again
([ADR 0021](../adr/0021-bundles-are-subscriptions.md)).

`remove <bundle>` ends the subscription: it takes the bundle out of `bundles` in
the keelson file, with its `declined` list, and out of the lockfile, and removes
every pack that came through it (its `via`), as `remove <pack>` does. Packs
added directly stay, also when the bundle lists them. When a pack that came
through the bundle is required by a pack that stays, or has an edited file,
`remove` refuses as a whole, names each such pack with its dependant or file,
and writes nothing ([ADR 0047](../adr/0047-remove-a-bundle.md)).

Besides deleting the pack's files, `remove` removes the folders the deletes
leave empty inside the pack's skill folders and its folders under
`.agents/keelson/hooks/`, `checks/` and `licenses/`. A folder that still holds
something, such as a file added by hand to a skill folder, stays, and the plan
names it. It takes the pack out of `packs` and `pinned` in the keelson file, and
writes the lockfile, the runner, the keelson block in `.gitattributes` and the
adapter files without it ([ADR 0041](../adr/0041-keelsons-generated-files.md)):
the copies of its skills are deleted, with the folders that leaves empty. A
locked file that is already missing is not an error.

When a file the pack installed was edited, `remove` refuses, names each such
file, and writes nothing. The ways out are restoring the file, or deleting the
pack's files by hand and running `remove` again; an edit is never lost by a
command ([ADR 0043](../adr/0043-remove-refuses-edited-files.md)).

**Exit codes:** non-zero when another pack requires it, when a file it would
delete was edited, when the pack or bundle is not installed, or when a
non-interactive run without `--yes` only showed the plan.

```
npx @keelson-sh/keelson remove official/tdd
npx @keelson-sh/keelson remove official/software-engineering
```

### update

```
keelson update [pack | bundle | fork]
```

Updates all installed packs and subscribed bundles, or the one pack or bundle
named. It shows the plan and applies it: newer minor and patch versions apply; a
new major version, a pack newly added to a subscribed bundle, and a pack a
bundle no longer lists, are asked about. Pinned packs are left alone. See
[Lockfile and updates](lockfile-and-updates.md#update-flow).

For each pack, `update` lists its source's versions, each source once, and stops
when a tag of a locked version moved
([Lockfile and updates](lockfile-and-updates.md#fetch-mechanics)). Pre-release
versions are ignored. The newest newer version of the same major is applied.
When a newer major version exists, an interactive run asks about the newest
version of the newest major. On a no, or in a run with `--yes`, without a
terminal or in CI, the newest newer version of the same major is applied when
there is one, and the major version is reported as left undone.

A fork is left alone. Update lists the source of the pack each fork came from,
and notes the newest version that is not a pre-release, of any major, when it is
newer than the fork's base, and a fork whose content still equals its recorded
hash as unmodified, with the suggestion to install the pack again with
`keelson add <from>`. A fork's base tag is never checked for having moved, and a
fork whose source the keelson file no longer names gets a note. `update <fork>`,
by the fork's name or the pack it came from, says it is a fork and leaves it
alone. None of this changes the exit code
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).

A pinned pack is left alone, also when it is named; `update <pack>` on a pinned
pack says that it is pinned and that `keelson add <pack>` unpins it
([ADR 0046](../adr/0046-add-on-an-installed-pack-and-unpinning.md)). A locked
version that its source no longer offers is reported; its files stay, and it is
not an error. A local folder offers one version of each pack, the one it holds:
at the installed version with the same content hash the pack is up to date, at
the installed version with other content it is installed again, and another
version follows the rules above. A pack that came through a bundle is updated
like any other and keeps its bundle.

A subscribed bundle follows the same version rules as a pack, and is never
pinned: its newest newer version of the same major is applied, and a newer major
version is asked about, or reported as left undone
([ADR 0021](../adr/0021-bundles-are-subscriptions.md)). The bundle's new version
and commit go into the lockfile's `bundles`, and a locked bundle version that
its source no longer offers is reported, as for a pack. `update <bundle>`
updates the bundle and every pack that came through it, and `add <bundle>` on a
subscribed bundle does exactly the same. Update reads each bundle at the version
it moves to, or at its locked version, and compares its list with what is
installed:

- A pack the bundle lists that is not installed and not declined for it is
  offered. An interactive run asks whether to install it. A yes installs it at
  its newest version that is not a pre-release, with the bundle as its `via` and
  with the packs it requires, as part of the plan. A no records it under
  `declined` for the bundle in the keelson file, and a declined pack is never
  offered again. A run with `--yes`, without a terminal or in CI reports it and
  leaves it undone. A listed pack that is installed directly stays direct and is
  not offered.
- A pack that came through the bundle and that the bundle no longer lists, which
  arrives only with a new major version of the bundle
  ([Pack format](pack-format.md#version-numbers)), is asked about in an
  interactive run. A yes removes it as `remove` does; a no keeps it and moves it
  into `packs`, without `via`. A run without questions reports it and leaves it
  as it is.

The plan shows, per pack, the old and new version, the files it creates, changes
and deletes, and every executable change by name: a hook, a check, or a script
in a skill folder that is new or changed. Files a new version no longer has are
deleted, with the folders that leaves empty, as `remove` does. The adapter files
are written as [`sync`](#sync) writes them, in the same plan. A new version that
requires a pack that is not installed installs it as part of the plan, into
`packs`, and the plan names it with "required by"
([ADR 0045](../adr/0045-required-packs-in-the-lockfile-and-packs.md)). Each
updated pack's lockfile entry gets its new version, commit, hash, files,
`requires` and consent. A plan that changes something shows the agent report
([Reporting what an agent cannot use](adapters.md#reporting-what-an-agent-cannot-use)),
and with `--json` holds it as `agents` and `notInstalled`, as for
[`sync`](#sync). The plan names each fact that a pack whose version or content
it changes needs and the facts file does not set, as [`add`](#add) does
([Project layer](project-layer.md#install-time-facts-check)).

A new version from a non-official source is validated, and its scripts need
script consent when a script is new or its hash changed; scripts already
consented to are not asked about again
([Sources and trust](sources-and-trust.md#script-consent)). Hooks, checks and
MCP entries from a local folder need their yes as at [`add`](#add). An
interactive run asks for each yes before it shows the plan, with what it covers.

For each script that needs a new yes, the question and the plan show a unified
diff against the installed script, with three lines of context, headed
`--- <installed path> (<old version>)` and
`+++ <installed path> (<new version>)`. Lines are compared after the content
hash's line-ending rule
([Lockfile and updates](lockfile-and-updates.md#content-hash)). A new script is
shown as all added lines, and a binary script, one with a NUL byte, as one line
saying that it changed. With `--json`, each diff is in the report as text.

Some items are left undone while the rest of the plan applies. The plan names
each, with the reason and the way out:

- a pack with an edited or deleted file that the update would change or delete,
  or a file added to one of its skill folders at a path the update writes; the
  ways out are `keelson repair` and `keelson fork`
  ([Lockfile and updates](lockfile-and-updates.md#conflicts));
- a pack whose new version, or a pack it newly requires, uses a name or path
  that another pack uses ([ADR 0040](../adr/0040-name-collisions.md)), or a name
  that project-owned content uses, in a run with `--yes`, without a terminal or
  in CI. In an interactive run, such a name is asked about as for [`add`](#add):
  replacing applies the pack, and keeping leaves the pack and the packs it newly
  requires at their installed versions, named as declined; a pack a bundle newly
  lists that is kept out, or that requires a pack kept out, is recorded under
  `declined`
  ([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md));
- a pack a bundle no longer lists that the person said yes to removing, while a
  pack that stays requires it or one of its files was edited; it stays as it is,
  with its `via`;
- in a run with `--yes`, without a terminal or in CI: a newer major version of a
  pack or bundle, a pack whose new version needs script consent or a yes for a
  local folder's hooks, checks or MCP entries, a pack a bundle newly lists, and
  a pack a bundle no longer lists;
- in an interactive run: a pack whose new version needs a yes that the person
  says no to, or uses a name whose project-owned content the person keeps. It
  stays at its installed version, and the plan names it as declined.

A validation error, or any other step that fails, stops the whole update, and
nothing is written.

**Exit codes:** non-zero if any step fails (nothing is written), if a pack-owned
file was edited and the update would change it, if a new version collides, if a
pack a bundle no longer lists could not be removed, if a non-interactive run
left a major version, consent, an offered pack or a pack a bundle no longer
lists undone, or when a non-interactive run without `--yes` only showed the
plan. An interactive no to a major version, to a yes, to an offered pack or to
removing a pack, and a keep of project-owned content, is a decision and exits 0,
and so do a pinned pack and a version gone from its source.

```
npx @keelson-sh/keelson update
npx @keelson-sh/keelson update official/grilling
npx @keelson-sh/keelson update official/software-engineering
```

### outdated

```
keelson outdated
```

Shows the same plan as `update` and changes nothing. It asks nothing: a newer
major version, and a pack a bundle newly lists or no longer lists, are shown as
left undone, as in a run with `--yes`. A pinned pack's newer version is shown as
information. With `--json` it prints the plan as data: whether the repository is
behind, the files, notes and warnings; per pack the installed version, the
version update would install, a newer major version, the pin and a pinned pack's
newer version, a version gone from its source, the files, the executable changes
and what is left undone; per bundle the locked version, the version update would
move it to, a newer major version, a version gone from its source, the packs it
offers and what is left undone; and per fork its name, `from`, base version, a
newer version of the pack it came from, and whether it is unmodified
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).

**Exit codes:** non-zero when the repository is behind: `update` would apply or
ask about something. That is a newer version of a pack that is not pinned or of
a bundle, a pack a bundle lists that is not installed and not declined, also
when the bundle is already at its newest version, and a pack a bundle no longer
lists. A pinned pack's newer version, a version gone from its source and a
fork's notes do not count. Also non-zero when a step fails, as for `update`.

```
npx @keelson-sh/keelson outdated --json
```

### list

```
keelson list
```

Shows what is installed: packs with versions, sources and the bundle each came
through, bundles, forks, each marked unmodified while its content still equals
its recorded hash ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)),
project-owned content, and the repository's passive context cost
([Validator](validator.md#size-and-context-cost)). Packs from non-official
sources are labelled unverified.

Project-owned content is each folder under `.agents/skills/` and each `.md` file
under `.agents/rules/` that no installed pack owns. The passive cost adds up the
validator's estimate for every `auto` skill and every `always` rule, pack-owned
and project-owned, and says that it is an estimate. A skill is `manual` when its
installed `SKILL.md` has `disable-model-invocation: true`
([Pack format](pack-format.md#auto-and-manual)). `list` never writes. Without a
lockfile it says that no packs are installed.

```
npx @keelson-sh/keelson list
```

### browse

```
keelson browse [--category <name>] [--role <name>] [--language <tag>]
```

Shows the packs a source offers as a tree, by category, from its
[catalog index](pack-format.md#the-catalog-index)
([ADR 0101](../adr/0101-keelson-browse.md)). It reads the official catalog and
local-folder sources in the keelson file, or the official catalog when there is
no keelson file; another source is named, with no index. It never writes or
asks.

- **Reading:** one shallow fetch of a git source's `HEAD`, read from git's
  object store; a local folder is read from disk. The index and the manifests
  are read at that commit, versions from the tags. A pack not yet tagged is
  shown as not yet released. Nothing is cached. In a terminal, a line on
  standard error says the catalog is being read. An index that is not a JSON
  object of format 1 counts as a source that cannot be read.
- **Each pack:** its description, bundles and roles; that it writes in the
  project's language (its facts read `language.ui` or `language.prose`), or its
  language tags; its state here: installed (version, and the bundle it came
  through), forked, declined, or not installed; and the command that adds it,
  with `keelson source add` first when there is no keelson file. Then the
  official index's listed outside skills, as a link with their licence.
- **Filters:** `--category` and `--role` name an entry of the index's lists; an
  unknown name is refused, naming the known ones. `--language <tag>` shows packs
  tagged with it, or with a tag of it with a region (`pt` shows `pt-BR`), and
  packs that write in the project's language; outside skills have no language
  and are not shown with it.
- **Untrusted text:** every string from an index or a manifest is printed
  without control characters, terminal escape sequences or bidirectional
  overrides, and is cut to a length limit: 300 characters for a description. An
  entry whose name, URL, commit or licence does not match its pattern is left
  out, with a note.
- **`--json`:**
  `{ packs: [...], listed: [...], categories, roles, withoutIndex, unreachable: [{ source, reason }], notes }`;
  each pack has `name` with its namespace, `source` (`name`, `location`,
  `kind`), `unverified`, `category`, `roles`, `languages` or
  `projectLanguage: true`, `description`, `bundles`, `version` (the newest
  tagged version, absent when none) and `state`: `installed` with `installed`
  (`version`, and `via`, null when added directly), `forked` with `fork`,
  `declined` with `declinedIn`, or `not-installed`. A released pack that is not
  installed or forked has `commands`, the commands that add it, in order. Each
  listed skill has `name`, `url` (its folder at its commit), `repository`,
  `path`, `commit`, `license`, `category`, `roles` and `description`.
  `categories` and `roles` are `{ name, description }`, in the index's order.
  `withoutIndex` names each source with no index: `no-index` for one browse read
  that has no `catalog.json`, `not-read` for a git source other than the
  official catalog. `notes` names each entry left out.

**Exit codes:** `2` for an argument or an unknown option; `1` when no source can
be read, or `--category` or `--role` names no entry, with nothing on standard
output under `--json`. A source that cannot be read among others gets a line,
and the code does not change.

```
npx @keelson-sh/keelson browse --category writing --language fa
```

### why

```
keelson why <path>
```

Says which pack owns a file, or that it is project-owned.

The answer names the pack and its version, with the bundle the pack came
through, or says that the file is one of keelson's own: the keelson file, the
lockfile, the runner, or, for `.gitattributes`, the keelson block in it. A file
inside a pack's skill folder that the lockfile does not list is project-owned,
and the answer says which pack's folder it sits in, because verify reports it.
The path is read from the repository root; `./` and `\` separators are accepted.
`why` never writes.

**Exit codes:** `2` when the path is outside the repository.

```
npx @keelson-sh/keelson why .agents/skills/grilling/SKILL.md
```

## Consistency

### sync

```
keelson sync
```

Regenerates every adapter file, keelson block and config entry from the
canonical content and the agent table ([Adapters](adapters.md)), with the runner
and the keelson block in `.gitattributes`, and rewrites the lockfile's
`adapters` and `agentTable`. It works from the lockfile, the keelson file and
what is on disk. Run it after adding or changing project-owned content, after
changing agents, or after a merge conflict in the lockfile
([Lockfile and updates](lockfile-and-updates.md#conflicts)). Prints the agent
report. It is a writing command: it shows its plan first and applies it all or
nothing ([Common behavior](#common-behavior)).

What this version writes:

- the skills folders the keelson file's agents need, each second folder with a
  copy of every skill under `.agents/skills/`, pack-owned and project-owned
  ([Adapters](adapters.md#skills-folders),
  [ADR 0049](../adr/0049-project-owned-skills-and-rules-in-stage-4.md)); copies
  that are no longer needed are deleted, with the folders that leaves empty;
- the keelson block in `AGENTS.md`, with the rule index of every rule in
  `.agents/rules/`, whatever agents are listed
  ([Entry files and rules](adapters.md#entry-files-and-rules));
- each agent's entry pointer, such as `@AGENTS.md` in `CLAUDE.md` for Claude
  Code, as a file of its own or in a keelson block; the pointer of an agent that
  is gone is taken away;
- a native rule copy of each scoped rule for the agents with scoped rules,
  except Claude Code's beside Cursor's terminal UI
  ([ADR 0050](../adr/0050-rule-copies-beside-terminal-ui.md)); copies of a rule
  or an agent that is gone are deleted;
- the MCP entries of the installed packs, from their lockfile entries
  ([ADR 0051](../adr/0051-mcp-entries-in-the-lockfile.md)), and the project's
  own, from `.agents/project/mcp.json`
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)), in
  each MCP file the agents read, with every other setting in those files kept;
  entries of a pack, a project entry or an agent that is gone are taken out, and
  a file left empty is deleted ([MCP config](adapters.md#mcp-config));
- the hook config: for each agent whose row maps hooks, a line that calls the
  runner for each event an installed hook or a hook in
  `.agents/project/hooks.json` is on, in the project's own hook file beside its
  own hooks, or in a hook file of keelson's own, such as
  `.github/hooks/keelson.json`; no hook config when no hook is installed. Lines
  of an event, a pack or an agent that is gone are taken out, and a file left
  empty is deleted ([Hook config](adapters.md#hook-config),
  [ADR 0059](../adr/0059-hook-config-writer.md)); lines of an event only a
  project hook was on go when that hook goes;
- the runner and the keelson block in `.gitattributes`;
- the lockfile, created with no packs when the repository has none. Its pack
  entries stay as they are: rebuilding them needs the packs' sources.

`add`, `update` and `remove` write the same files in the same plan as their own
changes, and the lockfile's `notInstalled` from the agent report. `sync`, `add`
and `update` show the agent report with the plan
([Reporting what an agent cannot use](adapters.md#reporting-what-an-agent-cannot-use)).

The plan says when the agent table's date differs from the lockfile's
`agentTable`, so the change came from the agent table and not from a pack. The
agent report names each agent that may load a skill twice
([No skill loaded twice](adapters.md#no-skill-loaded-twice)), and each agent
that reads the MCP servers from two files keelson writes
([MCP config](adapters.md#mcp-config)). The plan says when a keelson block is
added at the end of `AGENTS.md` or of a pointer's file, when a pointer file
keelson created is left because it holds more than the pointer, and when
`AGENTS.override.md` exists, which Codex reads in place of `AGENTS.md`. It warns
about each rule it cannot read, which the index and the copies leave out. With
nothing to change, it says so, and still shows the agent report. With `--json`,
its report also holds `skillFolders`, the skills folders written,
`duplicateSkills`, the agents that may load a skill twice, and the agent report
as `agents`, one entry per agent with its id, state and one value per column,
and `notInstalled`.

`sync` refuses, and writes nothing, when the repository has no keelson file,
when the keelson file names an agent the agent table does not have (naming each
with its closest known ids, as [`agents add`](#agents) does), when a second
skills folder holds a file keelson did not write, when a file keelson did not
write holds the path of a native rule copy, when a skill or scoped rule it
copies has a path that is not plain, when an agent's MCP file holds a server
keelson did not write under the name of one it writes, when such a file is not
plain JSON (for `opencode.jsonc`, it has comments or trailing commas), is not
TOML as keelson reads it, or writes the servers' key as a value, when two
installed packs have MCP servers of the same name
([MCP config](adapters.md#mcp-config)), when `.agents/project/hooks.json` or
`.agents/project/mcp.json` is not valid, naming the file and each problem
([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)), when an
agent's hook file holds keelson's line in an entry keelson did not write, or is
not plain JSON, when a file keelson did not write holds the path of keelson's
own hook file, and when such a file's `hooks` or an event's list there is not an
object or a list ([Hook config](adapters.md#hook-config)). `add`, `update` and
`remove` refuse in the same cases, writing nothing.

**Exit codes:** non-zero when it refuses, and when a non-interactive run without
`--yes` only showed the plan. `2` when given an argument.

```
npx @keelson-sh/keelson sync
```

### verify

```
keelson verify
```

Checks every hash against the lockfile
([Lockfile and updates](lockfile-and-updates.md#read-only-enforcement)) in the
folder it runs in. It is the same code as the runner's `verify` and prints the
same text: one block per finding, with the file, the severity, the finding's id,
what differs and the way out, then a summary line
([Failure output](lockfile-and-updates.md#failure-output)). With `--json` it
prints the findings as data. It never writes.

**Exit codes:** `1` on any mismatch, when the lockfile is missing or not valid,
when the lockfile points at a local folder, or when
`.agents/project/hooks.json`, `checks.json` or `mcp.json` is not valid
([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)). A
secret-looking value in the facts file is a warning only, and so is a hook
payload mismatch the runner recorded in the git folder
([ADR 0058](../adr/0058-hook-limit-and-mismatch-record.md)). `2` when given an
argument.

```
npx @keelson-sh/keelson verify
```

### repair

```
keelson repair [pack]
```

Restores pack-owned files to their locked content by fetching the locked version
again. Needs access to the source.

With no argument it covers every installed pack with an edited or missing file;
packs whose files all match are not fetched. `repair <pack>` covers that pack
only. When nothing differs it says there is nothing to repair. A tag that moved
stops it, as for every command that fetches a locked version, and a locked
version its source no longer offers is refused. A pack from a local folder is
repaired only when the folder still holds the locked version with the locked
hash. A fork is refused: its files are project-owned
([ADR 0072](../adr/0072-repair.md)).

It shows a plan of the files it restores and asks, and writes the generated
files as [`sync`](#sync) does in the same plan, so a file added to a pack's
skill folder is copied to the second skills folders, as sync copies it. The
lockfile's pack entries do not change. A file added to a pack's skill folder is
not deleted: the plan names it with verify's way out.

**Exit codes:** `0` when the files are restored, or nothing differs. `1` when a
file added to a pack's skill folder is left, when the name is a fork or not
installed, when the locked version cannot be read as the lockfile records it,
and when a non-interactive run without `--yes` only showed the plan. `2` when
given more than one name.

```
npx @keelson-sh/keelson repair official/grilling
```

### checks

```
keelson checks [--staged]
```

Runs the checks of the installed packs and the project's own checks in
`.agents/project/checks.json`, all at once, and prints their findings
([Pack format](pack-format.md#checks),
[ADR 0060](../adr/0060-how-the-runner-runs-checks.md),
[ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)). Without
an option it checks the whole repository. With `--staged` it asks git for the
staged files, leaving out deleted files and submodules, and passes them to each
check. It is the same code as the runner's `checks` and prints the same text:
per finding, the file and line, the pack and the check, the message and the
check's description, then a summary line. A project check comes after the
packs', named `project` where a pack's name would be: `project/<id>` in the text
and `"pack": "project"` in the data. A fork's checks come after the packs' and
before the project's, named by the fork: `tdd/<id>` and `"pack": "tdd"`
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)). With `--json` it
prints the report as data. A check that cannot run is a finding. What a check
prints is not shown. It never writes.

| Option     | Effect                                                                                 |
| ---------- | -------------------------------------------------------------------------------------- |
| `--staged` | Check only the files staged for commit, for a pre-commit hook. Needs a git repository. |

**Exit codes:** `0` when no check returned a finding, and when there are no
checks, which it says in one line. `1` on any finding; and, with one line and no
check run, when the lockfile is missing or not valid, when
`.agents/project/checks.json` is not valid or cannot be read, when the facts
file cannot be read or is not valid JSON, or with `--staged` when git is
missing, the folder is not in a git repository or git fails. `2` when given an
argument.

```
npx @keelson-sh/keelson checks
npx @keelson-sh/keelson checks --staged
```

## Forks

### fork

```
keelson fork <pack>
```

Turns a pack into project-owned content, in place, and records what it came from
([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)). The files are not
changed. See [Lockfile and updates](lockfile-and-updates.md#forks).

The pack moves from the lockfile's `packs` to `forks`, under its name without
the namespace, and leaves the keelson file's `packs` and `pinned`. Its lockfile
entry keeps the pack entry's lists and files, so its hooks, checks, MCP entries
and facts keep working
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)). A forked member of a
subscribed bundle counts as installed for the bundle, and nothing is recorded as
declined. A pack another installed pack requires can be forked; the plan notes
that the fork stands in for it, and `add` and `update` never install the
original beside it. A pack with edited files can be forked, and its edits become
the fork's changes. It shows the plan and asks, as every writing command does,
and writes the adapter files, the runner, the `.gitattributes` block and the
lockfile as [`sync`](#sync) does.

`add` on a forked pack asks whether to replace the fork, as [`add`](#add) says
([ADR 0067](../adr/0067-asking-which-to-keep-on-a-name-collision.md)).

**Exit codes:** `1` when the pack is not installed, is already a fork, its name
without namespace is already a fork's or is `project`, and when a
non-interactive run without `--yes` only showed the plan. `2` without exactly
one `<source>/<name>`.

```
npx @keelson-sh/keelson fork official/tdd
```

### fork diff

```
keelson fork diff <name>
```

Prints the fork's changes as a patch against its base version, and flags lines
that look project-specific
([ADR 0025](../adr/0025-sending-improvements-upstream.md)). A user who does not
maintain the catalog can attach the patch to a GitHub issue on
`keelson-sh/keelson-catalog`.

`<name>` is the fork's name, or the pack it came from. The base is read from the
fork's source at its recorded version; its tag must still point at the recorded
commit. A local folder is read only when it still holds the base, with the
recorded hash. The fork's files are the paths its lockfile entry records and any
file now in one of its skill folders
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).

Standard output is a unified patch that `git apply` takes in the source
repository, with three lines of context: each file is headed
`--- a/<folder>/<path>` and `+++ b/<folder>/<path>`, where `<folder>` is the
pack's folder in the source, such as `packs/tdd`, and `<path>` the file's path
inside the pack. A new file has `--- /dev/null`, a deleted one `+++ /dev/null`,
and a binary file is one line saying that it changed. Lines are compared after
the content hash's line-ending rule.

The validator's generic-content rules (`stated-command`, `stack-name`,
`fact-unknown`, `fact-unlisted`, `product-name`) and `secret` run on the fork's
files with the base manifest's `stack` and `facts`, honouring exemption comments
([Validator](validator.md#generic-content)). Each finding on an added line is a
flag, printed on standard error as `<file>:<line> warning <rule>: <message>`,
with the fork's installed file, so redirecting standard output keeps the patch
clean. With `--json` it prints `{ "patch": …, "flags": [ … ] }`. A fork with no
changes prints nothing on standard output and one line on standard error.

**Exit codes:** `0` when the patch is printed, flags or not, and when there is
no change. `1` when the name is not a fork, the source is not in the keelson
file or cannot be read, the base version is gone or its tag moved, or a local
folder no longer holds the base. `2` without exactly one name.

```
npx @keelson-sh/keelson fork diff tdd > tdd.patch
```

### fork upstream

```
keelson fork upstream <name>
```

Prints the upstream diff from the fork's base version to the newest version of
the pack it came from.

The newest version is the newest that is not a pre-release, of any major. The
patch has the shape of [`fork diff`](#fork-diff)'s, from the base's files to the
newest version's, for porting a fix to the fork by hand. The base is read and
checked as for `fork diff`. When the base is the newest version, it prints one
line on standard error. With `--json` it prints `{ "patch": …, "flags": [] }`
([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).

**Exit codes:** as for [`fork diff`](#fork-diff).

```
npx @keelson-sh/keelson fork upstream tdd
```

## Sources, agents, facts

### source

```
keelson source add <name> <url | path>
keelson source remove <name>
keelson source list
```

Manages the sources the repository uses
([Sources and trust](sources-and-trust.md)). The name `official` is reserved for
the official catalog. A local folder can be given in place of a URL, for trying
unreleased packs; a lockfile that points at one fails verify
([ADR 0025](../adr/0025-sending-improvements-upstream.md)).

- `source add` checks that a local folder is a source: it holds `packs/` or
  `bundles/`, at its root or under the `root` its `keelson-source.json` names
  ([Pack format](pack-format.md#source-layout)). The path is recorded as given;
  a relative path is read from the repository root. When the repository has no
  keelson file, `source add` creates one with no agents and only the new source;
  `init` writes `official`
  ([ADR 0038](../adr/0038-resolve-apart-from-install.md)). A name already used
  for another URL or folder is refused: remove it first. Adding a name again
  with the same location changes nothing.
- `source remove` refuses while a bundle, pack or pinned entry in the keelson
  file, or a pack or bundle in the lockfile, uses the source, and names each
  one. The keelson file may not name a source it does not have
  ([Lockfile and updates](lockfile-and-updates.md#the-keelson-file)). A fork
  does not keep its source: it is project-owned, and `fork diff` and
  `fork upstream` then say the source is not named
  ([ADR 0071](../adr/0071-forks-entry-name-and-commands.md)).
- `source list` shows each source's name, URL or path, and kind: official, git
  or local folder.

**Exit codes:** non-zero when `official` is given with a path or with a URL
other than the official catalog's, when the name is invalid or already used for
another location, when the folder is not a source, or when `source remove` names
a source that is not there or is still in use.

```
npx @keelson-sh/keelson source add myteam git@git.example.com:team/agent-packs.git
npx @keelson-sh/keelson source add dev ../keelson-catalog
npx @keelson-sh/keelson source list
```

### agents

```
keelson agents
keelson agents known
keelson agents add <id>...
keelson agents remove <id>...
```

Shows the agents the project uses, with each agent table row's state and the
agent report ([Adapters](adapters.md#reporting-what-an-agent-cannot-use)), lists
every agent keelson knows, and changes the list. Changing the list runs sync.

- `agents` shows the report for the repository as it is, as `sync` would write
  it, with a column of each agent's name after its state
  ([ADR 0084](../adr/0084-agent-row-names.md)), and writes nothing. With
  `--json`, it prints `agents`, one entry per agent with its id, state, name and
  one value per column, `notInstalled` and `notes`. The project's own hooks and
  MCP entries count, as in `sync`, and a `.agents/project/hooks.json` or
  `mcp.json` that is not valid stops it, naming the file and each problem
  ([ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)).
- `agents known` prints every row of the agent table, in the table's order, with
  its id, state and name ([Adapters](adapters.md#row-states)). With `--json`, it
  prints `agents`, one entry per row with its `id`, `state` and `name`. It reads
  no file, writes nothing and needs no keelson file or network
  ([ADR 0083](../adr/0083-shorter-agent-lists-and-agents-known.md),
  [ADR 0084](../adr/0084-agent-row-names.md)).
- `agents add <id>...` adds the agents at the end of the keelson file's
  `agents`, in the order given, and `agents remove <id>...` takes them out
  ([ADR 0095](../adr/0095-agents-add-takes-several-ids.md)). Either writes the
  keelson file and everything [`sync`](#sync) writes for the new list in one
  plan, all or nothing, shows the agent report, and refuses in the cases `sync`
  refuses.
- An id the agent table does not have is refused, and nothing is added or
  removed; each such id is named. The refusal names the closest known ids, at
  most three, or says that none is close, and points to `keelson agents known`;
  it does not list every id. A known id is close when, ignoring case, it is at
  most one edit (an inserted, deleted or replaced character) from the id given,
  two when the id given has more than four characters; when it begins with the
  id given and that has three or more characters; or when the id given is the
  known id followed by `-` and more. The closest come first, in the table's
  order on a tie
  ([ADR 0083](../adr/0083-shorter-agent-lists-and-agents-known.md)).
  `agents remove` also takes an id the table does not have when the keelson file
  lists it. Adding an agent that is listed, or removing one that is not, changes
  nothing for that agent and says so; an id given twice counts once.
- Without a keelson file, `agents` says that the repository lists no agents, and
  `agents add` and `agents remove` refuse: `source add` creates the file.

**Exit codes:** non-zero when `agents add` or `agents remove` refuses, and when
a non-interactive run without `--yes` only showed the plan. `2` when `agents` or
`agents known` is given an argument, or `agents add` or `agents remove` is given
no id.

```
npx @keelson-sh/keelson agents
npx @keelson-sh/keelson agents known
npx @keelson-sh/keelson agents add claude-code codex kimi-code
```

### facts

```
keelson facts
keelson facts set <key> <value...> [--workspace <path>]
```

Shows the facts file against what installed packs need, and sets a fact
([Project layer](project-layer.md)).

`facts` lists each fact the installed packs need, from their lockfile entries:
each short fact in `facts.requires` and each long fact, as `docs.<name>`, named
in `facts.reads`. For each, it shows the root value or `missing`, the packs that
need it, and the value of each workspace that sets it. A fact counts as set only
at the root
([ADR 0070](../adr/0070-facts-in-the-lockfile-and-the-install-time-facts-check.md)).
It writes nothing. With `--json`, it prints `facts`, one entry per fact with its
`key`, `long`, `packs`, `set`, `value` when set, and `workspaces`.

`facts set` takes any short fact key from the fixed set
([Project layer](project-layer.md#short-fact-keys)), or `docs.<name>` for the
path of a long fact. `stack.manifests`, a list, takes every argument after the
key as one item, and the list replaces the one in the file; every other key
takes exactly one value. `--workspace <path>` sets the value under
`workspaces.<path>`; the path is from the repository root, with `/` separators,
and must be a folder in the repository. `schema`, `workspaces` and keys outside
the fixed set are refused, and so is a value the facts file does not allow
([ADR 0069](../adr/0069-what-facts-set-accepts.md)). It writes the facts file in
one plan, creating it with `schema: 1` when it is missing and keeping every
other key. A value that is already set changes nothing.

**Exit codes:** `facts` exits 0 whatever is missing. Non-zero when the keelson
file, the lockfile or the facts file is not valid, when `facts set` refuses, and
when a non-interactive run without `--yes` only showed the plan. `2` when
`facts` is given an argument, or `facts set` is not given a key and one value,
or a list key and at least one item.

```
npx @keelson-sh/keelson facts
npx @keelson-sh/keelson facts set commands.test "npm test"
npx @keelson-sh/keelson facts set stack.manifests package.json services/api/package.json
npx @keelson-sh/keelson facts set docs.glossary docs/glossary.md
npx @keelson-sh/keelson facts set commands.test "uv run pytest" --workspace services/api
```

## For pack authors

### validate

```
keelson validate <path> [--json] [--strict]
```

Runs the validator on a pack or a whole source ([Validator](validator.md)).
`--strict` makes an unacknowledged trigger overlap an error, as a source's CI
uses it ([Validator](validator.md#triggers-and-links)).

**Exit codes:** `0` when no finding is an error; `1` when one is; `2` when the
path is neither a pack nor a source, or the command line is wrong.

```
npx @keelson-sh/keelson validate packs/tdd
npx @keelson-sh/keelson validate . --json
npx @keelson-sh/keelson validate . --strict
```

### release

```
keelson release
```

In a source: validates, checks the version rules, and creates the version tags
`keelson/<pack>/v<version>` for manifests whose version changed. For a source
with no CI ([Sources and trust](sources-and-trust.md#publishing-in-a-source)),
and for a source's CI, run with `--yes`
([ADR 0048](../adr/0048-release-from-a-source-repository.md)):

1. It runs at the root of the source's git repository and reads the source as
   committed at HEAD, from git's object store, under the `root` that HEAD's
   `keelson-source.json` names. It refuses uncommitted changes under that root,
   untracked files included, because the tags must name what was validated, and
   says to commit or stash them. Changes outside the root do not count.
2. It validates the whole source with `--strict`, as a source's CI does
   ([Validator](validator.md)). Any error stops it.
3. It checks the [version rules](validator.md#versions) of each pack and bundle
   against the repository's own `keelson/<name>/v<version>` tags, read locally
   with no network; an annotated tag counts as the commit it points at. A
   shallow repository is refused: fetch the full history with tags first.
4. It prints the findings as [`validate`](#validate) does, then a plan with each
   tag to create, by name, version and commit, and asks. After a yes it creates
   lightweight tags at HEAD, all or none. It pushes nothing, and prints the
   command that pushes the tags, naming the repository's only remote, or
   `origin`. With every pack and bundle tagged at its version, it says there is
   nothing to release.

**Exit codes:** non-zero on a validation error or a version-rule failure; no tag
is created. Also non-zero, with no tag, outside the root of a git repository, in
a repository with no commit, in a shallow repository, with uncommitted changes
under the source root, and without a terminal and without `--yes`, when it only
shows the plan.

```
npx @keelson-sh/keelson release
npx @keelson-sh/keelson release --yes --json
```

## The runner

Teammates and CI use the committed runner instead of keelson
([ADR 0023](../adr/0023-checks-are-node-scripts.md)):

```
node .agents/keelson/runner.mjs verify
node .agents/keelson/runner.mjs checks [--staged]
node .agents/keelson/runner.mjs sync
node .agents/keelson/runner.mjs hook <agent> <event>
```

| Subcommand             | What it does                                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify`               | Same as `keelson verify`. The CI enforcement point.                                                                                                            |
| `checks [--staged]`    | Same as `keelson checks`. CI runs it without an option, a pre-commit hook with `--staged`.                                                                     |
| `sync`                 | Copies project-owned skills to the second skills folders and records them in the lockfile and `.gitattributes`, so a teammate without keelson can add a skill. |
| `hook <agent> <event>` | Called by an agent's hook config. Runs the matching hooks and answers in that agent's format ([Adapters](adapters.md#hook-translation)).                       |

An unknown subcommand and a missing one exit `2`.

`sync` writes exactly what verify needs for the project's own skills, and
nothing else ([ADR 0066](../adr/0066-the-runners-sync.md)): a copy of every
project-owned skill in each second skills folder the keelson file's agents need,
chosen from the agent table as [`sync`](#sync) chooses them, deleting copies of
project-owned skills that are gone, with the folders that leaves empty; their
hashes in the lockfile's `adapters`; and the keelson block in `.gitattributes`,
with its hash. The result equals what `keelson sync` writes for those files. It
writes no rule index, rule copies, MCP or hook config, never touches a copy of a
pack-owned skill, and leaves the rest of the lockfile as it is, `writtenBy`,
`agentTable` and `notInstalled` included. Pack-owned files that fail verify are
left to verify. It does not show a plan or ask: it writes all or nothing, then
prints one line per file created, changed or deleted, one `remove-folder <path>`
line per folder it removes, and a summary such as
`sync: 1 file created, 2 changed, 2 deleted.`, or "Nothing to change.". It
refuses, writing nothing, when the lockfile or the keelson file is missing or
not valid, naming the file and saying to run `keelson sync`; it never creates
either file. It also refuses where `keelson sync` does for these files: when the
keelson file names an agent the agent table does not have, when a second skills
folder holds a file keelson did not write, and when a project skill it copies
has a path that is not plain. With such an unknown agent, verify skips only its
check for project skills that have no copy. It exits `0` when it wrote or had
nothing to change, `1` when it refuses, printing the message, any detail lines
and the fix, and `2` when given any argument, `--json` included.

`hook` reads the agent's payload from standard input, runs the installed packs'
hooks and then the project's own in `.agents/project/hooks.json`, and prints the
agent's reply ([Adapters](adapters.md#the-runners-hook),
[ADR 0065](../adr/0065-project-owned-hooks-checks-and-mcp-entries.md)). It
always exits `0`, because some agents read another exit code as a block: a
missing or extra argument, an agent or event it does not know, and anything that
goes wrong allow the action, with one warning.

The runner checks the repository that holds it, the folder that holds its
`.agents/` folder, from whatever folder it is started in. Its `verify` and
`checks` print the same text as `keelson verify` and `keelson checks`, take
`--json` to print the same data, and exit with the same codes; `checks` also
takes `--staged`. Any other argument is a usage error and exits `2`.

Below the runner's Node floor, `verify` and `checks` print one line saying they
need Node 22 or later, and run nothing. When the `CI` environment variable is
set, with any value, they then exit non-zero; elsewhere they exit `0`, so a
commit is never blocked ([ADR 0044](../adr/0044-verify-below-the-node-floor.md),
[ADR 0061](../adr/0061-checks-below-the-node-floor.md)). `sync` prints one line
saying it needs Node 22 or later, writes nothing and exits `0`, in CI too
([ADR 0066](../adr/0066-the-runners-sync.md)). `hook` runs no hook there and
allows, with one warning saying hooks need Node 22 or later, where the agent
shows warnings, and exits `0` ([Adapters](adapters.md#the-runners-hook)).
Without Node, the hook line does not start, and the agent allows
([ADR 0057](../adr/0057-hook-lines-and-replies-in-agent-rows.md)).
