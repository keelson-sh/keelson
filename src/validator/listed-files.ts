// Which of a pack's files its manifest lists (docs/spec/validator.md,
// "Listed files"). The listed files are the files the pack installs, and the
// files its content hash covers (ADR 0035).

import type { Manifest } from "../formats/manifest.ts";

/**
 * Root files a pack may hold without listing them: `pack.json`, `README.md`
 * and `NOTICE.md`. A pack never installs them.
 */
export const IMPLICIT_FILES: ReadonlySet<string> = new Set([
  "pack.json",
  "README.md",
  "NOTICE.md",
]);

/**
 * True when the manifest lists `path`, a path inside the pack with `/`: a
 * file anywhere in a listed skill's folder, a rule, a hook module, a check
 * script, or a file `origin` names. {@link IMPLICIT_FILES} are not listed by
 * this.
 */
export function isListedFile(manifest: Manifest, path: string): boolean {
  const parts = path.split("/");
  if (
    parts[0] === "skills" &&
    parts.length > 2 &&
    (manifest.skills ?? []).some((skill) => skill.name === parts[1])
  )
    return true;
  return (
    (manifest.rules ?? []).includes(path) ||
    (manifest.hooks ?? []).some((hook) => hook.module === path) ||
    (manifest.checks ?? []).some((check) => check.script === path) ||
    manifest.origin?.licenseFile === path ||
    manifest.origin?.noticeFile === path
  );
}

/**
 * The files the pack installs, by path inside the pack: every listed file of
 * `files` except the {@link IMPLICIT_FILES}, in the order of `files`.
 */
export function installedFiles<T>(
  manifest: Manifest,
  files: ReadonlyMap<string, T>,
): Map<string, T> {
  const out = new Map<string, T>();
  for (const [path, file] of files) {
    if (!IMPLICIT_FILES.has(path) && isListedFile(manifest, path))
      out.set(path, file);
  }
  return out;
}
