# User journeys

These are the main flows through keelson. Each step names who acts: the person,
the keelson CLI, or the person's agent. Commands are specified in the
[CLI reference](../spec/cli.md), and terms in [concepts](../spec/concepts.md).

| Journey                                                                           | For                                 | Starts with                      |
| --------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------- |
| [Start a new project](#start-a-new-project)                                       | Anyone, often not an engineer       | `npx @keelson-sh/keelson init`   |
| [Adopt an existing repository](#adopt-an-existing-repository)                     | An engineer                         | `npx @keelson-sh/keelson adopt`  |
| [Update packs](#update-packs)                                                     | Anyone maintaining the repository   | `npx @keelson-sh/keelson update` |
| [Add a git source](#add-a-git-source)                                             | An engineer                         | `keelson source add`             |
| [Share a private pack across a team](#share-a-private-pack-across-a-team)         | A pack maintainer                   | `keelson release`                |
| [Work in the repository without keelson](#work-in-the-repository-without-keelson) | Any teammate                        | `git pull`                       |
| [Write a skill for one repository](#write-a-skill-for-one-repository)             | A person or their agent             | a new skill folder               |
| [Send an improvement back to its pack](#send-an-improvement-back-to-its-pack)     | A person, then a catalog maintainer | `keelson fork`                   |

## Start a new project

For someone who may not be an engineer.

1. **Person.** In an empty folder, runs `npx @keelson-sh/keelson init`.
2. **CLI.** Asks which agents the person uses, then which bundles to install
   besides `core`, which contains the kickoff skill and is always installed:
   each bundle of the official catalog, such as `software-engineering` with the
   git guard and the skills for fixing bugs, building features, tests and
   review, with its description, none ticked. Offers to create a git repository
   if there is none. Installs `core` and the bundles ticked from the official
   catalog ([ADR 0096](../adr/0096-init-lists-the-catalogs-bundles.md)). Creates
   `AGENTS.md` with the keelson block, a facts file holding only its format
   number, and the adapter files for the chosen agents. Prints one line: which
   agents to open, and to ask them to run the kickoff skill
   ([ADR 0077](../adr/0077-what-init-checks-asks-and-writes.md)).
3. **Agent.** Runs the [kickoff interview](kickoff.md) and writes the project
   brief, the decisions, the glossary and the facts file.
4. **Agent.** Proposes the official generator for the chosen stack and runs it
   after a yes ([ADR 0004](../adr/0004-official-generators-for-scaffolding.md)).
   Runs `keelson add` for the bundles that fit the stack, then applies their
   conventions by following their skills.
5. **Agent.** Offers the optional first backlog
   ([ADR 0026](../adr/0026-first-backlog-is-optional.md)).
6. **Person.** Reviews what was created and commits, or asks the agent to.

**Result:** the scaffolded project, its documents as small indexed files under
`docs/` (the brief, scenarios, brand, one file per decision, the glossary and,
optionally, the first backlog in `docs/work/planned/`), and the `.agents/`
folder with packs installed and pinned.

## Adopt an existing repository

For an engineer.

1. **Person.** In the repository root, runs `npx @keelson-sh/keelson adopt`.
2. **CLI.** Reads what needs no judgment: which agents the repository is already
   set up for, package managers, script entries, workspaces, the tracker host
   from the git remote, existing skills and rules, and an existing
   `skills-lock.json`. See
   [who fills the project layer](../spec/project-layer.md) and
   [ADR 0068](../adr/0068-what-adopt-detects-asks-and-writes.md).
3. **CLI.** Where the repository has a symlink in a place keelson needs real
   files, such as a `.claude/skills` symlink, it asks once before replacing them
   all, and stops if the answer is no
   ([ADR 0011](../adr/0011-generated-copies-not-symlinks.md)). Then it shows
   what it found, asks the person to confirm the agents, and asks only for what
   it could not detect, such as which of two scripts is the test command.
   Without a terminal it leaves such a fact out and names it.
4. **CLI.** Suggests packs from their `detect` hints, and the bundles that list
   them. Lists every name that an existing skill or rule shares with a suggested
   pack. By default the repository keeps what it has, as project-owned content.
   The person can choose, per name, to replace it
   ([ADR 0007](../adr/0007-flat-native-layout.md)).
5. **CLI.** Writes the facts file and keelson's own files, installs the chosen
   packs, adds the keelson block to the existing `AGENTS.md` and pointer blocks
   to other entry files, and writes the adapter files. The project's own skills
   in a second skills folder, such as `.claude/skills/`, move to
   `.agents/skills/`, and sync copies them back.
6. **CLI.** Prints the [agent report](../spec/adapters.md), the one CI step for
   verify, and a suggestion to run the discover skill.
7. **Agent, optional.** Runs the discover skill, which reads the codebase and
   drafts project-owned rules for the conventions it finds. This part of adopt
   needs judgment, so it is a skill and not CLI code.
8. **Person.** Reviews the diff and commits.

**What adopt leaves alone:**

- Skills another tool installed. Anything recorded in `skills-lock.json` stays
  with the skills CLI, and keelson only copies it during sync
  ([ADR 0027](../adr/0027-adapt-third-party-skills.md)).
- The repository's own tooling around its agent setup, such as a validation
  script or a provenance file. It keeps working and can be retired later by
  hand.
- Nested instruction files
  ([ADR 0020](../adr/0020-one-install-per-monorepo.md)).

## Update packs

1. **Person.** Runs `npx @keelson-sh/keelson update`.
2. **CLI.** Shows the [update plan](../spec/lockfile-and-updates.md): versions,
   changed files, executable changes, newly required facts, newly offered bundle
   packs, and any major version that needs a yes.
3. **Person.** Answers the questions. The CLI writes the changes.
4. **Person.** Reads the diff, commits, and opens a pull or merge request.
5. **CI.** Runs verify and the checks.

`keelson outdated` reports the same plan without changing anything, and exits
non-zero when the repository is behind. A team that wants a reminder can run it
on a schedule in its own CI. keelson itself never updates anything unasked.

## Add a git source

1. **Person.** Runs `keelson source add <name> <url>`.
2. **CLI.** Writes the source into the keelson file. It does not list the
   source's packs: their names are the folders in the source's `packs/` folder.
3. **Person.** Runs `keelson add <name>/<pack>`.
4. **CLI.** Fetches the pack through the person's own git, runs the validator on
   it, labels it unverified in the plan, lists any scripts inside its skills and
   asks for consent, then installs its skills and rules. A pack with hooks, MCP
   config or checks is refused: in v1 those install only from the official
   catalog. See [sources and trust](../spec/sources-and-trust.md).

## Share a private pack across a team

1. **Maintainer.** Creates a repository with a `packs/` folder, writes a pack,
   and runs `keelson release`, which validates it and creates its version tag.
2. **One person per consuming repository.** Adds the source and the pack as in
   [Add a git source](#add-a-git-source), and commits.
3. **Everyone else.** Pulls. They need no access to the pack repository and no
   keelson.

Private sources are specified in
[sources and trust](../spec/sources-and-trust.md). This path is covered by a v1
test against a throwaway private repository (see the [roadmap](../roadmap.md)).

## Work in the repository without keelson

1. **Person.** Clones or pulls.
2. Their agent finds the skills, rules and MCP config at the paths it already
   reads. If they have Node, hooks and checks run. If not, those are skipped
   with one line saying so.

There is no keelson step. That is the point.

## Write a skill for one repository

1. **Person or agent.** Creates the skill under `.agents/skills/<name>/`.
2. **Person.** Runs `node .agents/keelson/runner.mjs sync`, which copies it to
   each second skills folder the agents need, chosen from the agent table as
   `keelson sync` chooses them, and records the copies in the lockfile and
   `.gitattributes`. The runner can do this part of sync on its own, so a
   teammate without keelson can add, change or remove a skill
   ([ADR 0066](../adr/0066-the-runners-sync.md)).
3. **CI.** Verify fails if step 2 was forgotten, and names the missing copy.

## Send an improvement back to its pack

See [ADR 0025](../adr/0025-sending-improvements-upstream.md).

1. **Person.** Runs `keelson fork <pack>` and edits the skill in the project
   until the change proves itself
   ([ADR 0019](../adr/0019-fork-makes-a-pack-project-owned.md)).
2. **Person.** Runs `keelson fork diff <name>`, which prints the change as a
   patch against the fork's base and flags lines that look specific to this
   project.
3. **Catalog maintainer.** Applies the patch in the catalog repository, can try
   the result in a real repository from a local folder source, and releases a
   new version.
4. **Person.** Runs `keelson add <pack>` again, which replaces the fork with the
   released version.

A contributor who is not a catalog maintainer opens a GitHub issue on
[keelson-sh/keelson-catalog](https://github.com/keelson-sh/keelson-catalog) with
the printed patch.
