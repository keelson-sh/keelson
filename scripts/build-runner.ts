// Bundles src/runner/main.ts into one dependency-free dist/runner/runner.mjs
// that targets the runner's Node floor (ADR 0031).

import { build } from "esbuild";
import { RUNNER_NODE_MAJOR } from "../src/runner/program.ts";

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
