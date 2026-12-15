// Bundles src/runner/main.ts into one dependency-free dist/runner/runner.mjs
// that targets the runner's Node floor (ADR 0031).

import { build } from "esbuild";

/** The runner's Node floor. Raise it when that Node line reaches end-of-life. */
export const RUNNER_NODE_FLOOR = "node22";

const result = await build({
  entryPoints: ["src/runner/main.ts"],
  outfile: "dist/runner/runner.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: RUNNER_NODE_FLOOR,
  metafile: true,
  legalComments: "none",
  banner: {
    js: "// keelson runner. Generated file: do not edit. Needs Node 22 or later and nothing else.",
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
