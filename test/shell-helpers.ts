// Finding a shell to run a hook line in, as an agent would.

import { existsSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";

const windows = process.platform === "win32";

/**
 * Folders whose `bash` is not a shell to run a line in: on Windows, the
 * launchers of WSL in the system folder and in WindowsApps.
 */
function launcherFolder(dir: string): boolean {
  const folder = resolve(dir).toLowerCase();
  const system = resolve(process.env.SystemRoot ?? "C:\\Windows", "System32");
  return folder === system.toLowerCase() || folder.endsWith("\\windowsapps");
}

/** The absolute path of `name` on this machine's PATH, if it is there. */
export function findOnPath(name: string): string | undefined {
  const extensions = windows
    ? (process.env.PATHEXT ?? ".EXE").split(";")
    : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (dir === "" || (windows && launcherFolder(dir))) continue;
    for (const extension of extensions) {
      const path = join(dir, `${name}${extension}`);
      if (existsSync(path)) return path;
    }
  }
  return undefined;
}
