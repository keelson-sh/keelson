// Reading and writing keelson's two files in a repository: the keelson file
// and the lockfile (docs/spec/lockfile-and-updates.md#keelsons-files-in-a-repository).
//
// Reading validates against the format's schema. Writing produces canonical
// text: 2-space indent, LF, a trailing newline, fields in the order of the
// spec's examples, and map keys sorted by their UTF-8 bytes, so two branches
// that change different packs touch different blocks. Only `node:*` modules
// are used, so the runner can read the lockfile too.

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { configKind, type KeelsonConfig } from "./config.ts";
import { checkText, type DocumentKind, type LocatedIssue } from "./document.ts";
import { FACTS_PATH, factsKind, type Facts } from "./facts.ts";
import {
  lockfileKind,
  type LockedFork,
  type LockedPack,
  type Lockfile,
} from "./lockfile.ts";

/** The keelson file, relative to the repository root. */
export const CONFIG_PATH = ".agents/keelson/config.json";
/** The lockfile, relative to the repository root. */
export const LOCKFILE_PATH = ".agents/keelson/lock.json";
/** The runner, relative to the repository root (ADR 0041). */
export const RUNNER_PATH = ".agents/keelson/runner.mjs";

/** The result of reading one of keelson's files. `path` is relative to the root. */
export type ReadResult<T> =
  | { readonly state: "missing"; readonly path: string }
  | {
      readonly state: "invalid";
      readonly path: string;
      /** At least one issue is an error. */
      readonly issues: readonly LocatedIssue[];
    }
  | {
      readonly state: "valid";
      readonly path: string;
      readonly value: T;
      /** Warnings only. */
      readonly issues: readonly LocatedIssue[];
    };

function readDocument<T>(
  root: string,
  path: string,
  kind: DocumentKind,
): ReadResult<T> {
  let text: string;
  try {
    text = readFileSync(join(root, path), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { state: "missing", path };
    }
    throw error;
  }
  const result = checkText(kind, text);
  if (!result.valid) return { state: "invalid", path, issues: result.issues };
  return {
    state: "valid",
    path,
    value: result.value as T,
    issues: result.issues,
  };
}

/**
 * Reads and validates `.agents/keelson/config.json` under `root`. A missing
 * file is `missing`; a file that is not JSON or fails the schema is
 * `invalid`, with its issues. Other read errors are thrown.
 */
export function readConfig(root: string): ReadResult<KeelsonConfig> {
  return readDocument(root, CONFIG_PATH, configKind);
}

/**
 * Reads and validates `.agents/keelson/lock.json` under `root`, with the same
 * states as {@link readConfig}.
 */
export function readLockfile(root: string): ReadResult<Lockfile> {
  return readDocument(root, LOCKFILE_PATH, lockfileKind);
}

/**
 * Reads and validates the facts file, `.agents/project/facts.json`, under
 * `root`, with the same states as {@link readConfig}. Unknown keys are
 * warnings (ADR 0033).
 */
export function readFacts(root: string): ReadResult<Facts> {
  return readDocument(root, FACTS_PATH, factsKind);
}

// Objects are written from Maps, so the order of keys is exactly the order
// chosen here. A plain object would put integer-like keys such as "10" first.
type Ordered =
  string | number | readonly Ordered[] | ReadonlyMap<string, Ordered>;

function isMap(value: Ordered): value is ReadonlyMap<string, Ordered> {
  return value instanceof Map;
}

function write(value: Ordered, indent: string): string {
  const inner = `${indent}  `;
  if (isMap(value)) {
    if (value.size === 0) return "{}";
    const members = [...value].map(
      ([key, member]) =>
        `${inner}${JSON.stringify(key)}: ${write(member, inner)}`,
    );
    return `{\n${members.join(",\n")}\n${indent}}`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const items = value.map((item: Ordered) => `${inner}${write(item, inner)}`);
    return `[\n${items.join(",\n")}\n${indent}]`;
  }
  return JSON.stringify(value);
}

function render(value: Ordered): string {
  return `${write(value, "")}\n`;
}

/** Fields in the given order, leaving out the ones that are undefined. */
function fields(
  entries: readonly (readonly [string, Ordered | undefined])[],
): Map<string, Ordered> {
  const out = new Map<string, Ordered>();
  for (const [key, value] of entries) {
    if (value !== undefined) out.set(key, value);
  }
  return out;
}

/** A map with its keys sorted by their UTF-8 bytes. */
function sorted<T>(
  record: Readonly<Record<string, T>> | undefined,
  convert: (value: T) => Ordered,
): Map<string, Ordered> | undefined {
  if (record === undefined) return undefined;
  const keys = Object.keys(record).sort((a, b) =>
    Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8")),
  );
  return new Map(keys.map((key) => [key, convert(record[key] as T)]));
}

const asIs = (value: string): Ordered => value;
const list = (values: readonly string[]): Ordered => values;

/**
 * The keelson file as keelson writes it: fields in the order schema, agents,
 * sources, bundles, packs, pinned; map keys sorted by bytes; lists kept in
 * their given order.
 */
export function renderConfig(config: KeelsonConfig): string {
  return render(
    fields([
      ["schema", config.schema],
      ["agents", config.agents],
      ["sources", sorted(config.sources, asIs)],
      [
        "bundles",
        sorted(config.bundles, (bundle) =>
          fields([["declined", bundle.declined]]),
        ),
      ],
      ["packs", config.packs],
      ["pinned", sorted(config.pinned, asIs)],
    ]),
  );
}

function lockedPack(pack: LockedPack): Ordered {
  return fields(entryFields(pack));
}

/** A fork entry: `from` first, then the fields it shares with a pack entry. */
function lockedFork(fork: LockedFork): Ordered {
  return fields([["from", fork.from], ...entryFields(fork)]);
}

/**
 * The fields of a pack or fork entry in the spec's order, `facts` before
 * `files` and `consent` last; absent ones are undefined.
 */
function entryFields(
  pack: LockedPack | LockedFork,
): (readonly [string, Ordered | undefined])[] {
  const { consent, via } = "from" in pack ? {} : pack;
  return [
    ["version", pack.version],
    ["commit", pack.commit],
    ["hash", pack.hash],
    ["via", via],
    ["requires", pack.requires],
    [
      "mcp",
      pack.mcp?.map((entry) =>
        fields([
          ["name", entry.name],
          ["command", entry.command],
          ["args", entry.args],
          ["env", entry.env],
        ]),
      ),
    ],
    [
      "hooks",
      pack.hooks?.map((hook) =>
        fields([
          ["id", hook.id],
          ["event", hook.event],
          ["module", hook.module],
          ["match", hook.match],
        ]),
      ),
    ],
    [
      "checks",
      pack.checks?.map((check) =>
        fields([
          ["id", check.id],
          ["script", check.script],
          ["description", check.description],
        ]),
      ),
    ],
    [
      "facts",
      pack.facts === undefined
        ? undefined
        : fields([
            ["requires", pack.facts.requires],
            ["reads", pack.facts.reads],
            ["writes", pack.facts.writes],
          ]),
    ],
    ["files", sorted(pack.files, asIs)],
    [
      "consent",
      consent === undefined
        ? undefined
        : fields([
            ["date", consent.date],
            ["scripts", sorted(consent.scripts, asIs)],
          ]),
    ],
  ];
}

/**
 * The lockfile as keelson writes it: fields in the order of the spec's
 * example (schema, writtenBy, agentTable, packs, bundles, forks, adapters,
 * notInstalled), each entry's fields in the spec's order, `facts` before `files` and
 * `consent` last,
 * map keys sorted by bytes, and lists such as `requires` kept in their given
 * order.
 */
export function renderLockfile(lock: Lockfile): string {
  return render(
    fields([
      ["schema", lock.schema],
      ["writtenBy", lock.writtenBy],
      ["agentTable", lock.agentTable],
      ["packs", sorted(lock.packs, lockedPack)],
      [
        "bundles",
        sorted(lock.bundles, (bundle) =>
          fields([
            ["version", bundle.version],
            ["commit", bundle.commit],
          ]),
        ),
      ],
      ["forks", sorted(lock.forks, lockedFork)],
      ["adapters", sorted(lock.adapters, asIs)],
      ["notInstalled", sorted(lock.notInstalled, list)],
    ]),
  );
}
