# ADR 0105: A folder at a pointer's path

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

keelson writes an agent's entry pointer in the first file of its row's
`entry.reads` ([Adapters](../spec/adapters.md#entry-files-and-rules)). The spec
covered a missing file, a file that holds only the pointer and a file with other
content. It did not say what happens when a folder holds that path.

Some agents read one name as a file or as a folder of files. Cline's row points
from `.clinerules`, and a repository whose `.clinerules` is a folder is common.
In such a repository every command that writes agent files read the folder as a
file and stopped with Node's `EISDIR` error and a stack trace. `adopt` could not
finish there, because it uses the agents it finds without a terminal.

Cline's row is seeded
([ADR 0080](0080-seeded-rows-where-their-data-comes-from.md)): its paths come
from other tools' lists, and how the agent reads a folder at that path is not
checked.

## Decision

- **No pointer.** Where a folder holds a pointer's path, keelson writes no
  pointer for it. It writes nothing in the folder and changes nothing there.
- **A note.** The plan says so in one line: "`<path>` is a folder, so keelson
  writes no pointer to AGENTS.md there and leaves the folder alone."
- **Every command that writes agent files** does this: `adopt`, `init`, `sync`,
  `add`, `remove`, `update`, `agents add` and the others that write the adapter
  files. The exit code does not change.
- **Nothing in the lockfile.** The path gets no entry in `adapters`, so `verify`
  does not look at it.
- **A folder that takes the place of a pointer file keelson created** is treated
  as that file being gone. The next writing command drops the path from
  `adapters` and leaves the folder alone, also when the agent is removed.
- The agent still gets its skills. Whether it reads `AGENTS.md` then depends on
  what the project keeps in the folder.

## Consequences

- A repository with a folder at a pointer's path can be adopted and synced.
- The agent gets no pointer from keelson there. A project that wants one writes
  it in a file of its own inside the folder; keelson does not own or verify that
  file.
- The agent report has no column for pointers, so only the note says it.
- Between a folder replacing a pointer file keelson created and the next writing
  command, `verify` still reads the path the lockfile lists.

## Alternatives considered

- **A pointer file inside the folder**, such as `.clinerules/keelson.md`. It
  helps the agent more, but it assumes the agent loads every file in that
  folder, which a seeded row has not checked, and it needs a file name per row.
- **Refusing with exit 1**, naming the folder. It blocks adopting the repository
  until the folder goes or the agent is taken out of the keelson file, for a
  folder the agent reads correctly.

## Related

- [ADR 0080](0080-seeded-rows-where-their-data-comes-from.md),
  [ADR 0068](0068-what-adopt-detects-asks-and-writes.md)
