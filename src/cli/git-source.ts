// Git sources (docs/spec/lockfile-and-updates.md#fetch-mechanics, ADR 0018):
// listing a source's versions from its tags, fetching one version into a
// temporary bare repository, reading its files from git's object store, and
// checking that no locked version's tag has moved.

import { chmodSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Lockfile } from "../formats/lockfile.ts";
import { NAME, NAME_MAX_LENGTH, SEMVER } from "../formats/primitives.ts";
import type { FileTree } from "../validator/load.ts";
import { CommandError } from "./command.ts";
import { runGit } from "./git.ts";
import { readCommit } from "./git-tree.ts";
import { openSource, resolveTarget } from "./read-source.ts";
import type {
  Resolution,
  Resolver,
  SourceListing,
  SourceRef,
  SourceVersion,
} from "./resolver.ts";
import { newestFirst } from "./versions.ts";

type Env = Readonly<Record<string, string | undefined>>;

const TAG_PREFIX = "refs/tags/keelson/";

/** The full ref of the tag for `name` at `version`. */
export function tagRef(name: string, version: string): string {
  return `${TAG_PREFIX}${name}/v${version}`;
}

/** The tag as people name it, such as `keelson/grilling/v1.2.0`. */
export function tagName(name: string, version: string): string {
  return tagRef(name, version).slice("refs/tags/".length);
}

/** `<name>/v<version>` after the prefix, when the tag has exactly that shape. */
function parseTag(rest: string): { name: string; version: string } | undefined {
  const slash = rest.indexOf("/");
  if (slash === -1) return undefined;
  const name = rest.slice(0, slash);
  const tail = rest.slice(slash + 1);
  if (!NAME.test(name) || name.length > NAME_MAX_LENGTH) return undefined;
  if (!tail.startsWith("v") || !SEMVER.test(tail.slice(1))) return undefined;
  return { name, version: tail.slice(1) };
}

/**
 * The versions in the output of `git ls-remote --tags`: each tag of the
 * exact shape `refs/tags/keelson/<name>/v<semver>`, with the commit it
 * points at. An annotated tag is peeled: its commit is the one its `^{}`
 * line names. Any other ref is ignored (ADR 0018).
 */
export function parseTagListing(output: string): SourceListing {
  const direct = new Map<string, string>();
  const peeled = new Map<string, string>();
  for (const line of output.split("\n")) {
    const [id, ref] = line.trim().split("\t");
    if (id === undefined || ref === undefined) continue;
    if (ref.endsWith("^{}")) peeled.set(ref.slice(0, -3), id);
    else direct.set(ref, id);
  }
  const versions = new Map<string, SourceVersion[]>();
  for (const [ref, id] of direct) {
    if (!ref.startsWith(TAG_PREFIX)) continue;
    const tag = parseTag(ref.slice(TAG_PREFIX.length));
    if (tag === undefined) continue;
    const list = versions.get(tag.name) ?? [];
    list.push({ version: tag.version, commit: peeled.get(ref) ?? id });
    versions.set(tag.name, list);
  }
  return {
    versions: new Map(
      [...versions].map(([name, list]) => [name, newestFirst(list)]),
    ),
    unreadable: new Map(),
  };
}

/** Lists the versions `source` offers, from its tags under `refs/tags/keelson/`. */
async function listTags(env: Env, source: SourceRef): Promise<SourceListing> {
  const output = await runGit(
    ["ls-remote", "--tags", source.location, `${TAG_PREFIX}*`],
    {
      env,
      failure: {
        message: `The source ${source.name} cannot be reached at ${source.location}.`,
        fix: "Check the URL in the keelson file and that your git can read the repository, then run the command again.",
      },
    },
  );
  return parseTagListing(output.toString("utf8"));
}

/**
 * Removes the temporary repository `dir`. Git writes its object files
 * read-only, which Windows may refuse to delete, so every file is made
 * writable first.
 */
function removeRepository(dir: string): void {
  for (const entry of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isFile()) chmodSync(join(entry.parentPath, entry.name), 0o666);
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

/**
 * Fetches the tag of `name` at `version` from `source` into a new temporary
 * bare repository under the OS temp folder, with a plain shallow fetch, and
 * reads the files at its commit from git's object store, never from a
 * checkout. The fetched commit must be `commit`, the one the listing gave.
 * Returns what `read` makes of the files. The temporary repository is
 * removed when done, also on failure. `tempRoot` is the folder it is made
 * in.
 */
export async function fetchVersion<T>(
  env: Env,
  source: SourceRef,
  tag: { name: string; version: string; commit: string },
  read: (tree: FileTree) => T,
  tempRoot: string = tmpdir(),
): Promise<T> {
  const shown = `${tagName(tag.name, tag.version)} of the source ${source.name}`;
  const failure = {
    message: `keelson cannot fetch ${shown} from ${source.location}.`,
    fix: "Check that your git can read the repository and that the tag still exists, then run the command again.",
  };
  const dir = mkdtempSync(join(tempRoot, "keelson-fetch-"));
  try {
    await runGit(["init", "--bare", "--quiet", dir], { env, failure });
    await runGit(
      [
        "-c",
        "gc.auto=0",
        "fetch",
        "--quiet",
        "--depth",
        "1",
        source.location,
        tagRef(tag.name, tag.version),
      ],
      { env, cwd: dir, failure },
    );
    const fetched = (
      await runGit(["rev-parse", "--verify", "FETCH_HEAD^{commit}"], {
        env,
        cwd: dir,
        failure,
      })
    )
      .toString("utf8")
      .trim();
    if (fetched !== tag.commit) {
      throw new CommandError(
        `The tag ${shown} moved while keelson read it.`,
        "Run the command again; if the tag keeps moving, ask the source's maintainers why.",
        [`  listed at:  ${tag.commit}`, `  fetched at: ${fetched}`],
      );
    }
    return read(
      await readCommit(env, dir, fetched, failure, {
        subject: `The tag ${shown}`,
        fix: "Ask the source's maintainers to remove the path from the source's history.",
      }),
    );
  } finally {
    removeRepository(dir);
  }
}

/** The version a resolution names: a pack's or a bundle's; none for the others. */
function versionOf(resolution: Resolution): string | undefined {
  if (resolution.kind === "pack") return resolution.pack.version;
  if (resolution.kind === "bundle") return resolution.bundle.version;
  return undefined;
}

/**
 * Resolves `name` from the files of its tag at `version`. The manifest's or
 * bundle's version must equal the tag's, and the commit must hold a pack or
 * bundle of that name; otherwise it throws a CommandError.
 */
function resolveAtTag(
  tree: FileTree,
  source: SourceRef,
  tag: { name: string; version: string; commit: string },
): Resolution {
  const shown = `${tagName(tag.name, tag.version)} of the source ${source.name}`;
  const tagged = tagName(tag.name, tag.version);
  const target = openSource(
    tree,
    {
      root: `The commit of ${shown}`,
      sourceFile: `keelson-source.json at ${tagged}`,
    },
    "Ask the source's maintainers to tag only commits that hold packs/ and bundles/, as keelson-source.json says.",
  );
  const resolution = resolveTarget(target, tag.name, tag.commit);
  if (resolution.kind === "not-found") {
    throw new CommandError(
      `The tag ${shown} points at a commit with no pack or bundle named ${tag.name}.`,
      "Ask the source's maintainers to tag only commits that hold the pack or bundle the tag names.",
    );
  }
  const version = versionOf(resolution);
  if (version !== undefined && version !== tag.version) {
    throw new CommandError(
      `The tag ${shown} holds ${tag.name} at version ${version}, not ${tag.version}.`,
      "Ask the source's maintainers to tag each version at the commit whose manifest names it.",
      [`  tag version:      ${tag.version}`, `  manifest version: ${version}`],
    );
  }
  return resolution;
}

/**
 * The resolver for git sources, official or not, running git with `env`.
 * It lists each source's tags once and keeps the listing.
 */
export function gitResolver(env: Env): Resolver {
  const listings = new Map<string, Promise<SourceListing>>();
  const list = (source: SourceRef): Promise<SourceListing> => {
    let listing = listings.get(source.location);
    if (listing === undefined) {
      listing = listTags(env, source);
      listings.set(source.location, listing);
    }
    return listing;
  };
  return {
    list,
    async resolve(source, name, version) {
      const listed = (await list(source)).versions
        .get(name)
        ?.find((entry) => entry.version === version);
      if (listed === undefined) return { kind: "not-found" };
      const tag = { name, version, commit: listed.commit };
      return fetchVersion(env, source, tag, (tree) =>
        resolveAtTag(tree, source, tag),
      );
    },
  };
}

/**
 * The moved-tag check (docs/spec/lockfile-and-updates.md#conflicts): for every pack and bundle of the
 * lockfile from `source` whose version tag `listing` has, the tag must point
 * at the commit the lockfile records. Throws a CommandError that shows both
 * commits of each tag that moved.
 */
export function checkMovedTags(
  source: SourceRef,
  listing: SourceListing,
  lockfile: Lockfile | undefined,
): void {
  const locked = [
    ...Object.entries(lockfile?.packs ?? {}),
    ...Object.entries(lockfile?.bundles ?? {}),
  ].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const moved: string[] = [];
  for (const [entry, { version, commit }] of locked) {
    const [namespace, name = ""] = entry.split("/");
    if (namespace !== source.name) continue;
    const listed = listing.versions
      .get(name)
      ?.find((tag) => tag.version === version);
    if (listed === undefined || listed.commit === commit) continue;
    moved.push(
      `${entry} ${version}: the tag ${tagName(name, version)}`,
      `  lockfile records: ${commit}`,
      `  tag points at:    ${listed.commit}`,
    );
  }
  if (moved.length === 0) return;
  throw new CommandError(
    `A tag in the source ${source.name} points at another commit than the lockfile records, so its content may have changed.`,
    "Ask the source's maintainers why the tag moved; keelson stops while the tag and the lockfile disagree.",
    moved,
  );
}
