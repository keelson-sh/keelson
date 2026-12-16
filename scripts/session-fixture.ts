// `npm run session-fixture -- <folder>`: builds the fixture repository for
// the real-session checklist in <folder> (scripts/session-fixture/build.ts).
// The folder must be absent, empty, or made by this script before.

import { resolve } from "node:path";
import { buildSessionFixture } from "./session-fixture/build.ts";

const [folder, ...rest] = process.argv.slice(2);
if (folder === undefined || rest.length > 0) {
  process.stderr.write("Usage: npm run session-fixture -- <folder>\n");
  process.exit(2);
}
const target = resolve(folder);
const log = await buildSessionFixture(target);
process.stdout.write(
  `${log}\nThe session fixture is in ${target}. Its README.md holds the checklist.\n`,
);
