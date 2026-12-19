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
    if (top === "hooks") return installedHookModule(pack, path);
    if (top === "checks") return installedCheckScript(pack, path);
  }
  throw new Error(`${path} is not a file a pack installs.`);
}

/** `path` under `folder/<pack>/`, for a path inside the pack under `top/`. */
function underPack(
  folder: string,
  top: string,
  name: string,
  path: string,
): string {
  if (!path.startsWith(`${top}/`))
    throw new Error(`${path} is not a file under ${top}/.`);
  return `${folder}/${bareName(name)}/${path.slice(top.length + 1)}`;
}

/**
 * The installed path of a hook module, from the pack's name, namespaced or
 * not, and the module's path inside the pack as the manifest and the
 * lockfile give it (ADR 0056): `hooks/x.mjs` of `acme/example-pack` is
 * `.agents/keelson/hooks/example-pack/x.mjs`. Throws an Error for a path not
 * under `hooks/`.
 */
export function installedHookModule(name: string, module: string): string {
  return underPack(HOOKS_FOLDER, "hooks", name, module);
}

/**
 * The installed path of a check script, from the pack's name, namespaced or
 * not, and the script's path inside the pack as the manifest and the
 * lockfile give it (ADR 0056): `checks/x.mjs` of `acme/example-pack` is
 * `.agents/keelson/checks/example-pack/x.mjs`. Throws an Error for a path
 * not under `checks/`.
 */
export function installedCheckScript(name: string, script: string): string {
  return underPack(CHECKS_FOLDER, "checks", name, script);
}

/**
 * The path inside the pack whose bare name is `pack` of its installed file
 * `installed`, as {@link installedPath} maps it: `skills/...` for a file in
 * `.agents/skills/`, `rules/...` for one in `.agents/rules/`, `hooks/...`
 * and `checks/...` for one under the pack's folder in
 * `.agents/keelson/hooks` and `checks`, and the path itself for an upstream
 * license or NOTICE file under its folder in `.agents/keelson/licenses`.
 * Undefined for any other path. A fork's content hash and its patches use
 * it (ADR 0071).
 */
export function packPath(pack: string, installed: string): string | undefined {
  const under = (folder: string): string | undefined =>
    installed.startsWith(`${folder}/`)
      ? installed.slice(folder.length + 1)
      : undefined;
  const skill = under(SKILLS_FOLDER);
  if (skill !== undefined) return `skills/${skill}`;
  const rule = under(RULES_FOLDER);
  if (rule !== undefined) return `rules/${rule}`;
  const hook = under(`${HOOKS_FOLDER}/${pack}`);
  if (hook !== undefined) return `hooks/${hook}`;
  const check = under(`${CHECKS_FOLDER}/${pack}`);
  if (check !== undefined) return `checks/${check}`;
  return under(`${LICENSES_FOLDER}/${pack}`);
}
