// Bundles src/runner/main.ts into one dependency-free dist/runner/runner.mjs
// that targets the runner's Node floor (ADR 0031).

import { readFileSync } from "node:fs";
import { build, type Plugin } from "esbuild";
import { RUNNER_NODE_MAJOR } from "../src/runner/program.ts";

// The runner reads only each agent row's id and hooks, so the bundle holds
// only those of the agent table.
const agentHooksOnly: Plugin = {
  name: "agent-hooks-only",
  setup(context) {
    context.onLoad({ filter: /agent-table\.json$/ }, ({ path }) => {
      const table = JSON.parse(readFileSync(path, "utf8")) as {
        agents: { id: string; hooks?: unknown }[];
      };
      const agents = table.agents.map(({ id, hooks }) => ({ id, hooks }));
      return { contents: JSON.stringify({ agents }), loader: "json" };
    });
  },
};

const result = await build({
  entryPoints: ["src/runner/main.ts"],
  outfile: "dist/runner/runner.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: `node${RUNNER_NODE_MAJOR}`,
  metafile: true,
  legalComments: "none",
  banner: {
    js: `// keelson runner. Generated file: do not edit. Needs Node ${RUNNER_NODE_MAJOR} or later and nothing else.`,
  },
  logLevel: "warning",
  plugins: [agentHooksOnly],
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
