# ADR 0041: keelson's generated files

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Roadmap stage 2's `add` writes the lockfile for the first time, and with it the
files keelson generates around the packs. The spec left four gaps:

- Lockfile format 1 requires `agentTable`, the date of the agent table used to
  generate adapter files. The agent table arrives in stage 4, so stage 2 has no
  date to write.
- keelson writes a marked block into `.gitattributes` that asks git to keep
  pack-owned files with LF endings
  ([Lockfile and updates](../spec/lockfile-and-updates.md#content-hash)). The
  spec did not give the block's lines, its markers, or how its hash is recorded.
- `.agents/keelson/runner.mjs` is one of keelson's files, and CI runs
  `node .agents/keelson/runner.mjs verify`, but no command was said to write it,
  and nothing said whether verify checks it.
- The lockfile's `adapters` records the hash of each keelson block inside a
  project-owned file, but not which text that hash covers.

## Decision

- **`agentTable` is one constant in the CLI source, `2026-12-15`,** the date of
  the agent facts in [Adapters](../spec/adapters.md). In stage 4 it becomes the
  agent table's own date.
- **The `.gitattributes` block has one sorted line per pack-owned file from the
  lockfile:** `<path> text eol=lf` for a text file, `<path> -text` for a binary
  one, by the same text test the content hash uses. Its markers copy the
  `AGENTS.md` block: `# keelson:begin — generated, edit outside this block` and
  `# keelson:end`. Its hash is recorded in the lockfile's `adapters` as
  `.gitattributes#keelson`, and verify checks it.
- **Every command that writes the lockfile also writes
  `.agents/keelson/runner.mjs`** from the CLI package's built copy. Its hash
  goes in the lockfile's `adapters` as a generated file, and it gets a line in
  the `.gitattributes` block. Verify catches a hand-edited or stale runner.
- **A keelson block's hash in `adapters` covers the text from the begin-marker
  line through the end-marker line, inclusive,** hashed with the same
  content-hash algorithm as files: a one-file set named by the file's base name,
  so CRLF is normalised like every other hash. An edited or deleted marker is
  caught too, and verify can find the block by its markers alone.

## Consequences

- The lockfile changes only when what is installed changes, not with the date of
  each run.
- Every repository with a lockfile has a runner that matches the CLI that wrote
  it, so CI can run `node .agents/keelson/runner.mjs verify` there.
- Git keeps pack-owned text files with LF endings on every checkout and leaves
  binary files alone. The block grows by one line per installed file.
- A command that changes the installed packs rewrites the block from the
  lockfile, so `add` and `remove` keep it in step with what is installed.
- A newer keelson that writes the lockfile also replaces the runner, which shows
  in the diff with its new hash.

## Alternatives considered

- **`agentTable` as today's date.** It matches nothing real, and makes the
  lockfile change on every run, which creates diff noise.
- **An optional `agentTable`, left out until an adapter file exists.** Changes
  lockfile format 1, where it is required.
- **Per-folder globs in `.gitattributes`.** Shorter, but they cannot tell text
  from binary inside a skill folder, and `eol=lf` on a binary file can corrupt
  it.
- **One glob for the whole `.agents/` folder.** Shortest, but it also changes
  project-owned files, which keelson does not own, and has the binary problem.
- **Write the runner without a hash.** Simpler, but an edited runner, the one
  file that enforces everything, goes unnoticed.
- **A command of its own writes the runner.** Only a separate step writes it;
  stage 2 repositories would have no runner, and the done criterion
  `node .agents/keelson/runner.mjs verify` could not be shown.
- **Hash only the lines between the markers.** Marker edits go unnoticed, so a
  block with a changed marker line could pass verify while sync no longer
  recognises it.

## Related

- [ADR 0011](0011-generated-copies-not-symlinks.md),
  [ADR 0023](0023-checks-are-node-scripts.md),
  [ADR 0035](0035-hash-inputs-consent-optional-facts.md),
  [ADR 0038](0038-resolve-apart-from-install.md)
- [Lockfile and updates](../spec/lockfile-and-updates.md#the-lockfile),
  [Adapters](../spec/adapters.md), [CLI](../spec/cli.md#add)
