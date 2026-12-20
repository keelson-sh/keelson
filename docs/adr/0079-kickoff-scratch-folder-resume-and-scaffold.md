# ADR 0079: Kickoff's scratch folder, resuming, conventions and scaffolding

- **Status:** Superseded in part by [ADR 0089](0089-bundle-setup-packs.md): a
  bundle's setup lives in a `<bundle>-setup` pack, and `web-frontend` and
  `backend` have one
- **Date:** 2026-12-19

## Context

Writing the `kickoff` pack raised four points that the
[kickoff page](../product/kickoff.md) left open:

- Mocks go to "an ignored scratch folder in the repository", which is not named.
  The folder may exist before the repository has git, since `init --yes` creates
  none ([ADR 0077](0077-what-init-checks-asks-and-writes.md)).
- Phases 0 to 4 write no file, so an interrupted interview has nothing to resume
  from. The phase table writes the decision log and the glossary in phase 5,
  while phase 2 adds glossary words "as they appear" and the core rule on
  decisions writes each one when it is made.
- Phase 6 applies the bundles' conventions "by following their skills", but no
  bundle has a skill that sets up lint, format or CI.
- By phase 6 the folder holds keelson's files and the documents, and many
  official generators refuse or overwrite a folder that is not empty.

## Decision

- **Scratch folder.** Kickoff's scratch folder is `.kickoff/` at the repository
  root. It holds its own `.gitignore` containing `*`, so it ignores itself
  without kickoff editing a file the project owns. Kickoff deletes the folder
  when it ends.
- **Resuming.** At the end of each phase kickoff writes `.kickoff/progress.md`:
  the phase reached, the two modes, each agreed play-back and the open points.
  The glossary is written from phase 2 as words appear, and `docs/decisions.md`
  is appended as things are decided. Phase 5 writes the brief and the facts and
  checks the other two. To resume, kickoff reads the progress file and the
  documents, plays back where things stand, and continues after a yes.
- **Conventions.** Phase 6 follows any setup skill an added bundle provides.
  When there is none, it says so, keeps the generator's own lint and format
  setup, and writes the `commands` facts from what the generator produced. It
  adds the CI step that runs `verify`, as `adopt` prints it, after a yes.
- **Generator in a folder with files.** Phase 6 uses the generator's own option
  to write into the current folder when it has one, and otherwise runs it in a
  temporary folder beside the project and moves the files in. It never replaces
  a file kickoff or keelson wrote without a yes, and it merges `.gitignore` and
  the README rather than replacing them.

## Consequences

- An interview can stop at any phase and continue in a later session.
- Bundles have no convention-setup skills yet. Writing them is catalog work that
  follows; until then the generator's setup is what the project gets.
- The shop website test ([roadmap](../roadmap.md#shop-website-end-to-end)) shows
  whether the generator's setup and the verify step are enough for "nothing
  configured by hand".

## Alternatives considered

- **Scratch folder:** a `mocks/` folder with a line in the root `.gitignore`
  (kickoff edits and undoes a project file); `.git/info/exclude` (needs git, and
  nobody sees why the folder is ignored); a folder under `.agents/` (throwaway
  files in the project layer). Rejected for those reasons.
- **Resuming:** write every document in phase 5 only (contradicts phase 2 and
  the decisions rule); no progress file (an interruption before phase 5 starts
  over). Rejected.
- **Conventions:** a generic formatter, linter and CI step inside kickoff
  (overlaps future bundle content and makes kickoff larger); writing convention
  skills for the bundles now (outside the stage's packs). Rejected.
- **Generator:** scaffold into a subfolder recorded as a workspace (changes the
  shape of the repository); delete the mocks and accept what the generator does
  (keelson's files and the documents are still there). Rejected.

## Related

- [ADR 0004](0004-official-generators-for-scaffolding.md)
- [ADR 0077](0077-what-init-checks-asks-and-writes.md)
- [Kickoff](../product/kickoff.md)
