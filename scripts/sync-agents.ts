// Writes the keelson block in AGENTS.md and copies .agents/skills/ to
// .claude/skills/. See scripts/agent-files.ts.

import { cpSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderAgentsMd } from "./agent-files.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
writeFileSync(`${root}/AGENTS.md`, await renderAgentsMd(root));
rmSync(`${root}/.claude/skills`, { recursive: true, force: true });
cpSync(`${root}/.agents/skills`, `${root}/.claude/skills`, { recursive: true });
