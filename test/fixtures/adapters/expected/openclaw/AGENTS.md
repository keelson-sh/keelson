<!-- keelson:begin — generated, edit outside this block -->

## Project facts

Project facts are in `.agents/project/facts.json`. When a skill names a fact such as `commands.test`, read it there. For a file inside a path listed under `workspaces`, use that workspace's value. If a fact is missing, ask the user, write the answer into the facts file, then continue. Never guess a fact.

## Rules

Read before any change:

- .agents/rules/answer-marker.md — The session marker. Read before answering anything.

Read when you work on matching files, unless your agent already loaded it:

- .agents/rules/source-marker.md — `src/**` — Source files. Read before reading or changing a file under src/.

## Installed packs

Files listed in `.agents/keelson/lock.json` are read-only. To change one, fork its pack with `keelson fork <pack>` and change the fork.

<!-- keelson:end -->
