// Local-folder sources (docs/spec/sources-and-trust.md#local-folder-sources):
// checking that a folder is a source, and resolving its packs by reading the
// folder as it is (ADR 0038).

import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Manifest } from "../formats/manifest.ts";
import { hashFiles } from "../hash/content-hash.ts";
import { validateTarget } from "../validator/index.ts";
import { installedFiles } from "../validator/listed-files.ts";
import {
  loadTarget,
  TargetError,
  type LoadedPack,
  type Target,
} from "../validator/load.ts";
import { CommandError } from "./command.ts";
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
  let target: Target;
  try {
    target = loadTarget(folder);
  } catch (error) {
    if (!(error instanceof TargetError)) throw error;
    throw new CommandError(
      `${shown} is not a source: it has no packs/ or bundles/ folder.`,
      SOURCE_FIX,
    );
  }
  if (target.kind === "pack") {
    throw new CommandError(`${shown} is a pack, not a source.`, SOURCE_FIX);
  }
  const sourceFile = target.sourceFile;
  if (sourceFile !== undefined && !sourceFile.valid) {
    throw new CommandError(
      `${shown}/keelson-source.json is not valid.`,
      "Correct keelson-source.json as each finding says, then run the command again.",
      sourceFile.issues.flatMap((issue) => [
        `${shown}/keelson-source.json:${issue.line}  ${issue.severity}  ${issue.rule}`,
        `  ${issue.message}`,
        `  Fix: ${issue.fix}`,
      ]),
    );
  }
  if (
    !existsSync(join(folder, target.contentPath, "packs")) &&
    !existsSync(join(folder, target.contentPath, "bundles"))
  ) {
    throw new CommandError(
      `${shown} is not a source: it has no packs/ or bundles/ folder where keelson-source.json says.`,
      SOURCE_FIX,
    );
  }
  return target;
}

function manifestOf(pack: LoadedPack): Manifest | undefined {
  return pack.manifest.valid ? (pack.manifest.value as Manifest) : undefined;
}

/** The pack named `name`: by its manifest's name, or by folder when the manifest cannot be read. */
function findPack(target: Target, name: string): LoadedPack | undefined {
  return (
    target.packs.find((pack) => manifestOf(pack)?.name === name) ??
    target.packs.find(
      (pack) => manifestOf(pack) === undefined && pack.folder === name,
    )
  );
}

function isBundle(target: Target, name: string): boolean {
  return target.bundles.some(({ folder, document }) =>
    document.valid
      ? (document.value as { name: string }).name === name
      : folder === name,
  );
}

/**
 * Resolves `name` in the source folder `folder` (absolute; `shown` names it
 * in messages). A pack is validated on its own, and its installed files are
 * the files its manifest lists, read as bytes with no line-ending change.
 */
export function resolveLocal(
  folder: string,
  shown: string,
  name: string,
): Resolution {
  const target = openSourceFolder(folder, shown);
  const pack = findPack(target, name);
  if (pack === undefined) {
    return isBundle(target, name) ? { kind: "bundle" } : { kind: "not-found" };
  }
  const { findings } = validateTarget({
    kind: "pack",
    contentPath: target.contentPath,
    packs: [pack],
    bundles: [],
    strayFolders: [],
  });
  const manifest = manifestOf(pack);
  if (manifest === undefined) return { kind: "invalid", findings };
  const files = new Map<string, Uint8Array>();
  for (const [path, file] of installedFiles(manifest, pack.files)) {
    files.set(path, file.bytes);
  }
  return {
    kind: "pack",
    pack: {
      manifest,
      version: manifest.version,
      commit: NO_COMMIT,
      files,
      hash: hashFiles([...files].map(([path, content]) => ({ path, content }))),
      findings,
    },
  };
}

/**
 * The resolver for local-folder sources. A relative location is taken from
 * `root`, the repository root.
 */
export function localResolver(root: string): Resolver {
  return {
    resolve(source, name) {
      return Promise.resolve().then(() =>
        resolveLocal(resolve(root, source.location), source.location, name),
      );
    },
  };
}
