// Git for tests: an isolated git environment, and source repositories built
// at run time, tagged as releases are, and served from a bare repository
// that an `https://` URL reaches through a test-only global git config
// that the test passes to keelson. No test uses the network.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { root, tempDir } from "./repo-helpers.ts";

/** The fixture source: packs/ and bundles/ as a source holds them. */
export const FIXTURE_SOURCE = join(root, "test/fixtures/source");

/**
 * The environment git runs in for tests: the caller's variables without
 * any `GIT_*` or `CI` variable, the machine's system configuration ignored,
 * and `globalConfig` as the only global configuration file, so the user's
 * own git settings never leak in.
 */
export function gitEnv(globalConfig: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    const upper = key.toUpperCase();
    if (value !== undefined && !upper.startsWith("GIT_") && upper !== "CI")
      env[key] = value;
  }
  return { ...env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: globalConfig };
}

/**
 * A new global git config file, under a temporary folder, in which each
 * `https://` URL of `aliases` is rewritten to the file URL of its bare
 * repository (`url.<file URL>.insteadOf`). A real file rather than the null
 * device, because Git for Windows cannot open `\\.\nul` as a configuration
 * file.
 */
export function globalConfig(
  aliases: Readonly<Record<string, SourceRepository | string>> = {},
): string {
  const file = join(tempDir("keelson-git-"), "gitconfig");
  writeFileSync(file, "");
  for (const [url, target] of Object.entries(aliases)) {
    const bare = typeof target === "string" ? target : target.bare;
    git(dirname(file), [
      "config",
      "--file",
      file,
      "--add",
      `url.${pathToFileURL(bare).href}.insteadOf`,
      url,
    ]);
  }
  return file;
}

/** The environment for keelson's `io.env`, with the URLs of `aliases` served locally. */
export function servedEnv(
  aliases: Readonly<Record<string, SourceRepository | string>>,
): Record<string, string> {
  return gitEnv(globalConfig(aliases));
}

/** Settings for every test git command: an identity and no signing. */
const SETTINGS = [
  "-c",
  "user.name=keelson tests",
  "-c",
  "user.email=tests@example.com",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "tag.gpgsign=false",
  "-c",
  "init.defaultBranch=main",
];

let emptyConfig = "";

/**
 * Runs git in `cwd` without a shell, isolated from the machine's git
 * configuration, with `input` on its standard input, and returns its output
 * without the final newline. Fails the test when git is missing or fails.
 */
export function git(
  cwd: string,
  args: readonly string[],
  input?: string,
): string {
  if (emptyConfig === "") {
    emptyConfig = join(tempDir("keelson-git-"), "gitconfig");
    writeFileSync(emptyConfig, "");
  }
  const result = spawnSync("git", [...SETTINGS, ...args], {
    cwd,
    encoding: "utf8",
    env: gitEnv(emptyConfig),
    ...(input === undefined ? {} : { input }),
  });
  if (result.error !== undefined) {
    throw new Error(
      `git could not be started (${result.error.message}). These tests need git on PATH.`,
    );
  }
  assert.equal(result.status, 0, `git ${args.join(" ")}\n${result.stderr}`);
  return result.stdout.replace(/\n$/, "");
}

/** A source repository: a working repository, and the bare one keelson fetches from. */
export interface SourceRepository {
  /** The working repository commits and tags are made in. */
  readonly work: string;
  /** The bare repository, updated by {@link SourceRepository.publish}. */
  readonly bare: string;
  /** Copies the folder `from` to `to`, a path in the working repository. */
  copy(from: string, to: string): this;
  /** Writes each file, text or bytes; `null` deletes the file or folder. */
  write(files: Readonly<Record<string, string | Uint8Array | null>>): this;
  /** Commits every change and returns the new commit. */
  commit(message?: string): string;
  /**
   * Tags `keelson/<name>/v<version>` at `at` (HEAD when absent): a
   * lightweight tag, as `release` makes, or an annotated one. A tag that
   * exists is moved.
   */
  tag(
    name: string,
    version: string,
    options?: { annotated?: boolean; at?: string },
  ): this;
  /** Tags any ref name at HEAD, for tags keelson must ignore. */
  rawTag(ref: string): this;
  /** The commit a ref points at, peeled. */
  commitOf(ref: string): string;
  /** Pushes every branch and tag to the bare repository, moved tags included. */
  publish(): this;
}

/** A new, empty source repository under a temporary folder. */
export function sourceRepository(): SourceRepository {
  const dir = tempDir("keelson-source-");
  const work = join(dir, "work");
  const bare = join(dir, "source.git");
  mkdirSync(work);
  git(work, ["init", "-q"]);
  // Commit every file's bytes as they are, whatever the platform.
  git(work, ["config", "core.autocrlf", "false"]);
  git(dir, ["init", "-q", "--bare", bare]);
  const repository: SourceRepository = {
    work,
    bare,
    copy(from, to) {
      cpSync(from, join(work, to), { recursive: true });
      return this;
    },
    write(files) {
      for (const [path, content] of Object.entries(files)) {
        const file = join(work, path);
        if (content === null) {
          rmSync(file, { recursive: true, force: true });
        } else {
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, content);
        }
      }
      return this;
    },
    commit(message = "Change packs") {
      git(work, ["add", "-A"]);
      git(work, ["commit", "-q", "--allow-empty", "-m", message]);
      return git(work, ["rev-parse", "HEAD"]);
    },
    tag(name, version, options = {}) {
      const tag = `keelson/${name}/v${version}`;
      const at = options.at ?? "HEAD";
      git(
        work,
        options.annotated === true
          ? ["tag", "-f", "-a", "-m", tag, tag, at]
          : ["tag", "-f", tag, at],
      );
      return this;
    },
    rawTag(ref) {
      git(work, ["tag", ref]);
      return this;
    },
    commitOf(ref) {
      return git(work, ["rev-parse", `${ref}^{commit}`]);
    },
    publish() {
      git(work, ["push", "-q", "--force", "--mirror", bare]);
      return this;
    },
  };
  return repository;
}

/**
 * A shallow clone, one commit deep, of `repository`'s working repository,
 * in a new temporary folder. Returns the clone's folder.
 */
export function shallowClone(repository: SourceRepository): string {
  const parent = tempDir("keelson-shallow-");
  const clone = join(parent, "clone");
  git(parent, [
    "clone",
    "-q",
    "--depth",
    "1",
    pathToFileURL(repository.work).href,
    clone,
  ]);
  return clone;
}

/**
 * A source repository holding a copy of the source folder `from`, the
 * fixture source by default, committed, with each pack and bundle tagged
 * at the version its manifest or bundle.json names, and published.
 */
export function fixtureRepository(from = FIXTURE_SOURCE): SourceRepository {
  const repository = sourceRepository().copy(from, ".");
  repository.commit("Add the fixture source");
  for (const [folder, file] of [
    ["packs", "pack.json"],
    ["bundles", "bundle.json"],
  ] as const) {
    for (const name of readdirSync(join(from, folder))) {
      const { version } = JSON.parse(
        readFileSync(join(from, folder, name, file), "utf8"),
      ) as { version: string };
      repository.tag(name, version);
    }
  }
  return repository.publish();
}

/**
 * The files of a pack with one rule named after it, as a source holds them,
 * with `manifest` merged into its pack.json.
 */
export function rulePack(
  name: string,
  manifest: Record<string, unknown> = {},
): Record<string, string> {
  const pack = {
    schema: 1,
    name,
    version: "1.0.0",
    description: `A rule for ${name}.`,
    license: "MIT",
    rules: [`rules/${name}.md`],
    ...manifest,
  };
  return {
    [`packs/${name}/pack.json`]: `${JSON.stringify(pack, null, 2)}\n`,
    [`packs/${name}/rules/${name}.md`]: `---\ndescription: Notes about ${name}. Read before editing ${name} files.\napplies-to: ["**/${name}/**"]\n---\n\nKeep ${name} notes short.\n`,
  };
}

/**
 * The files of the bundle `name` at `version`, listing `packs`, as a source
 * holds them.
 */
export function bundleFiles(
  name: string,
  version: string,
  packs: readonly string[],
): Record<string, string> {
  const bundle = {
    schema: 1,
    name,
    version,
    description: `The ${name} packs together.`,
    packs,
  };
  return {
    [`bundles/${name}/bundle.json`]: `${JSON.stringify(bundle, null, 2)}\n`,
  };
}

/** A source holding `files`, committed, with each pack and bundle tagged at the version it names. */
export function released(
  files: Readonly<Record<string, string | null>>,
): SourceRepository {
  return release(sourceRepository(), files);
}

/**
 * Writes `files` into `repository` (`null` deletes), commits, tags each
 * pack whose pack.json and each bundle whose bundle.json is among them at
 * the version it names, and publishes: one release of those packs and
 * bundles.
 */
export function release(
  repository: SourceRepository,
  files: Readonly<Record<string, string | null>>,
): SourceRepository {
  repository.write(files);
  repository.commit();
  for (const [path, content] of Object.entries(files)) {
    const match =
      /^(?:packs\/([^/]+)\/pack|bundles\/([^/]+)\/bundle)\.json$/.exec(path);
    if (match === null || content === null) continue;
    const { version } = JSON.parse(content) as { version: string };
    repository.tag((match[1] ?? match[2]) as string, version);
  }
  return repository.publish();
}
