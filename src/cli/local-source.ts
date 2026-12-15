// Local-folder sources (docs/spec/sources-and-trust.md#local-folder-sources):
// checking that a folder is a source, and resolving its packs by reading the
// folder as it is (ADR 0038).

import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { diskTree, type Target } from "../validator/load.ts";
import { CommandError } from "./command.ts";
import { listTarget, openSource, resolveTarget } from "./read-source.ts";
import type { Resolution, Resolver } from "./resolver.ts";

/**
 * The commit recorded for a pack read from a local folder: git's null object
 * id, meaning "no commit" (ADR 0038).
 */
export const NO_COMMIT = "0".repeat(40);

const SOURCE_FIX =
  "Give the folder that holds packs/ and bundles/, or the folder whose keelson-source.json names them by root.";

/**
 * Loads the source in `folder` (an absolute path; `shown` is how messages
 * name it). Throws a CommandError when the folder is missing, is a pack,
 * has a `keelson-source.json` that is not valid, or has neither packs/ nor
 * bundles/ under its content root.
 */
export function openSourceFolder(folder: string, shown: string): Target {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    throw new CommandError(
      `${shown} is not a folder.`,
      "Give the path of a source folder, absolute or relative to the repository root.",
    );
  }
  return openSource(
    diskTree(folder),
    { root: shown, sourceFile: `${shown}/keelson-source.json` },
    SOURCE_FIX,
  );
}

/**
 * Resolves `name` in the source folder `folder` (absolute; `shown` names it
 * in messages), at whatever version the folder holds, with the all-zero
 * commit.
 */
export function resolveLocal(
  folder: string,
  shown: string,
  name: string,
): Resolution {
  return resolveTarget(openSourceFolder(folder, shown), name, NO_COMMIT);
}

/**
 * The resolver for local-folder sources. A relative location is taken from
 * `root`, the repository root. The folder offers each pack and bundle at
 * one version, the one it holds, with the all-zero commit; resolving any
 * other version is `not-found`.
 */
export function localResolver(root: string): Resolver {
  const folderOf = (location: string): string => resolve(root, location);
  return {
    list(source) {
      return Promise.resolve().then(() =>
        listTarget(
          openSourceFolder(folderOf(source.location), source.location),
          NO_COMMIT,
        ),
      );
    },
    resolve(source, name, version) {
      return Promise.resolve().then((): Resolution => {
        const resolution = resolveLocal(
          folderOf(source.location),
          source.location,
          name,
        );
        const held =
          resolution.kind === "pack"
            ? resolution.pack.version
            : resolution.kind === "bundle"
              ? resolution.bundle.version
              : version;
        return held === version ? resolution : { kind: "not-found" };
      });
    },
  };
}
