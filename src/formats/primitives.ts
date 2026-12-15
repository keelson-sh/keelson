// Value formats shared by keelson's JSON files. Every pattern is a full-match
// ECMAScript pattern that also works as a JSON Schema `pattern` (ADR 0033).

const NAME_SOURCE = "[a-z0-9]+(?:-[a-z0-9]+)*";

/** Lowercase letters and digits in groups joined by single hyphens. */
export const NAME = new RegExp(`^${NAME_SOURCE}$`);
export const NAME_MAX_LENGTH = 64;
export const NAME_HINT =
  "lowercase letters and digits joined by single hyphens, at most 64 characters";

/** A pack in the same source (`grilling`) or in the official catalog (`official/grilling`). */
export const DEPENDENCY = new RegExp(`^(?:official/)?${NAME_SOURCE}$`);
export const DEPENDENCY_HINT =
  'a pack name from the same source ("grilling") or from the official catalog ("official/grilling")';

/** A pack or bundle with its source's short name, as a repository records it. */
export const NAMESPACED = new RegExp(`^${NAME_SOURCE}/${NAME_SOURCE}$`);
export const NAMESPACED_HINT =
  'a source name and a pack name, as in "official/grilling"';

const SEMVER_SOURCE =
  "(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)" +
  "(?:-(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?" +
  "(?:\\+[0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*)?";

/** Semantic Versioning 2.0.0. */
export const SEMVER = new RegExp(`^${SEMVER_SOURCE}$`);
export const SEMVER_HINT = 'a semantic version such as "1.2.0"';

export const WRITTEN_BY = new RegExp(`^keelson ${SEMVER_SOURCE}$`);

// SPDX license expression syntax (SPDX 2.3 annex D), with at most one level
// of parentheses. Identifiers are checked for form, not against the list.
const SPDX_ID =
  "(?:(?:DocumentRef-[A-Za-z0-9.-]+:)?LicenseRef-[A-Za-z0-9.-]+|[A-Za-z0-9][A-Za-z0-9.-]*\\+?)";
const SPDX_SIMPLE = `${SPDX_ID}(?: WITH ${SPDX_ID})?`;
const SPDX_FLAT = `${SPDX_SIMPLE}(?: (?:AND|OR) ${SPDX_SIMPLE})*`;
const SPDX_TERM = `(?:${SPDX_SIMPLE}|\\(${SPDX_FLAT}\\))`;
export const SPDX = new RegExp(`^${SPDX_TERM}(?: (?:AND|OR) ${SPDX_TERM})*$`);
export const SPDX_HINT =
  'an SPDX license expression such as "MIT" or "Apache-2.0"';

export const HASH = /^[0-9a-f]{64}$/;
export const HASH_HINT = "a content hash: 64 lowercase hex characters";

export const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
export const COMMIT_HINT =
  "a full git commit id: 40 or 64 lowercase hex characters";

export const DATE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;

/** A relative path with `/`, no `.` or `..` segment, no empty segment. */
const SEGMENT = "(?![.]{1,2}(?:/|$))[^/\\\\\\u0000]+";
export const RELATIVE_PATH = new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`);
export const RELATIVE_PATH_HINT =
  'a relative path with "/" separators and no "." or ".." parts';

/**
 * A path a pack may install a file at: ASCII letters, digits, `.`, `_`, `-`
 * and `/` only (ADR 0042). Such a path is written as is in a
 * `.gitattributes` line, with no quoting or escaping, on every git version.
 */
export const PLAIN_PATH = /^[A-Za-z0-9._/-]+$/;
export const PLAIN_PATH_HINT =
  'ASCII letters, digits, ".", "_", "-" and "/" only';

/** A file inside one of a pack's folders, such as `hooks/name.mjs`. */
function packFile(folder: string, extension: string): RegExp {
  const part = "[A-Za-z0-9_][A-Za-z0-9._-]*";
  return new RegExp(`^${folder}/(?:${part}/)*${part}\\.${extension}$`);
}

export const RULE_FILE = new RegExp(`^rules/${NAME_SOURCE}\\.md$`);
export const HOOK_MODULE = packFile("hooks", "mjs");
export const CHECK_SCRIPT = packFile("checks", "mjs");

export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** An https, ssh or scp-style git URL. */
export const GIT_URL = /^(?:https:\/\/|ssh:\/\/|git@)[^\s]+$/;

/** The short fact keys a pack may require (project layer, fixed set). */
export const SHORT_FACT_KEYS = [
  "project.name",
  "project.kind",
  "language.prose",
  "language.ui",
  "stack.packageManager",
  "stack.manifests",
  "commands.install",
  "commands.dev",
  "commands.build",
  "commands.test",
  "commands.lint",
  "commands.format",
  "tracker.type",
  "tracker.cli",
] as const;

export type ShortFactKey = (typeof SHORT_FACT_KEYS)[number];

/** An entry of a manifest's facts.reads: a long-fact name or a short key. */
export const READS_ENTRY = new RegExp(
  `^(?:${NAME_SOURCE}|${SHORT_FACT_KEYS.map((key) => key.replace(".", "\\.")).join("|")})$`,
);

/** The content types a pack can carry, as named in the lockfile. */
export const CONTENT_TYPES = [
  "skills",
  "rules",
  "hooks",
  "mcp",
  "checks",
] as const;

/** The manifest, bundle, keelson file, lockfile and facts file format number. */
export const KNOWN_SCHEMA = 1;

/** The official catalog's URL, normalised. */
export const OFFICIAL_SOURCE = "github.com/keelson-sh/keelson-catalog";

/**
 * Normalises a git URL for comparison: drops the scheme, user, `.git` and a
 * trailing slash, and turns the scp form `git@host:path` into `host/path`.
 */
export function normalizeSourceUrl(url: string): string {
  let out = url.trim();
  out = out.replace(/^[a-z+]+:\/\//i, "");
  out = out.replace(/^[^@/]+@/, "");
  out = out.replace(/^([^/:]+):(?!\d+\/)/, "$1/");
  out = out.replace(/^([^/:]+):\d+\//, "$1/");
  out = out.replace(/\/+$/, "").replace(/\.git$/, "");
  return out.toLowerCase();
}

/**
 * - `official`: the official catalog's git URL;
 * - `git`: any other git URL;
 * - `local`: anything else, a local folder path.
 */
export type SourceKind = "official" | "git" | "local";

/**
 * The kind of a keelson file's `sources` value: `local` unless it is a git
 * URL (`GIT_URL`), then `official` when it normalises to the official
 * catalog's URL, else `git` (ADR 0038). Install and verify both use it.
 */
export function sourceKind(location: string): SourceKind {
  if (!GIT_URL.test(location)) return "local";
  return normalizeSourceUrl(location) === OFFICIAL_SOURCE ? "official" : "git";
}
