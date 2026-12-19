// Bundles src/runner/main.ts into one dependency-free dist/runner/runner.mjs.
// The runner's API floor is Node 22 (ADR 0031), but its syntax is lowered to
// Node 12.20, so that on an older Node the bundle still parses and its floor
// check prints one line (ADR 0062). esbuild lowers syntax only: APIs newer
// than Node 12.20 stay as they are and may run only after the floor check.

import { readFileSync } from "node:fs";
import { build, type Plugin } from "esbuild";
import { RUNNER_NODE_MAJOR } from "../src/runner/program.ts";

// The runner reads only each agent row's id, hooks and the skills folders
// it reads (ADR 0066), so the bundle holds only those of the agent table.
const agentRowSlice: Plugin = {
  name: "agent-row-slice",
  setup(context) {
    context.onLoad({ filter: /agent-table\.json$/ }, ({ path }) => {
      const table = JSON.parse(readFileSync(path, "utf8")) as {
        agents: { id: string; hooks?: unknown; skills: { reads: unknown } }[];
      };
      const agents = table.agents.map(({ id, hooks, skills }) => ({
        id,
        hooks,
        skills: { reads: skills.reads },
      }));
      return { contents: JSON.stringify({ agents }), loader: "json" };
    });
  },
};

/** The oldest Node the bundle parses and starts on (ADR 0062). */
const SYNTAX_TARGET = "node12.20";

const result = await build({
  entryPoints: ["src/runner/main.ts"],
  outfile: "dist/runner/runner.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: SYNTAX_TARGET,
  metafile: true,
  legalComments: "none",
  banner: {
    js: `// keelson runner. Generated file: do not edit. Needs Node ${RUNNER_NODE_MAJOR} or later and nothing else.`,
  },
  logLevel: "warning",
  plugins: [agentRowSlice],
});

// The runner must be dependency-free: nothing from node_modules may be
// bundled into it, and everything left external must be a node: built-in.
const inputs = Object.keys(result.metafile.inputs);
const fromPackages = inputs.filter((path) => path.includes("node_modules"));
if (fromPackages.length > 0) {
  throw new Error(
    `runner bundle includes package code: ${fromPackages.join(", ")}`,
  );
}

// Node links the bundle's named imports before the floor check runs, so each
// must be an export Node 12.20's built-in has (ADR 0062). This lists the ones
// checked against Node 12.20's documentation; add a name only after checking
// it there. A newer API is read from a namespace import at call time.
const NODE_12_EXPORTS: Readonly<Record<string, readonly string[]>> = {
  "node:buffer": ["Buffer"],
  "node:child_process": ["spawnSync"],
  "node:crypto": ["createHash"],
  "node:fs": [
    "chmodSync",
    "existsSync",
    "mkdirSync",
    "readFileSync",
    "readdirSync",
    "realpathSync",
    "renameSync",
    "rmdirSync",
    "statSync",
    "unlinkSync",
    "writeFileSync",
  ],
  "node:path": ["dirname", "isAbsolute", "join", "relative", "resolve", "sep"],
  "node:url": ["fileURLToPath", "pathToFileURL"],
  "node:worker_threads": ["Worker"],
};

const bundle = readFileSync("dist/runner/runner.mjs", "utf8");
const unchecked: string[] = [];
for (const [, names = "", from = ""] of bundle.matchAll(
  /^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";/gm,
)) {
  for (const entry of names.split(",")) {
    const name = entry.trim().split(/\s+as\s+/)[0] ?? "";
    if (name !== "" && !NODE_12_EXPORTS[from]?.includes(name))
      unchecked.push(`${name} from ${from}`);
  }
}
if (unchecked.length > 0) {
  throw new Error(
    `runner bundle imports names not checked against Node 12.20: ${[...new Set(unchecked)].join(", ")}`,
  );
}
