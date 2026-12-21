// Reading packs and bundles from a source's files, whichever kind of source
// they come from: a local folder on disk, or a commit fetched from a git
// source (docs/spec/pack-format.md#source-layout, ADR 0038).

import type { Bundle } from "../formats/bundle.ts";
import type { Manifest } from "../formats/manifest.ts";
import { hashFiles } from "../hash/content-hash.ts";
import { validateTarget, type Finding } from "../validator/index.ts";
import { installedFiles } from "../validator/listed-files.ts";
import {
  loadTree,
  TargetError,
  type FileTree,
  type LoadedBundle,
  type LoadedDocument,
  type LoadedPack,
  type Target,
} from "../validator/load.ts";
import { CommandError } from "./command.ts";
import type { Resolution, SourceListing, SourceVersion } from "./resolver.ts";
import { CLI_VERSION } from "./version.ts";

/**
 * Loads the source at the root of `tree`. `names.root` names the source in
 * messages, and `names.sourceFile` its `keelson-source.json`; `fix` is the
 * way out when it is not a source. Throws a CommandError when
 * the tree is a pack, has a `keelson-source.json` that is not valid, or has
 * neither packs/ nor bundles/ under its content root.
 */
export function openSource(
  tree: FileTree,
  names: { readonly root: string; readonly sourceFile: string },
  fix: string,
): Target {
  const shown = names.root;
  let target: Target;
  try {
    target = loadTree(tree, ".", shown, CLI_VERSION);
  } catch (error) {
    if (!(error instanceof TargetError)) throw error;
    throw new CommandError(
      `${shown} is not a source: it has no packs/ or bundles/ folder.`,
      fix,
    );
  }
  if (target.kind === "pack") {
    throw new CommandError(`${shown} is a pack, not a source.`, fix);
  }
  const sourceFile = target.sourceFile;
  if (sourceFile !== undefined && !sourceFile.valid) {
    throw new CommandError(
      `${names.sourceFile} is not valid.`,
      "Correct keelson-source.json as each finding says, then run the command again.",
      sourceFile.issues.flatMap((issue) => [
        `${names.sourceFile}:${issue.line}  ${issue.severity}  ${issue.rule}`,
        `  ${issue.message}`,
        `  Fix: ${issue.fix}`,
      ]),
    );
  }
  const content = target.contentPath === "" ? "" : `${target.contentPath}/`;
  if (!tree.exists(`${content}packs`) && !tree.exists(`${content}bundles`)) {
    throw new CommandError(
      `${shown} is not a source: it has no packs/ or bundles/ folder where keelson-source.json says.`,
      fix,
    );
  }
  return target;
}

function manifestOf(pack: LoadedPack): Manifest | undefined {
  return pack.manifest.valid ? (pack.manifest.value as Manifest) : undefined;
}

function bundleOf(bundle: LoadedBundle): Bundle | undefined {
  return bundle.document.valid ? (bundle.document.value as Bundle) : undefined;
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

/** The bundle named `name`: by its name, or by folder when bundle.json cannot be read. */
function findBundle(target: Target, name: string): LoadedBundle | undefined {
  return (
    target.bundles.find((bundle) => bundleOf(bundle)?.name === name) ??
    target.bundles.find(
      (bundle) => bundleOf(bundle) === undefined && bundle.folder === name,
    )
  );
}

/** The validator's findings for one pack of `target`, checked on its own. */
function packFindings(target: Target, pack: LoadedPack): readonly Finding[] {
  return validateTarget({
    kind: "pack",
    contentPath: target.contentPath,
    packs: [pack],
    bundles: [],
    strayFolders: [],
  }).findings;
}

/** The issues of a document that cannot be read, as findings. */
function documentFindings(document: LoadedDocument): Finding[] {
  return document.issues.map((issue) => ({
    rule: issue.rule,
    severity: issue.severity,
    file: document.file,
    line: issue.line,
    message: issue.message,
    fix: issue.fix,
  }));
}

/**
 * Every pack and bundle `target` holds, each at the version its manifest or
 * bundle.json names, with `commit`. A name that is both a pack and a bundle
 * is listed as the pack. One whose file cannot be read is listed as
 * unreadable, by folder name, with its findings.
 */
export function listTarget(target: Target, commit: string): SourceListing {
  const versions = new Map<string, SourceVersion[]>();
  const unreadable = new Map<string, readonly Finding[]>();
  for (const pack of target.packs) {
    const manifest = manifestOf(pack);
    if (manifest === undefined) {
      unreadable.set(pack.folder, packFindings(target, pack));
    } else if (!versions.has(manifest.name)) {
      versions.set(manifest.name, [{ version: manifest.version, commit }]);
    }
  }
  for (const loaded of target.bundles) {
    const bundle = bundleOf(loaded);
    if (bundle === undefined) {
      unreadable.set(loaded.folder, documentFindings(loaded.document));
    } else if (!versions.has(bundle.name)) {
      versions.set(bundle.name, [{ version: bundle.version, commit }]);
    }
  }
  return { versions, unreadable };
}

/**
 * Resolves `name` in `target`, read at `commit`. A pack is validated on its
 * own, and its installed files are the files its manifest lists, as bytes
 * with no line-ending change. A pack is looked for before a bundle.
 */
export function resolveTarget(
  target: Target,
  name: string,
  commit: string,
): Resolution {
  const pack = findPack(target, name);
  if (pack !== undefined) {
    const findings = packFindings(target, pack);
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
        folder: pack.rel,
        version: manifest.version,
        commit,
        files,
        hash: hashFiles(
          [...files].map(([path, content]) => ({ path, content })),
        ),
        findings,
      },
    };
  }
  const loaded = findBundle(target, name);
  if (loaded === undefined) return { kind: "not-found" };
  const bundle = bundleOf(loaded);
  if (bundle === undefined) {
    return { kind: "invalid", findings: documentFindings(loaded.document) };
  }
  return {
    kind: "bundle",
    bundle: { bundle, version: bundle.version, commit },
  };
}
