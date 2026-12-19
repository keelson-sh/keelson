// The facts `keelson adopt` writes (ADR 0068): what it is sure of is
// written; where two candidates fit, or a conventional command needs a
// yes, it asks in a terminal and otherwise leaves the fact out and names
// it (D7). A fact the facts file already sets is kept and not asked about.
// Workspaces record only what differs from the root, plus their own
// manifests.

import type { Facts } from "../formats/facts.ts";
import {
  JS_MANAGERS,
  type Detection,
  type Manager,
  type Scope,
} from "./adopt-detect.ts";
import type { CommandIo } from "./command.ts";
import { factKeyOf, factValue, withFact } from "./fact-values.ts";

/** The command keys adopt fills, in the facts file's order. */
const COMMAND_KEYS = ["install", "dev", "build", "test", "lint", "format"];

/** The install command of each JS manager, which needs no confirmation. */
const INSTALL: Readonly<Partial<Record<Manager, string>>> = {
  npm: "npm ci",
  pnpm: "pnpm install --frozen-lockfile",
  yarn: "yarn install",
  bun: "bun install --frozen-lockfile",
};

/** The conventional commands offered for confirmation (D4). */
const CONVENTIONAL: Readonly<
  Partial<Record<Manager, Readonly<Record<string, string>>>>
> = {
  cargo: {
    build: "cargo build",
    test: "cargo test",
    lint: "cargo clippy",
    format: "cargo fmt",
  },
  uv: { install: "uv sync" },
};

/** A fact adopt left out, and why (D7). */
export interface Undecided {
  readonly key: string;
  /** The workspace's path; absent for the root. */
  readonly workspace?: string;
  readonly reason: string;
  /** The values that fit, when more than one did. */
  readonly candidates?: readonly string[];
}

/** The line that names an undecided fact, such as "commands.lint: not found". */
export function undecidedLine(entry: Undecided): string {
  const where = entry.workspace === undefined ? "" : `${entry.workspace}: `;
  return `${where}${entry.key}: ${entry.reason}`;
}

/** What one fact of one scope could be. */
type Proposal =
  | { readonly kind: "sure"; readonly key: string; readonly value: string }
  | {
      readonly kind: "choice";
      readonly key: string;
      /** What fits, such as the script names, in the reason's words. */
      readonly names: readonly string[];
      readonly values: readonly string[];
    }
  | { readonly kind: "offer"; readonly key: string; readonly value: string }
  | { readonly kind: "missing"; readonly key: string; readonly reason: string };

/** "a and b both fit", or "a, b and c all fit". */
function fitReason(names: readonly string[]): string {
  const listed =
    names.length === 2
      ? `${names[0]} and ${names[1]} both`
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} all`;
  return `${listed} fit`;
}

/** The candidates for one fact: none is missing, one is sure, more is a choice. */
function fromCandidates(
  key: string,
  names: readonly string[],
  values: readonly string[],
): Proposal {
  if (values.length === 0) return { kind: "missing", key, reason: "not found" };
  if (values.length === 1)
    return { kind: "sure", key, value: values[0] as string };
  return { kind: "choice", key, names, values };
}

/**
 * The command proposals of `scope` run with `manager`: for a JS manager,
 * the install command and each script named exactly as the key or
 * `<key>:*`; for Cargo and uv, the conventional commands as offers;
 * without a manager, every command missing.
 */
function commandProposals(
  scope: Scope,
  manager: Manager | undefined,
): Proposal[] {
  return COMMAND_KEYS.map((field): Proposal => {
    const key = `commands.${field}`;
    if (manager === undefined)
      return {
        kind: "missing",
        key,
        reason:
          scope.scripts.length > 0
            ? "no package manager was found to run the scripts with"
            : "not found",
      };
    if (JS_MANAGERS.has(manager)) {
      if (field === "install")
        return { kind: "sure", key, value: INSTALL[manager] as string };
      const names = scope.scripts.filter(
        (name) => name === field || name.startsWith(`${field}:`),
      );
      return fromCandidates(
        key,
        names,
        names.map((name) => `${manager} run ${name}`),
      );
    }
    const value = CONVENTIONAL[manager]?.[field];
    return value === undefined
      ? { kind: "missing", key, reason: "not found" }
      : { kind: "offer", key, value };
  });
}

/** Asks which of a choice's values to use; undefined for none. */
async function choose(
  io: CommandIo,
  label: string,
  values: readonly string[],
): Promise<string | undefined> {
  const listed = values.map((value, i) => `${i + 1}) ${value}`).join("  ");
  const answer = (
    await io.prompt(
      `${label}: which one? ${listed} (a number, or Enter to leave it out)`,
    )
  ).trim();
  const index = Number(answer);
  return Number.isInteger(index) && index >= 1 && index <= values.length
    ? values[index - 1]
    : undefined;
}

/** Asks to use a conventional command; Enter means yes. */
async function confirm(
  io: CommandIo,
  label: string,
  value: string,
): Promise<boolean> {
  const answer = (await io.prompt(`Use "${value}" as ${label}? [Y/n]`)).trim();
  return answer === "" || /^y(?:es)?$/i.test(answer);
}

/** What adopt writes into the facts file, and what it left out. */
export interface SettledFacts {
  /** The facts file's content once adopt's facts are set. */
  readonly facts: Record<string, unknown>;
  /** The facts adopt set, by scope ("" for the root), key to value. */
  readonly written: ReadonlyMap<string, ReadonlyMap<string, unknown>>;
  readonly undecided: readonly Undecided[];
  /** Facts the file already sets with another value than adopt found. */
  readonly notes: readonly string[];
}

/** One scope while its facts are settled. */
interface Settling {
  readonly scope: Scope;
  /** The scope's facts in the existing facts file, if any. */
  readonly existing: unknown;
  readonly values: Map<string, unknown>;
  manager: Manager | undefined;
  proposals: Proposal[];
}

/**
 * Settles the facts adopt writes for `detection` (ADR 0068), keeping every
 * value `existing` sets. In an interactive run it asks, in this order: the
 * root's package manager and then each workspace's where two fit; each
 * command two scripts fit, root first; each conventional command; the
 * tracker type for a host it does not know. Otherwise each of those is
 * left out and named, as is each root fact not found. A workspace records
 * a value only where it differs from the root's, plus its manifests.
 */
export async function settleFacts(
  detection: Detection,
  existing: Facts | undefined,
  io: CommandIo,
  interactive: boolean,
): Promise<SettledFacts> {
  const undecided: Undecided[] = [];
  const notes: string[] = [];
  const existingWorkspaces = (existing?.workspaces ?? {}) as Readonly<
    Record<string, unknown>
  >;
  const scopes: Settling[] = [detection.root, ...detection.workspaces].map(
    (scope) => ({
      scope,
      existing: scope.path === "" ? existing : existingWorkspaces[scope.path],
      values: new Map(),
      manager: undefined,
      proposals: [],
    }),
  );
  const root = scopes[0] as Settling;
  const isSet = (at: Settling, key: string): unknown =>
    factValue(
      at.existing,
      factKeyOf(key) as NonNullable<ReturnType<typeof factKeyOf>>,
    );
  const label = (at: Settling, key: string): string =>
    at.scope.path === "" ? key : `${at.scope.path}: ${key}`;
  const leaveOut = (
    at: Settling,
    entry: Omit<Undecided, "workspace">,
  ): void => {
    undecided.push(
      at.scope.path === "" ? entry : { ...entry, workspace: at.scope.path },
    );
  };
  /** Records a sure value, or the note that the file already has another. */
  const set = (at: Settling, key: string, value: unknown): void => {
    const current = isSet(at, key);
    if (current === undefined) at.values.set(key, value);
    else if (JSON.stringify(current) !== JSON.stringify(value))
      notes.push(
        `${label(at, key)} is ${JSON.stringify(current)} in the facts file, and adopt found ${JSON.stringify(value)}; the facts file is kept.`,
      );
  };

  // The package managers: the root's first, then each workspace's.
  for (const at of scopes) {
    const key = "stack.packageManager";
    const current = isSet(at, key);
    let candidates = [...at.scope.managers];
    if (
      at.scope.rootJs &&
      root.manager !== undefined &&
      JS_MANAGERS.has(root.manager)
    )
      candidates = [...new Set([root.manager, ...candidates])];
    if (typeof current === "string") {
      at.manager = current as Manager;
      continue;
    }
    if (at !== root && candidates.length === 0) {
      at.manager = root.manager;
      continue;
    }
    const proposal = fromCandidates(key, candidates, candidates);
    if (proposal.kind === "sure") at.manager = proposal.value as Manager;
    else if (proposal.kind === "choice") {
      if (interactive)
        at.manager = (await choose(io, label(at, key), proposal.values)) as
          Manager | undefined;
      else
        leaveOut(at, {
          key,
          reason: fitReason(proposal.names),
          candidates: proposal.values,
        });
    } else if (proposal.kind === "missing" && at === root)
      leaveOut(at, { key, reason: proposal.reason });
    if (
      at.manager !== undefined &&
      (at === root || at.manager !== root.manager)
    )
      at.values.set(key, at.manager);
  }

  // The manifests: each scope lists its own.
  for (const at of scopes) {
    if (at.scope.manifests.length > 0)
      set(at, "stack.manifests", at.scope.manifests);
  }

  // The commands, with a workspace's dropped where they equal the root's.
  const rootProposed = new Map<string, string>();
  for (const at of scopes) {
    at.proposals = commandProposals(at.scope, at.manager).filter((proposal) => {
      if (isSet(at, proposal.key) === undefined) return true;
      if (proposal.kind === "sure") set(at, proposal.key, proposal.value);
      return false;
    });
    if (at === root) {
      for (const proposal of at.proposals)
        if (proposal.kind === "sure" || proposal.kind === "offer")
          rootProposed.set(proposal.key, proposal.value);
    } else {
      at.proposals = at.proposals.filter(
        (proposal) =>
          proposal.kind === "choice" ||
          (proposal.kind !== "missing" &&
            rootProposed.get(proposal.key) !== proposal.value),
      );
    }
  }
  for (const at of scopes) {
    for (const proposal of at.proposals) {
      if (proposal.kind === "sure") at.values.set(proposal.key, proposal.value);
      else if (proposal.kind === "missing") leaveOut(at, proposal);
      else if (proposal.kind === "choice") {
        if (!interactive) {
          leaveOut(at, {
            key: proposal.key,
            reason: fitReason(proposal.names),
            candidates: proposal.values,
          });
          continue;
        }
        const value = await choose(
          io,
          label(at, proposal.key),
          proposal.values,
        );
        if (value !== undefined) at.values.set(proposal.key, value);
      }
    }
  }
  for (const at of scopes) {
    for (const proposal of at.proposals) {
      if (proposal.kind !== "offer") continue;
      if (!interactive)
        leaveOut(at, {
          key: proposal.key,
          reason: `"${proposal.value}" needs a yes in a terminal`,
        });
      else if (await confirm(io, label(at, proposal.key), proposal.value))
        at.values.set(proposal.key, proposal.value);
    }
  }

  // The tracker, from the git remote.
  if (isSet(root, "tracker.type") === undefined) {
    const found = detection.tracker;
    if (found.state === "known") {
      root.values.set("tracker.type", found.type);
      if (isSet(root, "tracker.cli") === undefined)
        root.values.set("tracker.cli", found.cli);
    } else if (found.state === "none") {
      leaveOut(root, { key: "tracker.type", reason: "not found" });
    } else if (!interactive) {
      leaveOut(root, {
        key: "tracker.type",
        reason: `the git remote's host ${found.host} is not one adopt knows`,
      });
    } else {
      const answer = (
        await io.prompt(
          `tracker.type: which issue tracker does ${found.host} host, such as gitlab? (Enter to leave it out)`,
        )
      ).trim();
      if (answer !== "") root.values.set("tracker.type", answer);
    }
  }

  return {
    facts: factsWith(existing, scopes),
    written: new Map(scopes.map((at) => [at.scope.path, at.values])),
    undecided,
    notes,
  };
}

/** The key order adopt writes a scope's facts in. */
const ORDER = [
  "stack.packageManager",
  "stack.manifests",
  ...COMMAND_KEYS.map((field) => `commands.${field}`),
  "tracker.type",
  "tracker.cli",
];

/** The facts file `existing` with each scope's values set, in {@link ORDER}. */
function factsWith(
  existing: Facts | undefined,
  scopes: readonly Settling[],
): Record<string, unknown> {
  let facts: Record<string, unknown> =
    existing === undefined ? { schema: 1 } : { ...existing };
  for (const at of scopes) {
    for (const key of ORDER) {
      const value = at.values.get(key);
      if (value === undefined) continue;
      facts = withFact(
        facts,
        factKeyOf(key) as NonNullable<ReturnType<typeof factKeyOf>>,
        value as string | readonly string[],
        at.scope.path === "" ? undefined : at.scope.path,
      );
    }
  }
  return facts;
}
