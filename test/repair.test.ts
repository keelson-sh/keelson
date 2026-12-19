// `keelson repair [pack]` (docs/spec/cli.md#repair, ADR 0072): pack-owned
// files that were edited or deleted are restored from the locked version,
// fetched again; a file added to a pack's skill folder is named and left.
// The git source is a local bare repository that the keelson file names by
// an https URL.

import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  git,
  release,
  rulePack,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { installed, run, setup, text, tree, write } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const RULE = ".agents/rules/notes.md";
const REFERENCE = ".agents/skills/notes-skill/reference.md";

/** The files of the pack `notes`: a rule and an auto skill with a reference file. */
function notes(): Record<string, string> {
  const manifest = {
    schema: 1,
    name: "notes",
    version: "1.0.0",
    description: "Rules and a skill for short meeting notes.",
    license: "MIT",
    skills: [{ name: "notes-skill", invocation: "auto" }],
    rules: ["rules/notes.md"],
  };
  return {
    "packs/notes/pack.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "packs/notes/rules/notes.md":
      '---\ndescription: Meeting notes. Read before editing notes files.\napplies-to: ["**/notes/**"]\n---\n\nKeep notes short.\n',
    "packs/notes/skills/notes-skill/SKILL.md":
      "---\nname: notes-skill\ndescription: Writes meeting notes as a list of decisions, one per line.\n---\n\n# Notes skill\n\nWrite each decision on its own line. The format is in [the reference](reference.md).\n",
    "packs/notes/skills/notes-skill/reference.md": "One decision per line.\n",
  };
}

interface Installed {
  readonly repo: string;
  readonly env: Record<string, string>;
  readonly source: SourceRepository;
}

/** A repository with acme/notes and acme/other added from a git source, for claude-code. */
async function installedFromGit(): Promise<Installed> {
  const source = release(sourceRepository(), {
    ...notes(),
    ...rulePack("other"),
  });
  const repo = setup({
    [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: ["claude-code"], sources: { acme: URL } }, null, 2)}\n`,
  });
  const env = servedEnv({ [URL]: source });
  for (const name of ["acme/notes", "acme/other"]) {
    const result = await run(repo, ["add", "--yes", name], { io: { env } });
    assert.equal(result.code, 0, result.err);
  }
  return { repo, env, source };
}

function runIn(repo: Installed, args: string[]) {
  return run(repo.repo, args, { io: { env: repo.env } });
}

async function verify(repo: string): Promise<VerifyReport> {
  return JSON.parse(
    (await run(repo, ["verify", "--json"])).out,
  ) as VerifyReport;
}

/** Edits the rule and deletes the skill's reference file. */
function damage(repo: string): void {
  write(repo, RULE, "Our own words.\n");
  rmSync(join(repo, REFERENCE));
}

describe("keelson repair", () => {
  it("restores every edited and deleted pack-owned file, and verify passes", async (t) => {
    const repo = await installedFromGit();
    const before = tree(repo.repo);
    damage(repo.repo);
    assert.notDeepEqual((await verify(repo.repo)).findings, []);
    const result = await runIn(repo, ["repair", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo.repo), before);
    assert.deepEqual((await verify(repo.repo)).findings, []);
  });

  it("repairs only the pack named", async () => {
    const repo = await installedFromGit();
    damage(repo.repo);
    write(repo.repo, ".agents/rules/other.md", "Ours.\n");
    const result = await runIn(repo, ["repair", "--yes", "acme/other"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(text(repo.repo, RULE), "Our own words.\n");
    assert.match(
      text(repo.repo, ".agents/rules/other.md"),
      /Keep other notes short/,
    );
  });

  it("says there is nothing to repair and exits 0", async (t) => {
    const repo = await installedFromGit();
    const before = tree(repo.repo);
    const result = await runIn(repo, ["repair", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo.repo), before);
  });

  it("names a file added to a pack's skill folder, leaves it, and exits 1", async (t) => {
    const repo = await installedFromGit();
    damage(repo.repo);
    write(repo.repo, ".agents/skills/notes-skill/ours.md", "Ours.\n");
    const result = await runIn(repo, ["repair", "--yes"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    assert.match(text(repo.repo, RULE), /Keep notes short/);
    assert.ok(
      existsSync(join(repo.repo, ".agents/skills/notes-skill/ours.md")),
    );
  });

  it("shows the plan and writes nothing without a terminal and without --yes", async () => {
    const repo = await installedFromGit();
    damage(repo.repo);
    const before = tree(repo.repo);
    const result = await runIn(repo, ["repair"]);
    assert.notEqual(result.code, 0);
    assert.deepEqual(tree(repo.repo), before);
  });

  it("repairs a pack from a local folder that still holds the locked version, and refuses one that does not", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    const rule = ".agents/rules/example-rule.md";
    const locked = text(repo, rule);
    write(repo, rule, "Ours.\n");
    const repaired = await run(repo, ["repair", "--yes"]);
    assert.equal(repaired.code, 0, repaired.err);
    assert.equal(text(repo, rule), locked);
    write(repo, rule, "Ours.\n");
    write(
      join(repo, "..", "catalog"),
      "packs/example-pack/rules/example-rule.md",
      "Changed.\n",
    );
    const before = tree(repo);
    const refused = await run(repo, ["repair", "--yes"]);
    assert.equal(refused.code, 1);
    t.assert.snapshot(refused.err);
    assert.deepEqual(tree(repo), before);
  });

  describe("refuses, exit 1, writing nothing", () => {
    const refusals: [
      string,
      (repo: Installed) => string[] | Promise<string[]>,
    ][] = [
      [
        "a pack that is not installed",
        () => ["repair", "--yes", "acme/missing"],
      ],
      [
        "a fork",
        async (repo) => {
          const forked = await runIn(repo, ["fork", "--yes", "acme/other"]);
          assert.equal(forked.code, 0, forked.err);
          return ["repair", "--yes", "other"];
        },
      ],
      [
        "a locked version whose tag moved",
        (repo) => {
          repo.source.write({ "README.md": "moved\n" });
          repo.source.commit();
          repo.source.tag("notes", "1.0.0").publish();
          return ["repair", "--yes"];
        },
      ],
      [
        "a locked version gone from its source",
        (repo) => {
          git(repo.source.work, ["tag", "-d", "keelson/notes/v1.0.0"]);
          git(repo.source.work, [
            "push",
            "-q",
            repo.source.bare,
            ":refs/tags/keelson/notes/v1.0.0",
          ]);
          return ["repair", "--yes"];
        },
      ],
    ];
    for (const [label, prepare] of refusals) {
      it(label, async (t) => {
        const repo = await installedFromGit();
        const args = await prepare(repo);
        damage(repo.repo);
        const before = tree(repo.repo);
        const result = await runIn(repo, args);
        assert.equal(result.code, 1, result.out);
        t.assert.snapshot(result.err.replace(/[0-9a-f]{40}/g, "<commit>"));
        assert.deepEqual(tree(repo.repo), before);
      });
    }

    it("exits 2 for two names or a name that is not a pack's", async () => {
      for (const args of [
        ["repair", "a/b", "c/d"],
        ["repair", "Not a name"],
      ])
        assert.equal((await run(setup(), args)).code, 2);
    });
  });
});
