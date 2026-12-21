<!-- keelson:begin — generated, edit outside this block -->

## Project facts

Project facts are in `.agents/project/facts.json`. When a skill names a fact such as `commands.test`, read it there. For a file inside a path listed under `workspaces`, use that workspace's value. If a fact is missing, ask the user, write the answer into the facts file, then continue. Never guess a fact.

## Skills

Before you start any task, check whether one of the skills in `.agents/skills/` fits it, even when the user does not name a skill. If one fits, load it (or read its `SKILL.md`) first and follow it.

These skills run only when the user asks for one by name. When a request fits one, suggest it by name and say what it does:

- limerick-writer — Writes a limerick, a five-line comic poem. Runs only when the user calls it by name.

## Rules

Read before any change:

- .agents/rules/answer-marker.md — The session marker. Read before answering anything.

Read when you work on matching files, unless your agent already loaded it:

- .agents/rules/source-marker.md — `src/**` — Source files. Read before reading or changing a file under src/.

## Installed packs

Files listed in `.agents/keelson/lock.json` are read-only. To change one, fork its pack with `keelson fork <pack>` and change the fork.

<!-- keelson:end -->
