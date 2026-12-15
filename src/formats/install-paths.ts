// Where a pack's files install in a repository (ADR 0007, ADR 0039;
// docs/spec/lockfile-and-updates.md#keelsons-files-in-a-repository). The
// namespace never appears in a path: hooks, checks and upstream license
// files go under the pack's name without it.
//
// Only `node:*` modules are used, so the runner's verify can use it.

import type { Manifest } from "./manifest.ts";

/** The folder installed skills go to, one folder per skill. */
export const SKILLS_FOLDER = ".agents/skills";
/** The folder installed rules go to, one file per rule. */
export const RULES_FOLDER = ".agents/rules";
/** The folder hook modules go to, under the pack's name. */
export const HOOKS_FOLDER = ".agents/keelson/hooks";
/** The folder check scripts go to, under the pack's name. */
export const CHECKS_FOLDER = ".agents/keelson/checks";
/** The folder the upstream license and NOTICE files go to, under the pack's name. */
export const LICENSES_FOLDER = ".agents/keelson/licenses";

/** The pack's name without its namespace: `example-pack` for `dev/example-pack`. */
export function bareName(name: string): string {
  return name.slice(name.indexOf("/") + 1);
}

/**
 * The installed path, relative to the repository root, of the file at
 * `path` inside the pack whose bare name is `pack`:
 * - a file `origin.licenseFile` or `origin.noticeFile` names goes to
 *   `.agents/keelson/licenses/<pack>/<path>`, wherever it sits in the pack;
 * - `skills/<name>/...` goes to `.agents/skills/<name>/...`;
 * - `rules/<name>.md` goes to `.agents/rules/<name>.md`;
 * - `hooks/<rest>` goes to `.agents/keelson/hooks/<pack>/<rest>`;
 * - `checks/<rest>` goes to `.agents/keelson/checks/<pack>/<rest>`.
 * Throws an Error for any other path, which a resolved pack never holds.
 */
export function installedPath(
  pack: string,
  manifest: Manifest,
  path: string,
): string {
  const origin = manifest.origin;
  if (path === origin?.licenseFile || path === origin?.noticeFile)
    return `${LICENSES_FOLDER}/${pack}/${path}`;
  const slash = path.indexOf("/");
  const top = path.slice(0, slash);
  const rest = path.slice(slash + 1);
  if (slash > 0) {
    if (top === "skills") return `${SKILLS_FOLDER}/${rest}`;
    if (top === "rules") return `${RULES_FOLDER}/${rest}`;
    if (top === "hooks") return `${HOOKS_FOLDER}/${pack}/${rest}`;
    if (top === "checks") return `${CHECKS_FOLDER}/${pack}/${rest}`;
  }
  throw new Error(`${path} is not a file a pack installs.`);
}
