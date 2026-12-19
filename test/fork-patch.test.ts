// `keelson fork diff` and `keelson fork upstream` (docs/spec/cli.md#fork-diff,
// docs/spec/cli.md#fork-upstream, ADR 0025, ADR 0071): a patch that `git
// apply` takes in the source repository, flags on standard error, and the
// exit codes. The source is a local bare git repository that the keelson
// file names by an https URL.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";
import {
  git,
  release,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import {
  editJson,
  installed,
  run,
  setup,
  tempDir,
  text,
  write,
} from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const RULE = ".agents/rules/notes.md";
const SKILL = ".agents/skills/notes-skill/SKILL.md";

/** The files of the pack `notes` at `version`, with `rule` as its rule's last line. */
function notes(
  version: string,
  rule = "Keep notes short.",
): Record<string, string> {
  const manifest = {
    schema: 1,
    name: "notes",
    version,
    description: "Rules and a skill for short meeting notes.",
    license: "MIT",
    skills: [{ name: "notes-skill", invocation: "auto" }],
    rules: ["rules/notes.md"],
  };
  return {
    "packs/notes/pack.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "packs/notes/rules/notes.md": `---\ndescription: Meeting notes. Read before editing notes files.\napplies-to: ["**/notes/**"]\n---\n\n${rule}\n`,
    "packs/notes/skills/notes-skill/SKILL.md":
      "---\nname: notes-skill\ndescription: Writes meeting notes as a list of decisions, one per line.\n---\n\n# Notes skill\n\nWrite each decision on its own line. The format is in [the reference](reference.md).\n",
    "packs/notes/skills/notes-skill/reference.md": "One decision per line.\n",
  };
}

interface Forked {
  readonly repo: string;
  readonly env: Record<string, string>;
  readonly source: SourceRepository;
}

/** A repository with acme/notes 1.0.0 added from a git source, then forked. */
async function forked(): Promise<Forked> {
  const source = release(sourceRepository(), notes("1.0.0"));
  const repo = setup({
    [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL } }, null, 2)}\n`,
  });
  const env = servedEnv({ [URL]: source });
  for (const args of [
    ["add", "--yes", "acme/notes"],
    ["fork", "--yes", "acme/notes"],
  ]) {
    const result = await run(repo, args, { io: { env } });
    assert.equal(result.code, 0, result.err);
  }
  return { repo, env, source };
}

function runIn(forkedRepo: Forked, args: string[]) {
  return run(forkedRepo.repo, args, { io: { env: forkedRepo.env } });
}

/** Edits the fork: a rule line with a stated command, a skill line, a new file and a deleted one. */
function edit(repo: string): void {
  write(
    repo,
    RULE,
    text(repo, RULE).replace(
      "Keep notes short.\n",
      "Keep notes short and kind.\n\nRun npm test before you share them.\n",
    ),
  );
  write(
    repo,
    SKILL,
    `${text(repo, SKILL)}\nEnd with the next meeting's date.\n`,
  );
  write(repo, ".agents/skills/notes-skill/example.md", "- Decided: ship.\n");
  writeFileSync(join(repo, ".agents/skills/notes-skill/reference.md"), "");
}

/** Checks that `git apply` takes `patch` in the working tree of `source`. */
function applies(
  source: SourceRepository,
  patch: string,
  reverse = false,
): void {
  const file = join(tempDir("keelson-patch-"), "fork.patch");
  writeFileSync(file, patch);
  git(source.work, [
    "apply",
    "--check",
    ...(reverse ? ["--reverse"] : []),
    file,
  ]);
}

describe("keelson fork diff", () => {
  it("prints the fork's changes as a patch the source takes, and flags a project-specific line", async (t) => {
    const repo = await forked();
    edit(repo.repo);
    const result = await runIn(repo, ["fork", "diff", "notes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    t.assert.snapshot(result.err);
    assert.match(
      result.err,
      new RegExp(`^${RULE}:8 warning stated-command: `, "m"),
    );
    applies(repo.source, result.out);
  });

  it("takes the pack's name too, and prints the patch and flags as data with --json", async () => {
    const repo = await forked();
    edit(repo.repo);
    const text = await runIn(repo, ["fork", "diff", "notes"]);
    const json = await runIn(repo, ["fork", "diff", "--json", "acme/notes"]);
    assert.equal(json.code, 0, json.err);
    const data = JSON.parse(json.out) as {
      patch: string;
      flags: { file: string; line: number; rule: string }[];
    };
    assert.equal(data.patch, text.out);
    assert.deepEqual(
      data.flags.map((flag) => [flag.file, flag.line, flag.rule]),
      [[RULE, 8, "stated-command"]],
    );
  });

  it("honours an exemption comment", async () => {
    const repo = await forked();
    write(
      repo.repo,
      RULE,
      `${text(repo.repo, RULE)}\n<!-- keelson-ignore stated-command: an example -->\nRun npm test first.\n`,
    );
    const result = await runIn(repo, ["fork", "diff", "notes"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(result.err, "");
  });

  it("prints nothing and one line when the fork has no changes", async (t) => {
    const repo = await forked();
    const result = await runIn(repo, ["fork", "diff", "notes"]);
    assert.equal(result.code, 0);
    assert.equal(result.out, "");
    t.assert.snapshot(result.err);
  });

  it("reads the base from a local folder that still holds it, and refuses one that does not", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    assert.equal(
      (await run(repo, ["fork", "--yes", "dev/example-pack"])).code,
      0,
    );
    write(repo, ".agents/rules/example-rule.md", "Ours.\n");
    const result = await run(repo, ["fork", "diff", "example-pack"]);
    assert.equal(result.code, 0, result.err);
    assert.match(
      result.out,
      /^\+\+\+ b\/packs\/example-pack\/rules\/example-rule\.md$/m,
    );
    write(
      join(repo, "..", "catalog"),
      "packs/example-pack/rules/example-rule.md",
      "Changed.\n",
    );
    const changed = await run(repo, ["fork", "diff", "example-pack"]);
    assert.equal(changed.code, 1);
    t.assert.snapshot(changed.err);
  });
});

describe("keelson fork upstream", () => {
  it("prints the patch from the fork's base to the newest release, which the source takes", async (t) => {
    const repo = await forked();
    release(repo.source, notes("2.0.0-beta.1", "Beta."));
    release(repo.source, notes("1.1.0", "Keep notes short and clear."));
    const result = await runIn(repo, ["fork", "upstream", "notes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.equal(result.err, "");
    applies(repo.source, result.out, true);
  });

  it("says in one line that the fork is at the newest version", async (t) => {
    const repo = await forked();
    const result = await runIn(repo, ["fork", "upstream", "notes"]);
    assert.equal(result.code, 0);
    assert.equal(result.out, "");
    t.assert.snapshot(result.err);
  });
});

describe("fork diff and fork upstream fail, exit 1", () => {
  const failures: [string, (repo: Forked) => void | Promise<void>, string][] = [
    ["for a name that is not a fork", () => undefined, "other"],
    [
      "when the source is not in the keelson file",
      (repo) => {
        editJson(repo.repo, CONFIG_PATH, (config) => {
          config.sources = {};
        });
      },
      "notes",
    ],
    [
      "when the base's tag moved",
      (repo) => {
        repo.source.write({ "README.md": "moved\n" });
        repo.source.commit();
        repo.source.tag("notes", "1.0.0").publish();
      },
      "notes",
    ],
    [
      "when the source no longer offers the base",
      (repo) => {
        git(repo.source.work, ["tag", "-d", "keelson/notes/v1.0.0"]);
        git(repo.source.work, [
          "push",
          "-q",
          repo.source.bare,
          ":refs/tags/keelson/notes/v1.0.0",
        ]);
      },
      "notes",
    ],
  ];
  for (const [label, prepare, name] of failures) {
    for (const command of ["diff", "upstream"]) {
      it(`fork ${command} ${label}`, async (t) => {
        const repo = await forked();
        await prepare(repo);
        const result = await runIn(repo, ["fork", command, name]);
        assert.equal(result.code, 1, result.out);
        assert.equal(result.out, "");
        t.assert.snapshot(result.err.replace(/[0-9a-f]{40}/g, "<commit>"));
      });
    }
  }

  for (const args of [
    ["fork", "diff"],
    ["fork", "upstream", "a", "b"],
    ["fork", "diff", "Not a name"],
  ]) {
    it(`exits 2 for ${JSON.stringify(args)}`, async () => {
      const result = await run(setup(), args);
      assert.equal(result.code, 2);
    });
  }
});
