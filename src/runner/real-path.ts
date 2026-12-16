// A path by its real path, for comparing paths that may name one file
// through different links (ADR 0058's root globs): Node starts the runner
// and loads a module by its real path, and an agent may name a file
// through a link, as macOS names its temp folder through /var, a link to
// /private/var. Bundled into the runner, so only `node:*` modules and APIs
// on the runner's Node floor are used (ADR 0031).

import { realpathSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

/**
 * `path`, made absolute, by its real path: the real path of its deepest
 * folder that exists, followed by the rest as given, so a file not written
 * yet or deleted still resolves through any link above it. A path none of
 * whose folders can be read comes back absolute, as given.
 */
export function realPath(path: string): string {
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
