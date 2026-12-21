// The release command: `keelson release` (docs/spec/cli.md#release,
// ADR 0048). Run at the root of a source's git repository, it does what a
// source's CI does: it reads the source as committed at HEAD from git's
// object store, validates it whole with --strict, checks the version rules
// against the repository's own `keelson/<name>/v<version>` tags, and after
// the plan is confirmed creates a lightweight tag at HEAD for each pack and
// bundle whose version has none. It reads nothing over the network and
// pushes nothing; it prints the command that pushes the tags.

import { Buffer } from "node:buffer";
import { loadTree, TargetError, type Target } from "../validator/load.ts";
import { validateTarget, type ValidationResult } from "../validator/index.ts";
import {
  checkVersions,
  comparedCommits,
  type Release,
} from "../validator/version-checks.ts";
import {
  CommandError,
  type Command,
  type CommandIo,
  type GlobalOptions,
} from "./command.ts";
import { runGit, type GitFailure } from "./git.ts";
import { parseTagListing, tagName, tagRef } from "./git-source.ts";
import { readCommit } from "./git-tree.ts";
import { runPlan } from "./plan.ts";
import { openSource } from "./read-source.ts";
import { formatText } from "./validate.ts";
import { CLI_VERSION } from "./version.ts";

const RUN_AGAIN = "then run keelson release again.";

/** Runs git in the repository and returns its output as text. */
async function git(
  io: CommandIo,
  args: readonly string[],
  failure: GitFailure,
): Promise<string> {
  return (await runGit(args, { env: io.env, cwd: io.cwd, failure })).toString(
    "utf8",
  );
}

/**
 * The commit at HEAD of the repository at `io.cwd`, after refusing a folder
 * that is not the root of a git repository, a shallow repository (whose
 * tags and history keelson cannot all see), and a repository with no
 * commit.
 */
async function headCommit(io: CommandIo): Promise<string> {
  const prefix = await git(io, ["rev-parse", "--show-prefix"], {
    message:
      "keelson release runs in a source's git repository, and this folder is not in one.",
    fix: "Run keelson release at the root of the source's git repository.",
  });
  if (prefix.trim() !== "") {
    throw new CommandError(
      `This folder is ${prefix.trim()} inside a git repository, not its root.`,
      "Run keelson release at the root of the source's git repository.",
    );
  }
  const shallow = await git(io, ["rev-parse", "--is-shallow-repository"], {
    message: "keelson cannot tell whether this repository is a shallow clone.",
    fix: `Check the repository with git status, ${RUN_AGAIN}`,
  });
  if (shallow.trim() === "true") {
    throw new CommandError(
      "This repository is a shallow clone, so keelson cannot see all of its history and tags.",
      `Fetch the full history with its tags, such as with git fetch --unshallow --tags, ${RUN_AGAIN}`,
    );
  }
  const head = await git(
    io,
    ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"],
    {
      message:
        "This repository has no commit yet, so there is nothing to release.",
      fix: `Commit the source, ${RUN_AGAIN}`,
    },
  );
  return head.trim();
}

/**
 * Refuses uncommitted changes under `contentPath` ("" for the repository
 * root), untracked files included, because the tags must name what was
 * validated: the commit at HEAD. Ignored files do not count.
 */
async function refuseChanges(
  io: CommandIo,
  contentPath: string,
): Promise<void> {
  const status = await git(
    io,
    [
      "--no-optional-locks",
      "status",
      "--porcelain",
      "--untracked-files=all",
      "--",
      contentPath === "" ? "." : contentPath,
    ],
    {
      message: "keelson cannot read the status of the working tree.",
      fix: `Check the repository with git status, ${RUN_AGAIN}`,
    },
  );
  const lines = status.split("\n").filter((line) => line !== "");
  if (lines.length === 0) return;
  throw new CommandError(
    `The source has changes that are not committed, and the tags must name what was validated, the commit at HEAD.`,
    `Commit or stash the changes, untracked files included, ${RUN_AGAIN}`,
    lines.map((line) => `  ${line}`),
  );
}

/** The source at `commit`, or undefined when that commit holds no source. */
async function sourceAt(
  io: CommandIo,
  commit: string,
): Promise<Target | undefined> {
  const tree = await readCommit(
    io.env,
    io.cwd,
    commit,
    {
      message: `keelson cannot read the commit ${commit}, which a version tag points at.`,
      fix: `Check the repository with git fsck, ${RUN_AGAIN}`,
    },
    {
      subject: `The commit ${commit}, which a version tag points at,`,
      fix: "Check how that commit was made; git itself never writes such a path.",
    },
  );
  try {
    return loadTree(tree, ".", `The commit ${commit}`, CLI_VERSION);
  } catch (error) {
    if (error instanceof TargetError) return undefined;
    throw error;
  }
}

/**
 * The remote the push command names: the only remote when the repository
 * has exactly one and it is not `origin`, and otherwise `origin`, the usual
 * name, which the person changes when they push elsewhere.
 */
async function pushRemote(io: CommandIo): Promise<string> {
  const remotes = (
    await git(io, ["remote"], {
      message: "keelson cannot list the repository's remotes.",
      fix: `Check the repository with git remote, ${RUN_AGAIN}`,
    })
  )
    .split("\n")
    .filter((line) => line !== "");
  const [only] = remotes;
  return remotes.length === 1 && only !== undefined ? only : "origin";
}

/** Creates a lightweight tag at `commit` for each release, all or nothing. */
async function createTags(
  io: CommandIo,
  releases: readonly Release[],
  commit: string,
): Promise<void> {
  // update-ref --stdin applies every line in one transaction, and `create`
  // fails when the ref exists, so either every tag is made or none is.
  await runGit(["update-ref", "--stdin"], {
    env: io.env,
    cwd: io.cwd,
    input: Buffer.from(
      releases
        .map(
          (release) =>
            `create ${tagRef(release.name, release.version)} ${commit}\n`,
        )
        .join(""),
    ),
    failure: {
      message: "keelson cannot create the tags, so it created none.",
      fix: `Check that none of the tags exists yet, ${RUN_AGAIN}`,
    },
  });
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** The `--json` report of a run that ends before the plan. */
function report(
  outcome: "failed" | "unchanged",
  data: Readonly<Record<string, unknown>>,
): string {
  return `${JSON.stringify({ outcome, changes: [], notes: [], warnings: [], ...data }, null, 2)}\n`;
}

/**
 * Runs release in `io.cwd` and returns the exit code: 0 when the tags were
 * created or nothing needs one; 1 on a validation error or a version-rule
 * failure, both printed as `keelson validate` prints findings, when the
 * plan was declined or only shown (no terminal and no `--yes`), and for a
 * refusal (thrown as a CommandError). No tag is created unless every check
 * passes and the plan is accepted.
 */
export async function runRelease(
  globals: GlobalOptions,
  io: CommandIo,
): Promise<number> {
  const head = await headCommit(io);
  const tree = await readCommit(
    io.env,
    io.cwd,
    head,
    {
      message: "keelson cannot read the commit at HEAD.",
      fix: `Check the repository with git fsck, ${RUN_AGAIN}`,
    },
    {
      subject: "The commit at HEAD",
      fix: `Remove the path in a new commit, ${RUN_AGAIN}`,
    },
  );
  const target = openSource(
    tree,
    { root: "The commit at HEAD", sourceFile: "keelson-source.json at HEAD" },
    "Run keelson release in a source's repository, with packs/ or bundles/ committed where keelson-source.json says.",
  );
  await refuseChanges(io, target.contentPath);

  const validation = validateTarget(target, { strict: true });
  let result: ValidationResult = validation;
  let releases: readonly Release[] = [];
  if (validation.errors === 0) {
    const listing = parseTagListing(
      await git(
        io,
        [
          "for-each-ref",
          // The shape of `git ls-remote`: an annotated tag gets a second,
          // peeled line, `<commit>\t<ref>^{}`.
          "--format=%(objectname)%09%(refname)%(if)%(*objectname)%(then)%0a%(*objectname)%09%(refname)^{}%(end)",
          "refs/tags/keelson/",
        ],
        {
          message: "keelson cannot list the repository's tags.",
          fix: `Check the repository with git tag --list, ${RUN_AGAIN}`,
        },
      ),
    );
    const targets = new Map<string, Target | undefined>();
    for (const commit of comparedCommits(target, listing.versions))
      targets.set(commit, await sourceAt(io, commit));
    const check = checkVersions(target, listing.versions, targets);
    releases = check.releases;
    result = {
      ...validation,
      findings: [...validation.findings, ...check.findings],
      errors: validation.errors + check.findings.length,
    };
  }

  const findings = formatText(result);
  if (result.errors > 0) {
    if (!globals.json) io.out(findings);
    if (globals.json)
      io.out(report("failed", { commit: head, tags: [], validation: result }));
    else
      io.err(
        "Nothing was tagged, because the source has errors.\nFix each error above, then run keelson release again.\n",
      );
    return 1;
  }
  if (releases.length === 0) {
    if (globals.json)
      io.out(
        report("unchanged", { commit: head, tags: [], validation: result }),
      );
    else
      io.out(
        `${findings}\nNothing to release: every pack and bundle is tagged at the version it names.\n`,
      );
    return 0;
  }

  const tags = releases.map((release) =>
    tagName(release.name, release.version),
  );
  const push = `git push ${await pushRemote(io)} ${tags.join(" ")}`;
  const { exitCode } = await runPlan(
    {
      summary: [...findings.trimEnd().split("\n"), ""],
      changes: [],
      steps: tags.map((tag) => `tag  ${tag} at ${head}`),
      apply: () => createTags(io, releases, head),
      done: [
        `Created ${plural(tags.length, "tag")} at ${head}. Nothing was pushed; to publish the tags, run:`,
        `  ${push}`,
      ],
      notes: [],
      warnings: [],
      data: {
        commit: head,
        tags: releases.map((release, i) => ({ ...release, tag: tags[i] })),
        push,
        validation: result,
      },
    },
    globals,
    io,
  );
  return exitCode;
}

/** The `release` entry of the command table. */
export const releaseCommand: Command = {
  name: "release",
  args: "",
  summary:
    "In a source's repository: validate, check the version rules and tag new versions.",
  run({ args, globals, usage }, io) {
    if (args.length > 0) {
      io.err(`keelson release: takes no arguments.\n\n${usage}`);
      return 2;
    }
    return runRelease(globals, io);
  },
};
