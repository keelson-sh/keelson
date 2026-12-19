// `keelson update` and `keelson outdated` (docs/spec/cli.md#update,
// docs/spec/cli.md#outdated): the version each pack moves to, the plan,
// what is left undone and why, and the exit codes. Each git source is a
// local bare repository that the keelson file names by an https URL.

import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import {
  git,
  release,
  rulePack,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { run, setup, text, tree, write } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";

const RULE = ".agents/rules/notes.md";
const SKILL = ".agents/skills/notes-skill/SKILL.md";
const SCRIPT = ".agents/skills/notes-skill/scripts/tally.py";

interface NotesOptions {
  /** The rule's last line. */
  readonly rule?: string;
  /** Whether the pack has its skill, with SKILL.md and reference.md. */
  readonly skill?: boolean;
  /** The text of scripts/tally.py in the skill; no script when absent. */
  readonly script?: string;
  readonly requires?: readonly string[];
}

/**
 * The files of the pack `notes` at `version`, as a source holds them: a
 * rule, and an auto skill with a reference file and an optional script.
 * Files the options leave out are `null`, so writing them into a source
 * deletes them.
 */
function notes(
  version: string,
  options: NotesOptions = {},
): Record<string, string | null> {
  const skill = options.skill ?? true;
  const script = options.script;
  const manifest = {
    schema: 1,
    name: "notes",
    version,
    description: "Rules and a skill for short meeting notes.",
    license: "MIT",
    ...(skill ? { skills: [{ name: "notes-skill", invocation: "auto" }] } : {}),
    rules: ["rules/notes.md"],
    ...(options.requires === undefined ? {} : { requires: options.requires }),
  };
  const folder = "packs/notes/skills/notes-skill";
  return {
    "packs/notes/pack.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "packs/notes/rules/notes.md": `---\ndescription: Meeting notes. Read before editing notes files.\napplies-to: ["**/notes/**"]\n---\n\n${options.rule ?? "Keep notes short."}\n`,
    [`${folder}/SKILL.md`]: skill
      ? `---\nname: notes-skill\ndescription: Writes meeting notes as a list of decisions, one per line.\n${script === undefined ? "" : "compatibility: Requires Python 3 for scripts/tally.py.\n"}---\n\n# Notes skill\n\nWrite each decision on its own line. The format is in [the reference](reference.md).\n${script === undefined ? "" : "\nRun `scripts/tally.py` to count the decisions.\n"}`
      : null,
    [`${folder}/reference.md`]: skill ? "One decision per line.\n" : null,
    [`${folder}/scripts/tally.py`]:
      skill && script !== undefined ? script : null,
  };
}

/** The keelson file naming the given sources. */
function configFor(sources: Record<string, string>): string {
  return `${JSON.stringify({ schema: 1, agents: [], sources }, null, 2)}\n`;
}

/** A repository whose keelson file names `acme` (and the official catalog, when given), and the env that serves them. */
function consumer(
  acme: SourceRepository,
  official?: SourceRepository,
): { repo: string; env: Record<string, string> } {
  return {
    repo: setup({
      [CONFIG_PATH]: configFor({
        acme: URL,
        ...(official === undefined ? {} : { official: OFFICIAL_URL }),
      }),
    }),
    env: servedEnv({
      [URL]: acme,
      ...(official === undefined ? {} : { [OFFICIAL_URL]: official }),
    }),
  };
}

function lockfileOf(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

function configOf(repo: string): {
  packs?: string[];
  pinned?: Record<string, string>;
} {
  return JSON.parse(text(repo, CONFIG_PATH)) as ReturnType<typeof configOf>;
}

/** Runs keelson in `repo` with `env` as its environment. */
function runIn(
  repo: string,
  env: Record<string, string>,
  args: string[],
  answers?: boolean[],
) {
  return run(repo, args, {
    io: { env },
    ...(answers === undefined ? {} : { answers }),
  });
}

/** Runs keelson's verify in `repo` and checks it passes. */
async function verifies(repo: string): Promise<void> {
  const verify = await run(repo, ["verify"]);
  assert.equal(verify.code, 0, verify.out + verify.err);
}

/** Adds `names` with --yes and checks each add passed. */
async function add(
  repo: string,
  env: Record<string, string>,
  ...names: string[]
): Promise<void> {
  for (const name of names) {
    const result = await runIn(repo, env, ["add", "--yes", name]);
    assert.equal(result.code, 0, result.err);
  }
}

describe("keelson update", () => {
  describe("with 1.0.0 installed and 1.1.0 and 2.0.0 released", () => {
    async function behind(): Promise<{
      repo: string;
      env: Record<string, string>;
    }> {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const consuming = consumer(repository);
      await add(consuming.repo, consuming.env, "acme/notes");
      release(repository, notes("1.1.0", { rule: "Keep notes very short." }));
      release(repository, notes("2.0.0", { skill: false }));
      return consuming;
    }

    it("applies 1.1.0 with --yes, reports 2.0.0 as left undone and exits 1, and verify passes", async (t) => {
      const { repo, env } = await behind();
      const result = await runIn(repo, env, ["update", "--yes"]);
      assert.equal(result.code, 1, result.err);
      t.assert.snapshot(result.out);
      assert.equal(lockfileOf(repo).packs["acme/notes"]?.version, "1.1.0");
      assert.match(text(repo, RULE), /very short/);
      await verifies(repo);
    });

    it("installs 2.0.0 after a yes in a terminal, deleting the files and folders it no longer has, and verify passes", async (t) => {
      const { repo, env } = await behind();
      const result = await runIn(repo, env, ["update"], [true, true]);
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Update acme/notes from 1.0.0 to 2.0.0, a new major version?",
        "Apply this plan?",
      ]);
      t.assert.snapshot(result.out);
      assert.equal(lockfileOf(repo).packs["acme/notes"]?.version, "2.0.0");
      assert.equal(existsSync(join(repo, ".agents/skills/notes-skill")), false);
      await verifies(repo);
    });

    it("applies 1.1.0 after a no to 2.0.0, which is a decision and exits 0", async () => {
      const { repo, env } = await behind();
      const result = await runIn(repo, env, ["update"], [false, true]);
      assert.equal(result.code, 0, result.err);
      assert.match(result.out, /2\.0\.0, a new major version, is not applied/);
      assert.equal(lockfileOf(repo).packs["acme/notes"]?.version, "1.1.0");
    });

    it("shows the plan and writes nothing without a terminal and without --yes", async () => {
      const { repo, env } = await behind();
      const before = tree(repo);
      const result = await runIn(repo, env, ["update"]);
      assert.equal(result.code, 1);
      assert.match(result.out, /acme\/notes 1\.0\.0 -> 1\.1\.0/);
      assert.deepEqual(tree(repo), before);
    });

    it("puts the packs in the --json report", async () => {
      const { repo, env } = await behind();
      const result = await runIn(repo, env, ["update", "--yes", "--json"]);
      assert.equal(result.code, 1, result.err);
      const report = JSON.parse(result.out) as {
        outcome: string;
        packs: {
          name: string;
          installed: string;
          version: string;
          major: string;
        }[];
      };
      assert.equal(report.outcome, "applied");
      assert.deepEqual(
        report.packs.map(({ name, installed, version, major }) => ({
          name,
          installed,
          version,
          major,
        })),
        [
          {
            name: "acme/notes",
            installed: "1.0.0",
            version: "1.1.0",
            major: "2.0.0",
          },
        ],
      );
    });

    it("outdated shows the plan, writes nothing and exits 1, and 0 once updated", async (t) => {
      const { repo, env } = await behind();
      const before = tree(repo);
      const result = await runIn(repo, env, ["outdated"]);
      assert.equal(result.code, 1, result.err);
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(result.out);
      const json = await runIn(repo, env, ["outdated", "--json"]);
      assert.equal(json.code, 1, json.err);
      const report = JSON.parse(json.out) as {
        behind: boolean;
        packs: { name: string; version: string; major: string }[];
      };
      assert.equal(report.behind, true);
      assert.deepEqual(
        report.packs.map(({ name, version, major }) => [name, version, major]),
        [["acme/notes", "1.1.0", "2.0.0"]],
      );
      const update = await runIn(repo, env, ["update"], [true, true]);
      assert.equal(update.code, 0, update.err);
      const after = await runIn(repo, env, ["outdated", "--json"]);
      assert.equal(after.code, 0, after.err);
      assert.equal(
        (JSON.parse(after.out) as { behind: boolean }).behind,
        false,
      );
    });
  });

  it("changes nothing and exits 0 when every pack is up to date", async (t) => {
    const repository = release(sourceRepository(), notes("1.0.0"));
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes");
    const before = tree(repo);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.equal(result.out, "Nothing to change.\n");
    assert.deepEqual(tree(repo), before);
    const outdated = await runIn(repo, env, ["outdated"]);
    assert.equal(outdated.code, 0, outdated.err);
    t.assert.snapshot(outdated.out);
  });

  it("ignores pre-release versions", async () => {
    const repository = release(sourceRepository(), notes("1.0.0"));
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes");
    release(repository, notes("1.1.0-rc.1", { rule: "Draft." }));
    const result = await runIn(repo, env, ["outdated"]);
    assert.equal(result.code, 0, result.out);
  });

  it("updates only the pack named", async () => {
    const repository = release(sourceRepository(), {
      ...notes("1.0.0"),
      ...rulePack("drafts"),
    });
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes", "acme/drafts");
    release(repository, {
      ...notes("1.1.0", { rule: "New." }),
      ...rulePack("drafts", { version: "1.1.0" }),
    });
    const result = await runIn(repo, env, ["update", "--yes", "acme/drafts"]);
    assert.equal(result.code, 0, result.err);
    const { packs } = lockfileOf(repo);
    assert.equal(packs["acme/drafts"]?.version, "1.1.0");
    assert.equal(packs["acme/notes"]?.version, "1.0.0");
  });

  it("keeps AGENTS.md, CLAUDE.md and the native rule copies current in the same plan", async () => {
    const repository = release(sourceRepository(), notes("1.0.0"));
    const { repo, env } = consumer(repository);
    const config = JSON.parse(text(repo, CONFIG_PATH)) as object;
    write(
      repo,
      CONFIG_PATH,
      `${JSON.stringify({ ...config, agents: ["claude-code", "copilot"] }, null, 2)}\n`,
    );
    await add(repo, env, "acme/notes");
    assert.equal(text(repo, "CLAUDE.md"), "@AGENTS.md\n");
    const newRule = "packs/notes/rules/notes.md";
    const files = notes("1.1.0", { rule: "Keep notes shorter." });
    files[newRule] = (files[newRule] as string).replace(
      "description: Meeting notes.",
      "description: Notes of meetings.",
    );
    release(repository, files);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /change {2}AGENTS\.md/);
    for (const copy of [
      ".claude/rules/notes.md",
      ".github/instructions/notes.instructions.md",
    ]) {
      assert.match(
        text(repo, copy),
        /Notes of meetings\.[\s\S]*Keep notes shorter\./,
      );
    }
    assert.match(
      text(repo, "AGENTS.md"),
      /notes\.md — `\*\*\/notes\/\*\*` — Notes of meetings\./,
    );
    await verifies(repo);
  });

  it("keeps the bundle a pack came through", async () => {
    const repository = release(sourceRepository(), notes("1.0.0"));
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes");
    const lockfile = lockfileOf(repo);
    const entry = lockfile.packs["acme/notes"];
    writeFileSync(
      join(repo, LOCKFILE_PATH),
      `${JSON.stringify({ ...lockfile, packs: { "acme/notes": { ...entry, via: "acme/starter" } } }, null, 2)}\n`,
    );
    release(repository, notes("1.1.0", { rule: "New." }));
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    const updated = lockfileOf(repo).packs["acme/notes"];
    assert.equal(updated?.version, "1.1.0");
    assert.equal(updated.via, "acme/starter");
  });

  describe("a pinned pack", () => {
    async function pinned(): Promise<{
      repo: string;
      env: Record<string, string>;
    }> {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const consuming = consumer(repository);
      await add(consuming.repo, consuming.env, "acme/notes@1.0.0");
      release(repository, notes("1.1.0", { rule: "New." }));
      return consuming;
    }

    it("is left alone by update, also when named, which says how to unpin it", async (t) => {
      const { repo, env } = await pinned();
      const before = tree(repo);
      for (const args of [
        ["update", "--yes"],
        ["update", "--yes", "acme/notes"],
      ]) {
        const result = await runIn(repo, env, args);
        assert.equal(result.code, 0, result.err);
        assert.deepEqual(tree(repo), before);
        t.assert.snapshot(result.out);
      }
    });

    it("is shown by outdated as information, and does not count as behind", async () => {
      const { repo, env } = await pinned();
      const result = await runIn(repo, env, ["outdated", "--json"]);
      assert.equal(result.code, 0, result.err);
      const report = JSON.parse(result.out) as {
        behind: boolean;
        packs: { pinned: string; newer: string }[];
      };
      assert.equal(report.behind, false);
      assert.deepEqual(
        report.packs.map(({ pinned: at, newer }) => [at, newer]),
        [["1.0.0", "1.1.0"]],
      );
    });
  });

  describe("a pack with local edits", () => {
    async function edited(): Promise<{
      repo: string;
      env: Record<string, string>;
    }> {
      const repository = release(sourceRepository(), {
        ...notes("1.0.0"),
        ...rulePack("drafts"),
      });
      const consuming = consumer(repository);
      await add(consuming.repo, consuming.env, "acme/notes", "acme/drafts");
      release(repository, {
        ...notes("1.1.0", { rule: "New." }),
        ...rulePack("drafts", { version: "1.1.0" }),
      });
      return consuming;
    }

    it("is refused when the update would change an edited file, naming it, and the rest applies, exiting 1", async (t) => {
      const { repo, env } = await edited();
      write(repo, RULE, "Our own notes.\n");
      const result = await runIn(repo, env, ["update", "--yes"]);
      assert.equal(result.code, 1, result.err);
      t.assert.snapshot(result.out);
      const { packs } = lockfileOf(repo);
      assert.equal(packs["acme/notes"]?.version, "1.0.0");
      assert.equal(packs["acme/drafts"]?.version, "1.1.0");
      assert.equal(text(repo, RULE), "Our own notes.\n");
    });

    it("is updated when the edited file is one the update does not change", async () => {
      const { repo, env } = await edited();
      write(repo, SKILL, "Our own skill.\n");
      const result = await runIn(repo, env, ["update", "--yes"]);
      assert.equal(result.code, 0, result.err);
      assert.equal(lockfileOf(repo).packs["acme/notes"]?.version, "1.1.0");
      assert.equal(text(repo, SKILL), "Our own skill.\n");
    });
  });

  it("refuses a pack whose new version collides with project-owned content, and applies the rest", async (t) => {
    const repository = release(sourceRepository(), {
      ...rulePack("drafts"),
      ...rulePack("plans"),
    });
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/drafts", "acme/plans");
    write(
      repo,
      ".agents/rules/ours.md",
      "---\ndescription: Ours.\nalways: true\n---\n",
    );
    const ours = rulePack("ours");
    release(repository, {
      ...rulePack("drafts", {
        version: "1.1.0",
        rules: ["rules/drafts.md", "rules/ours.md"],
      }),
      "packs/drafts/rules/ours.md": ours["packs/ours/rules/ours.md"] as string,
      ...rulePack("plans", { version: "1.1.0" }),
    });
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 1, result.err);
    t.assert.snapshot(result.out);
    const { packs } = lockfileOf(repo);
    assert.equal(packs["acme/drafts"]?.version, "1.0.0");
    assert.equal(packs["acme/plans"]?.version, "1.1.0");
  });

  describe("scripts from a git source that is not official", () => {
    it("asks consent for a script a new version adds, and leaves the pack undone with --yes", async (t) => {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const { repo, env } = consumer(repository);
      await add(repo, env, "acme/notes");
      release(repository, notes("1.1.0", { script: "print(1)\n" }));
      const before = tree(repo);
      const left = await runIn(repo, env, ["update", "--yes"]);
      assert.equal(left.code, 1, left.err);
      t.assert.snapshot(left.out);
      assert.deepEqual(tree(repo), before);
      const asked = await runIn(repo, env, ["update"], [true, true]);
      assert.equal(asked.code, 0, asked.err);
      assert.deepEqual(asked.questions, [
        "Do you consent to the scripts of acme/notes?",
        "Apply this plan?",
      ]);
      t.assert.snapshot(asked.out);
      assert.deepEqual(
        Object.keys(
          lockfileOf(repo).packs["acme/notes"]?.consent?.scripts ?? {},
        ),
        [SCRIPT],
      );
      await verifies(repo);
    });

    it("leaves undone a named version that needs consent with --yes, naming the add to run", async (t) => {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const { repo, env } = consumer(repository);
      await add(repo, env, "acme/notes");
      release(repository, notes("1.1.0", { script: "print(1)\n" }));
      const before = tree(repo);
      const result = await runIn(repo, env, [
        "add",
        "--yes",
        "acme/notes@1.1.0",
      ]);
      assert.equal(result.code, 1, result.err);
      assert.equal(result.out, "");
      t.assert.snapshot(result.err);
      assert.deepEqual(tree(repo), before);
    });

    it("asks again for a changed script, showing its diff, and not for an unchanged one", async (t) => {
      const repository = release(
        sourceRepository(),
        notes("1.0.0", { script: "print(1)\n" }),
      );
      const { repo, env } = consumer(repository);
      const first = await runIn(repo, env, ["add", "acme/notes"], [true, true]);
      assert.equal(first.code, 0, first.err);
      release(
        repository,
        notes("1.1.0", { script: "print(1)\n", rule: "New." }),
      );
      const unchanged = await runIn(repo, env, ["update"], [true]);
      assert.equal(unchanged.code, 0, unchanged.err);
      assert.deepEqual(unchanged.questions, ["Apply this plan?"]);
      release(
        repository,
        notes("1.2.0", { script: "print(2)\n", rule: "New." }),
      );
      const left = await runIn(repo, env, ["update", "--yes"]);
      assert.equal(left.code, 1, left.err);
      assert.match(left.out, /Needs your yes: the scripts of acme\/notes/);
      assert.equal(lockfileOf(repo).packs["acme/notes"]?.version, "1.1.0");
      const changed = await runIn(repo, env, ["update"], [true, true]);
      assert.equal(changed.code, 0, changed.err);
      assert.deepEqual(changed.questions, [
        "Do you consent to the scripts of acme/notes?",
        "Apply this plan?",
      ]);
      assert.match(changed.out, /executable change: changed script/);
      t.assert.snapshot(changed.out);
    });

    it("leaves only the pack undone after a no in a terminal, applies the rest and exits 0", async (t) => {
      const repository = release(sourceRepository(), {
        ...notes("1.0.0"),
        ...rulePack("drafts"),
      });
      const { repo, env } = consumer(repository);
      await add(repo, env, "acme/notes", "acme/drafts");
      release(repository, {
        ...notes("1.1.0", { script: "print(1)\n" }),
        ...rulePack("drafts", { version: "1.1.0" }),
      });
      const result = await runIn(repo, env, ["update"], [false, true]);
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Do you consent to the scripts of acme/notes?",
        "Apply this plan?",
      ]);
      t.assert.snapshot(result.out);
      const { packs } = lockfileOf(repo);
      assert.equal(packs["acme/notes"]?.version, "1.0.0");
      assert.equal(packs["acme/drafts"]?.version, "1.1.0");
      assert.equal(existsSync(join(repo, SCRIPT)), false);
    });

    it("puts each script's diff in the --json report as text", async () => {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const { repo, env } = consumer(repository);
      await add(repo, env, "acme/notes");
      release(repository, notes("1.1.0", { script: "print(1)\n" }));
      const result = await runIn(repo, env, ["outdated", "--json"]);
      assert.equal(result.code, 1, result.err);
      const report = JSON.parse(result.out) as {
        packs: { undone: { code: string; diff: string }[] }[];
      };
      assert.deepEqual(report.packs[0]?.undone, [
        {
          ...report.packs[0]?.undone[0],
          code: "consent",
          diff: [
            `--- ${SCRIPT} (1.0.0)`,
            `+++ ${SCRIPT} (1.1.0)`,
            "@@ -0,0 +1 @@",
            "+print(1)",
          ].join("\n"),
        },
      ]);
    });
  });

  it("names every executable change in the plan", async (t) => {
    const official = release(sourceRepository(), {
      ...rulePack("guard", {
        checks: [
          {
            id: "ok",
            script: "checks/ok.mjs",
            description: "The repository is fine.",
          },
        ],
      }),
      "packs/guard/checks/ok.mjs": "export default () => [];\n",
    });
    const { repo, env } = consumer(
      release(sourceRepository(), notes("1.0.0")),
      official,
    );
    await add(repo, env, "official/guard");
    release(official, {
      ...rulePack("guard", {
        version: "1.1.0",
        checks: [
          {
            id: "ok",
            script: "checks/ok.mjs",
            description: "The repository is fine.",
          },
        ],
        hooks: [
          { id: "warn", event: "after-file-edit", module: "hooks/warn.mjs" },
        ],
      }),
      "packs/guard/checks/ok.mjs":
        "export default () => [{ message: 'no' }];\n",
      "packs/guard/hooks/warn.mjs": "export default () => undefined;\n",
    });
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
  });

  it("installs a pack a new version requires into packs, and records the new requires", async (t) => {
    const repository = release(sourceRepository(), {
      ...notes("1.0.0"),
      ...rulePack("drafts"),
    });
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes");
    release(repository, notes("1.1.0", { requires: ["drafts"] }));
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    const { packs } = lockfileOf(repo);
    assert.deepEqual(packs["acme/notes"]?.requires, ["acme/drafts"]);
    assert.equal(packs["acme/drafts"]?.version, "1.0.0");
    assert.deepEqual(configOf(repo).packs, ["acme/notes", "acme/drafts"]);
    await verifies(repo);
  });

  it("reports a locked version gone from its source, keeps its files and exits 0", async (t) => {
    const repository = release(sourceRepository(), notes("1.0.0"));
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes");
    git(repository.work, ["tag", "-d", "keelson/notes/v1.0.0"]);
    repository.publish();
    const before = tree(repo);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual(tree(repo), before);
    const outdated = await runIn(repo, env, ["outdated"]);
    assert.equal(outdated.code, 0, outdated.err);
  });

  it("stops update and outdated on a moved tag, showing both commits", async (t) => {
    const repository = release(sourceRepository(), notes("1.0.0"));
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes");
    const locked = repository.commitOf("keelson/notes/v1.0.0");
    repository.write({ "packs/notes/README.md": "Moved.\n" });
    const moved = repository.commit("Move the tag");
    repository.tag("notes", "1.0.0").publish();
    const before = tree(repo);
    for (const args of [["update", "--yes"], ["outdated"]]) {
      const result = await runIn(repo, env, args);
      assert.equal(result.code, 1, result.out);
      assert.ok(result.err.includes(locked) && result.err.includes(moved));
      assert.deepEqual(tree(repo), before);
      t.assert.snapshot(
        result.err.replaceAll(locked, "<locked>").replaceAll(moved, "<moved>"),
      );
    }
  });

  it("stops on a validation error in a new version from a source that is not official, writing nothing", async (t) => {
    const repository = release(sourceRepository(), {
      ...notes("1.0.0"),
      ...rulePack("drafts"),
    });
    const { repo, env } = consumer(repository);
    await add(repo, env, "acme/notes", "acme/drafts");
    release(repository, {
      ...notes("1.1.0", { rule: "New." }),
      ...rulePack("drafts", { version: "1.1.0" }),
      "packs/drafts/rules/drafts.md": "No frontmatter.\n",
    });
    const before = tree(repo);
    const result = await runIn(repo, env, ["update", "--yes"]);
    assert.equal(result.code, 1, result.out);
    assert.equal(result.out, "");
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.err);
  });

  describe("a pack from a local folder", () => {
    /** A repository with notes installed from the folder `../catalog`. */
    async function local(): Promise<{ repo: string; folder: string }> {
      const repo = setup({ [CONFIG_PATH]: configFor({ dev: "../catalog" }) });
      const folder = join(repo, "../catalog");
      for (const [path, content] of Object.entries(notes("1.0.0")))
        if (content !== null) write(folder, path, content);
      const result = await run(repo, ["add", "--yes", "dev/notes"]);
      assert.equal(result.code, 0, result.err);
      return { repo, folder };
    }

    it("is up to date at the same version and content", async () => {
      const { repo } = await local();
      const result = await run(repo, ["update", "--yes"]);
      assert.equal(result.code, 0, result.err);
      assert.equal(result.out, "Nothing to change.\n");
    });

    it("installs again when the folder holds other content at the same version", async (t) => {
      const { repo, folder } = await local();
      write(
        folder,
        "packs/notes/rules/notes.md",
        readFileSync(
          join(folder, "packs/notes/rules/notes.md"),
          "utf8",
        ).replace("short", "brief"),
      );
      const result = await run(repo, ["update", "--yes"]);
      assert.equal(result.code, 0, result.err);
      t.assert.snapshot(result.out);
      assert.match(text(repo, RULE), /brief/);
    });

    it("follows the version rules for another version", async () => {
      const { repo, folder } = await local();
      for (const [path, content] of Object.entries(
        notes("1.1.0", { rule: "New." }),
      ))
        if (content !== null) write(folder, path, content);
      const result = await run(repo, ["update", "--yes"]);
      assert.equal(result.code, 0, result.err);
      assert.equal(lockfileOf(repo).packs["dev/notes"]?.version, "1.1.0");
      for (const [path, content] of Object.entries(notes("2.0.0")))
        if (content !== null) write(folder, path, content);
      const major = await run(repo, ["update", "--yes"]);
      assert.equal(major.code, 1, major.err);
      assert.equal(lockfileOf(repo).packs["dev/notes"]?.version, "1.1.0");
    });
  });

  describe("refuses, exits 1 and writes nothing for", () => {
    it("a pack that is not installed", async (t) => {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const { repo, env } = consumer(repository);
      const result = await runIn(repo, env, ["update", "acme/notes"]);
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
    });

    it("a bundle the lockfile does not record", async (t) => {
      const repo = setup({
        [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL }, bundles: { "acme/starter": {} } }, null, 2)}\n`,
      });
      const result = await run(repo, ["update", "acme/starter"]);
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
    });

    it("installed packs without a keelson file", async (t) => {
      const repository = release(sourceRepository(), notes("1.0.0"));
      const { repo, env } = consumer(repository);
      await add(repo, env, "acme/notes");
      rmSync(join(repo, CONFIG_PATH));
      const result = await runIn(repo, env, ["update"]);
      assert.equal(result.code, 1);
      t.assert.snapshot(result.err);
    });
  });

  it("changes nothing in a repository without packs", async () => {
    const repo = setup();
    for (const args of [["update"], ["outdated"]]) {
      const result = await run(repo, args);
      assert.equal(result.code, 0, result.err);
    }
  });

  for (const args of [
    ["update", "Not a name"],
    ["update", "a/b", "c/d"],
    ["outdated", "acme/notes"],
  ]) {
    it(`exits 2 for ${JSON.stringify(args)}`, async (t) => {
      const result = await run(setup(), args);
      assert.equal(result.code, 2);
      t.assert.snapshot(result.err.split("\n")[0]);
    });
  }
});
