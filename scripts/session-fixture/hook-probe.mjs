// hook-probe: a project hook for keelson's real-session checklist, item 7
// (docs/spec/adapters.md, "Real-session checklist"). `npm run
// session-fixture` copies it into the fixture repository and adds it to
// Claude Code's `.claude/settings.json` as a project-owned `PreToolUse`
// hook, beside keelson's own. Each call shows the `CLAUDE_PROJECT_DIR` and
// folder a hook sees, and, since other agents may also read that file's
// hooks, which agent ran it.
//
// It appends one JSON line to `hook-probe.log` at the fixture's root: the
// time, `CLAUDE_PROJECT_DIR`, its working folder and the payload's keys,
// which differ per agent. It prints nothing, so it never decides.

import { appendFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let keys = [];
try {
  const payload = JSON.parse(readFileSync(0, "utf8"));
  if (typeof payload === "object" && payload !== null) {
    keys = Object.keys(payload).sort();
  }
} catch {
  // No payload, or not JSON: the keys stay empty.
}
appendFileSync(
  fileURLToPath(new URL("../hook-probe.log", import.meta.url)),
  `${JSON.stringify({
    time: new Date().toISOString(),
    CLAUDE_PROJECT_DIR: process.env.CLAUDE_PROJECT_DIR ?? null,
    cwd: process.cwd(),
    keys,
  })}\n`,
);
