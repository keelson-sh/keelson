// read-only-guard: tells the agent, right after it edits a file that an
// installed pack owns, that the edit will fail `keelson verify` and that
// changing such a file means forking its pack.
//
// keelson's runner calls this module on `after-file-edit` with
// `{ event, files, cwd }`, the files as absolute paths. A file is
// pack-owned when a pack entry of the lockfile, `.agents/keelson/lock.json`,
// lists it under `files`. The module installs as
// `.agents/keelson/hooks/read-only-guard/flag-pack-owned-edit.mjs`, so the
// repository root is four folders above it, whatever folder the session
// runs in. Without a readable lockfile it allows.

import { readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository root, from where this module is installed. */
const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

/** The lockfile's pack entries, or undefined when it cannot be read. */
function lockedPacks(root) {
  try {
    const lockfile = JSON.parse(
      readFileSync(resolve(root, ".agents/keelson/lock.json"), "utf8"),
    );
    const packs = lockfile?.packs;
    return typeof packs === "object" && packs !== null ? packs : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `path`, absolute, by its real path: the real path of its deepest folder
 * that exists, with the rest as given, so a deleted file or a missing
 * folder still resolves through any link above it.
 */
function realPath(path) {
  const absolute = resolve(path);
  let existing = absolute;
  for (;;) {
    try {
      return resolve(realpathSync(existing), relative(existing, absolute));
    } catch {
      const parent = dirname(existing);
      if (parent === existing) return absolute;
      existing = parent;
    }
  }
}

/**
 * `file`'s path from `root`, with `/`, or undefined outside `root`. Node
 * gives a module its real path, so `root` is real, and the file, which the
 * agent may name through a link such as macOS's /var, is compared by its
 * real path too.
 */
function repositoryPath(root, file) {
  const path = relative(realPath(root), realPath(file));
  if (
    path === "" ||
    path === ".." ||
    path.startsWith(`..${sep}`) ||
    isAbsolute(path)
  ) {
    return undefined;
  }
  return path.split(sep).join("/");
}

/**
 * keelson hook on `after-file-edit`: feedback naming each edited file that
 * a pack owns, with its pack and what to do instead; allow when there is
 * none.
 */
export default function flagPackOwnedEdit(input) {
  const files = Array.isArray(input?.files) ? input.files : [];
  const packs = lockedPacks(ROOT);
  if (packs === undefined) return { decision: "allow" };
  const owned = [];
  for (const file of files) {
    if (typeof file !== "string") continue;
    const path = repositoryPath(ROOT, file);
    if (path === undefined) continue;
    for (const [pack, entry] of Object.entries(packs)) {
      const listed = entry?.files;
      if (
        typeof listed === "object" &&
        listed !== null &&
        Object.hasOwn(listed, path)
      ) {
        owned.push({ path, pack });
        break;
      }
    }
  }
  if (owned.length === 0) return { decision: "allow" };
  const lines = owned.map(
    ({ path, pack }) =>
      `${path} belongs to the pack ${pack} and is read-only: this edit will fail \`keelson verify\`. Undo the edit; to change the file, fork its pack with \`keelson fork ${pack}\` (\`npx @keelson-sh/keelson fork ${pack}\` when keelson is not installed) and change the fork.`,
  );
  return { decision: "feedback", message: lines.join("\n") };
}
