import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  planInstall,
  type InstallInput,
  type InstallPlan,
  type InstallResult,
  type Refusal,
} from "../src/cli/install-plan.ts";
import { resolveLocal } from "../src/cli/local-source.ts";
import type { SourceKind } from "../src/formats/primitives.ts";
import type { ResolvedPack } from "../src/cli/resolver.ts";
import { applyChanges } from "../src/cli/writer.ts";
import type { Manifest } from "../src/formats/manifest.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import { hashFile, hashFiles } from "../src/hash/content-hash.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const DATE = "2026-12-15";
const LATER = "2027-01-04";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function repository(): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-install-"));
  temps.push(dir);
  return dir;
}

/** The fixture pack `name`, read from the fixture source. */
function fixture(name: string): Promise<ResolvedPack> {
  const resolution = resolveLocal(
    join(root, "test/fixtures/source"),
    "test/fixtures/source",
    name,
  );
  assert.ok(resolution.kind === "pack");
  return Promise.resolve(resolution.pack);
}

/** The fixture pack with another manifest or other files, hashed again. */
function variant(
  pack: ResolvedPack,
  change: {
    manifest?: Partial<Manifest>;
    files?: Record<string, string | undefined>;
  },
): ResolvedPack {
  const files = new Map(pack.files);
  for (const [path, text] of Object.entries(change.files ?? {})) {
    if (text === undefined) files.delete(path);
    else files.set(path, Buffer.from(text));
  }
  const manifest = { ...pack.manifest, ...change.manifest };
  return {
    ...pack,
    manifest,
    version: manifest.version,
    files,
    hash: hashFiles([...files].map(([path, content]) => ({ path, content }))),
  };
}

function input(
  pack: ResolvedPack,
  sourceKind: SourceKind,
  repo: { root: string; lockfile?: Lockfile },
  date = DATE,
  more: Pick<InstallInput, "requires" | "planned"> = {},
): InstallInput {
  const namespace = { official: "official", git: "acme", local: "dev" }[
    sourceKind
  ];
  return {
    root: repo.root,
    lockfile: repo.lockfile,
    name: `${namespace}/${pack.manifest.name}`,
    sourceKind,
    pack,
    date,
    ...more,
  };
}

function planOf(result: InstallResult): InstallPlan {
  assert.equal(
    result.kind,
    "plan",
    JSON.stringify(result.kind === "refused" ? result.refusals : []),
  );
  return (result as { plan: InstallPlan }).plan;
}

function refusalsOf(result: InstallResult): readonly Refusal[] {
  assert.equal(result.kind, "refused");
  return (result as { refusals: readonly Refusal[] }).refusals;
}

/** Applies the plan's files and returns the repository with the pack locked. */
function install(
  repo: { root: string; lockfile?: Lockfile },
  plan: InstallPlan,
): { root: string; lockfile: Lockfile } {
  applyChanges(repo.root, plan.changes);
  return {
    root: repo.root,
    lockfile: {
      schema: 1,
      writtenBy: "keelson 0.0.0",
      agentTable: DATE,
      packs: { ...repo.lockfile?.packs, [plan.name]: plan.entry },
    },
  };
}

function writeIn(dir: string, path: string, text: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

describe("an install plan", () => {
  it("writes every file of example-pack at its installed path, bytes as resolved", async () => {
    const pack = await fixture("example-pack");
    const plan = planOf(
      planInstall(input(pack, "official", { root: repository() })),
    );
    assert.deepEqual(
      plan.changes.map((change) => [
        change.action,
        change.path,
        "content" in change ? change.content : undefined,
      ]),
      [
        [
          "create",
          ".agents/rules/example-rule.md",
          pack.files.get("rules/example-rule.md"),
        ],
        [
          "create",
          ".agents/skills/example-skill/SKILL.md",
          pack.files.get("skills/example-skill/SKILL.md"),
        ],
        [
          "create",
          ".agents/skills/example-skill/reference.md",
          pack.files.get("skills/example-skill/reference.md"),
        ],
      ],
    );
    assert.equal(plan.upToDate, false);
    assert.equal(plan.previous, undefined);
  });

  it("locks the version, commit, the resolver's hash and each file's own hash", async () => {
    for (const [name, pack] of [
      ["example-pack", await fixture("example-pack")],
      ["helper-pack", await fixture("helper-pack")],
      ["adapted-pack", await fixture("adapted-pack")],
    ] as const) {
      const plan = planOf(
        planInstall(input(pack, "official", { root: repository() })),
      );
      assert.equal(plan.entry.version, pack.version, name);
      assert.equal(plan.entry.commit, pack.commit, name);
      assert.equal(plan.entry.hash, pack.hash, name);
      assert.equal(plan.entry.via, undefined, name);
      const expected = Object.fromEntries(
        plan.changes.map((change) => {
          assert.ok(change.action === "create");
          const base = change.path.split("/").at(-1) ?? "";
          return [
            change.path,
            hashFiles([{ path: base, content: change.content }]),
          ];
        }),
      );
      assert.deepEqual(plan.entry.files, expected, name);
    }
  });

  it("lists helper-pack's hooks, checks and every file of its skill folder", async () => {
    const plan = planOf(
      planInstall(
        input(await fixture("helper-pack"), "official", { root: repository() }),
      ),
    );
    assert.deepEqual(Object.keys(plan.entry.files).sort(), [
      ".agents/keelson/checks/helper-pack/has-readme.mjs",
      ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs",
      ".agents/rules/helper-always.md",
      ".agents/skills/helper-skill/SKILL.md",
      ".agents/skills/helper-skill/agents/openai.yaml",
    ]);
  });

  it("lists adapted-pack's license and notice files under licenses/adapted-pack/", async () => {
    const plan = planOf(
      planInstall(
        input(await fixture("adapted-pack"), "official", {
          root: repository(),
        }),
      ),
    );
    assert.deepEqual(Object.keys(plan.entry.files).sort(), [
      ".agents/keelson/licenses/adapted-pack/UPSTREAM-LICENSE",
      ".agents/keelson/licenses/adapted-pack/UPSTREAM-NOTICE",
      ".agents/skills/review-code/SKILL.md",
      ".agents/skills/review-code/scripts/count.py",
      ".agents/skills/review-diff/SKILL.md",
    ]);
  });
});

describe("what each kind of source may supply", () => {
  const broken = async (): Promise<ResolvedPack> => ({
    ...(await fixture("example-pack")),
    findings: [
      {
        rule: "secret",
        severity: "error",
        file: "packs/example-pack/skills/example-skill/reference.md",
        line: 3,
        message: "This line looks like it holds a secret.",
        fix: "Remove the secret.",
      },
      ...(await fixture("example-pack")).findings,
    ],
  });

  it("installs an official pack with validator errors, showing every finding", async (t) => {
    const plan = planOf(
      planInstall(input(await broken(), "official", { root: repository() })),
    );
    assert.equal(plan.warnings.length, 2);
    assert.deepEqual(plan.prompts, []);
    t.assert.snapshot(plan.warnings);
  });

  it("refuses a file whose installed path is not plain, even from the official catalog", async (t) => {
    const pack = variant(await fixture("example-pack"), {
      files: { "skills/example-skill/step one.md": "Step.\n" },
    });
    const refusals = refusalsOf(
      planInstall(input(pack, "official", { root: repository() })),
    );
    assert.deepEqual(
      refusals.map((r) => r.code),
      ["path-invalid"],
    );
    t.assert.snapshot(refusals);
  });

  it("refuses a pack with validator errors from any other source", async (t) => {
    for (const kind of ["git", "local"] as const) {
      const refusals = refusalsOf(
        planInstall(input(await broken(), kind, { root: repository() })),
      );
      assert.deepEqual(
        refusals.map((r) => r.code),
        ["invalid-pack"],
      );
      t.assert.snapshot(refusals);
    }
  });

  it("shows warnings without stopping, and labels the pack unverified", async (t) => {
    const plan = planOf(
      planInstall(
        input(await fixture("example-pack"), "git", { root: repository() }),
      ),
    );
    assert.deepEqual(plan.prompts, []);
    t.assert.snapshot({ notes: plan.notes, warnings: plan.warnings });
  });

  it("refuses hooks, checks and MCP entries from a git source that is not official", async (t) => {
    const refusals = refusalsOf(
      planInstall(
        input(await fixture("helper-pack"), "git", { root: repository() }),
      ),
    );
    assert.deepEqual(
      refusals.map((r) => r.code),
      ["executable-content"],
    );
    assert.equal(refusals[0]?.details.length, 3);
    t.assert.snapshot(refusals);
  });

  it("installs hooks, checks and MCP entries from the official catalog without asking", async () => {
    const plan = planOf(
      planInstall(
        input(await fixture("helper-pack"), "official", { root: repository() }),
      ),
    );
    assert.deepEqual(plan.prompts, []);
  });

  it("asks a yes for a local folder's hooks, checks and MCP entries, and warns not to commit", async (t) => {
    const plan = planOf(
      planInstall(
        input(await fixture("helper-pack"), "local", { root: repository() }),
      ),
    );
    assert.deepEqual(plan.prompts, [
      {
        kind: "executable-content",
        entries: [
          {
            kind: "hook",
            name: "warn-on-edit",
            path: ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs",
          },
          {
            kind: "check",
            name: "has-readme",
            path: ".agents/keelson/checks/helper-pack/has-readme.mjs",
          },
          { kind: "mcp", name: "example-server" },
        ],
      },
    ]);
    t.assert.snapshot(plan.warnings);
  });
});

describe("required packs", () => {
  it("records the resolved names in the entry, and nothing when there are none", async () => {
    const pack = await fixture("adapted-pack");
    const requires = ["official/git-guard", "acme/notes"];
    const plan = planOf(
      planInstall(
        input(pack, "official", { root: repository() }, DATE, { requires }),
      ),
    );
    assert.deepEqual(plan.entry.requires, requires);
    for (const none of [{}, { requires: [] }]) {
      const bare = planOf(
        planInstall(
          input(pack, "official", { root: repository() }, DATE, none),
        ),
      );
      assert.equal(Object.hasOwn(bare.entry, "requires"), false);
    }
  });

  it("is not up to date when the recorded names differ", async () => {
    const pack = await fixture("example-pack");
    const repo = { root: repository() };
    const installed = install(
      repo,
      planOf(planInstall(input(pack, "local", repo))),
    );
    const plan = planOf(
      planInstall(
        input(pack, "local", installed, DATE, { requires: ["dev/notes"] }),
      ),
    );
    assert.deepEqual(plan.changes, []);
    assert.equal(plan.upToDate, false);
  });
});

describe("MCP entries in the lockfile entry", () => {
  it("records the manifest's entries as they are, and nothing when there are none", async () => {
    const helper = await fixture("helper-pack");
    const plan = planOf(
      planInstall(input(helper, "official", { root: repository() })),
    );
    assert.deepEqual(plan.entry.mcp, helper.manifest.mcp);
    for (const pack of [
      await fixture("example-pack"),
      variant(helper, { manifest: { mcp: [] } }),
    ]) {
      const bare = planOf(
        planInstall(input(pack, "official", { root: repository() })),
      );
      assert.equal(Object.hasOwn(bare.entry, "mcp"), false);
    }
  });

  it("is not up to date when the recorded entries differ", async () => {
    const pack = await fixture("helper-pack");
    const repo = { root: repository() };
    const installed = install(
      repo,
      planOf(planInstall(input(pack, "official", repo))),
    );
    const changed = variant(pack, {
      manifest: {
        mcp: [{ name: "example-server", command: "node", args: ["cli.js"] }],
      },
    });
    const plan = planOf(planInstall(input(changed, "official", installed)));
    assert.deepEqual(plan.changes, []);
    assert.equal(plan.upToDate, false);
  });
});

describe("hooks and checks in the lockfile entry", () => {
  it("records the manifest's hooks and checks as they are, and nothing when there are none", async () => {
    const helper = await fixture("helper-pack");
    const plan = planOf(
      planInstall(input(helper, "official", { root: repository() })),
    );
    assert.deepEqual(plan.entry.hooks, helper.manifest.hooks);
    assert.deepEqual(plan.entry.checks, helper.manifest.checks);
    for (const pack of [
      await fixture("example-pack"),
      variant(helper, { manifest: { hooks: [], checks: [] } }),
    ]) {
      const bare = planOf(
        planInstall(input(pack, "official", { root: repository() })),
      );
      assert.equal(Object.hasOwn(bare.entry, "hooks"), false);
      assert.equal(Object.hasOwn(bare.entry, "checks"), false);
    }
  });

  it("is not up to date when the recorded hooks or checks differ", async () => {
    const pack = await fixture("helper-pack");
    const repo = { root: repository() };
    const installed = install(
      repo,
      planOf(planInstall(input(pack, "official", repo))),
    );
    for (const manifest of [
      {
        hooks: [
          {
            id: "warn-on-edit",
            event: "after-file-edit",
            module: "hooks/warn-on-edit.mjs",
            match: ["**/*.ts"],
          },
        ],
      },
      {
        checks: [
          {
            id: "has-readme",
            script: "checks/has-readme.mjs",
            description: "The repository has a README.md file.",
          },
        ],
      },
    ] as const) {
      const changed = variant(pack, { manifest });
      const plan = planOf(planInstall(input(changed, "official", installed)));
      assert.deepEqual(plan.changes, []);
      assert.equal(plan.upToDate, false);
    }
  });
});

describe("script consent", () => {
  const countPy = ".agents/skills/review-code/scripts/count.py";

  it("lists every script in a skill folder, with size and language, for a non-official pack", async () => {
    const pack = await fixture("adapted-pack");
    const bytes = pack.files.get("skills/review-code/scripts/count.py");
    assert.ok(bytes !== undefined);
    for (const kind of ["git", "local"] as const) {
      const plan = planOf(
        planInstall(input(pack, kind, { root: repository() })),
      );
      assert.deepEqual(plan.prompts, [
        {
          kind: "script-consent",
          scripts: [
            {
              path: countPy,
              size: bytes.length,
              language: "python",
              hash: hashFile(countPy, bytes),
              agreed: false,
            },
          ],
        },
      ]);
      assert.deepEqual(plan.entry.consent, {
        date: DATE,
        scripts: { [countPy]: hashFile(countPy, bytes) },
      });
    }
  });

  it("finds Node scripts and scripts named by their #! line too", async () => {
    const pack = variant(await fixture("adapted-pack"), {
      files: {
        "skills/review-diff/tool.mjs": "export {};\n",
        "skills/review-diff/run": "#!/bin/sh\necho hi\n",
      },
    });
    const plan = planOf(
      planInstall(input(pack, "git", { root: repository() })),
    );
    const prompt = plan.prompts[0];
    assert.ok(prompt?.kind === "script-consent");
    assert.deepEqual(
      prompt.scripts.map((script) => [script.path, script.language]),
      [
        [countPy, "python"],
        [".agents/skills/review-diff/run", "bash"],
        [".agents/skills/review-diff/tool.mjs", "node"],
      ],
    );
  });

  it("asks nothing and records no consent for an official pack", async () => {
    const plan = planOf(
      planInstall(
        input(await fixture("adapted-pack"), "official", {
          root: repository(),
        }),
      ),
    );
    assert.deepEqual(plan.prompts, []);
    assert.equal(plan.entry.consent, undefined);
  });

  it("records no consent for a pack without scripts", async () => {
    const plan = planOf(
      planInstall(
        input(await fixture("example-pack"), "git", { root: repository() }),
      ),
    );
    assert.equal(plan.entry.consent, undefined);
  });

  it("reuses recorded consent on a re-add when no script changed", async () => {
    const pack = await fixture("adapted-pack");
    const repo = install(
      { root: repository() },
      planOf(planInstall(input(pack, "git", { root: repository() }))),
    );
    const again = planOf(planInstall(input(pack, "git", repo, LATER)));
    assert.deepEqual(again.prompts, []);
    assert.deepEqual(
      again.entry.consent,
      repo.lockfile.packs["acme/adapted-pack"]?.consent,
    );
    assert.equal(again.entry.consent?.date, DATE);
  });

  it("needs a new yes when a script changed, and records it with the new date", async () => {
    const pack = await fixture("adapted-pack");
    const first = planOf(
      planInstall(input(pack, "git", { root: repository() })),
    );
    const repo = install({ root: repository() }, first);
    const changed = variant(pack, {
      files: {
        "skills/review-code/scripts/count.py": "print(len(open(0).read()))\n",
      },
    });
    const plan = planOf(planInstall(input(changed, "git", repo, LATER)));
    const prompt = plan.prompts[0];
    assert.ok(prompt?.kind === "script-consent");
    assert.deepEqual(
      prompt.scripts.map((script) => [script.path, script.agreed]),
      [[countPy, false]],
    );
    const before = first.entry.consent;
    assert.ok(before !== undefined);
    assert.equal(plan.entry.consent?.date, LATER);
    assert.notEqual(
      plan.entry.consent.scripts[countPy],
      before.scripts[countPy],
    );
  });
});

describe("installing over an installed pack", () => {
  async function installed(): Promise<{
    pack: ResolvedPack;
    repo: { root: string; lockfile: Lockfile };
  }> {
    const pack = await fixture("example-pack");
    const repo = { root: repository() };
    return {
      pack,
      repo: install(repo, planOf(planInstall(input(pack, "local", repo)))),
    };
  }

  it("changes nothing when everything is equal", async () => {
    const { pack, repo } = await installed();
    const plan = planOf(planInstall(input(pack, "local", repo)));
    assert.deepEqual(plan.changes, []);
    assert.equal(plan.upToDate, true);
    assert.deepEqual(plan.previous, plan.entry);
  });

  it("writes a changed file and deletes a file the pack no longer has", async () => {
    const { pack, repo } = await installed();
    const next = variant(pack, {
      manifest: { version: "1.1.0" },
      files: {
        "skills/example-skill/SKILL.md": "---\nname: example-skill\n---\n",
        "skills/example-skill/reference.md": undefined,
      },
    });
    const plan = planOf(planInstall(input(next, "local", repo)));
    assert.deepEqual(
      plan.changes.map((change) => [change.action, change.path]),
      [
        ["delete", ".agents/skills/example-skill/reference.md"],
        ["change", ".agents/skills/example-skill/SKILL.md"],
      ],
    );
    assert.equal(plan.upToDate, false);
    assert.equal(plan.entry.version, "1.1.0");
    assert.equal(plan.entry.hash, next.hash);
  });

  it("refuses when it would overwrite an edit, a deleted file or a file added in a skill folder", async (t) => {
    const { pack, repo } = await installed();
    writeIn(repo.root, ".agents/rules/example-rule.md", "Edited.\n");
    unlinkSync(join(repo.root, ".agents/skills/example-skill/reference.md"));
    writeIn(repo.root, ".agents/skills/example-skill/notes/extra.md", "New.\n");
    const next = variant(pack, {
      manifest: { version: "1.1.0" },
      files: {
        "rules/example-rule.md": "---\ndescription: New.\n---\n",
        "skills/example-skill/reference.md": "New reference.\n",
        "skills/example-skill/notes/extra.md": "Extra.\n",
      },
    });
    const refusals = refusalsOf(planInstall(input(next, "local", repo)));
    assert.deepEqual(
      refusals.map((r) => r.code),
      ["local-edit"],
    );
    assert.deepEqual(refusals[0]?.details, [
      "edited: .agents/rules/example-rule.md",
      "added: .agents/skills/example-skill/notes/extra.md",
      "missing: .agents/skills/example-skill/reference.md",
    ]);
    t.assert.snapshot(refusals);
  });

  it("refuses when it would delete an edited file", async () => {
    const { pack, repo } = await installed();
    writeIn(repo.root, ".agents/skills/example-skill/reference.md", "Ours.\n");
    const next = variant(pack, {
      manifest: { version: "1.1.0" },
      files: { "skills/example-skill/reference.md": undefined },
    });
    const refusals = refusalsOf(planInstall(input(next, "local", repo)));
    assert.deepEqual(refusals[0]?.details, [
      "edited: .agents/skills/example-skill/reference.md",
    ]);
  });

  it("leaves alone the edits it would not overwrite, and skips deleting a file already gone", async () => {
    const { pack, repo } = await installed();
    writeIn(repo.root, ".agents/rules/example-rule.md", "Edited.\n");
    unlinkSync(join(repo.root, ".agents/skills/example-skill/reference.md"));
    writeIn(repo.root, ".agents/skills/example-skill/notes/extra.md", "New.\n");
    const next = variant(pack, {
      manifest: { version: "1.1.0" },
      files: {
        "skills/example-skill/SKILL.md": "---\nname: example-skill\n---\n",
        "skills/example-skill/reference.md": undefined,
      },
    });
    const plan = planOf(planInstall(input(next, "local", repo)));
    assert.deepEqual(
      plan.changes.map((change) => [change.action, change.path]),
      [["change", ".agents/skills/example-skill/SKILL.md"]],
    );
  });

  it("removes the folders the deleted files leave empty, and names one that stays", async (t) => {
    const pack = await fixture("helper-pack");
    const empty = { root: repository() };
    const repo = install(
      empty,
      planOf(planInstall(input(pack, "official", empty))),
    );
    writeIn(
      repo.root,
      ".agents/keelson/hooks/helper-pack/notes.txt",
      "Ours.\n",
    );
    const next = variant(pack, {
      manifest: { version: "3.0.0", checks: [], hooks: [] },
      files: {
        "checks/has-readme.mjs": undefined,
        "hooks/warn-on-edit.mjs": undefined,
      },
    });
    const plan = planOf(planInstall(input(next, "official", repo)));
    assert.deepEqual(
      plan.changes.map((change) => [change.action, change.path]),
      [
        ["delete", ".agents/keelson/checks/helper-pack/has-readme.mjs"],
        ["delete", ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs"],
        ["remove-folder", ".agents/keelson/checks/helper-pack"],
      ],
    );
    t.assert.snapshot(plan.notes);
  });
});

describe("name and path collisions", () => {
  function codes(refusals: readonly Refusal[]): string[] {
    return refusals.map((r) => `${r.code} ${r.details.join(" ")}`);
  }

  it("refuses a skill and a rule name another installed pack uses, naming both", async (t) => {
    const pack = await fixture("example-pack");
    const repo = { root: repository() };
    const installed = install(
      repo,
      planOf(planInstall(input(pack, "official", repo))),
    );
    const refusals = refusalsOf(planInstall(input(pack, "git", installed)));
    assert.deepEqual(codes(refusals), [
      "name-collision .agents/skills/example-skill/",
      "name-collision .agents/rules/example-rule.md",
    ]);
    t.assert.snapshot(refusals);
  });

  it("refuses a skill and a rule name another pack in the same plan uses, naming both", async (t) => {
    const pack = await fixture("example-pack");
    const repo = { root: repository() };
    const first = planOf(planInstall(input(pack, "official", repo)));
    const refusals = refusalsOf(
      planInstall(
        input(pack, "git", repo, DATE, {
          planned: { "official/example-pack": first.entry },
        }),
      ),
    );
    assert.deepEqual(codes(refusals), [
      "name-collision .agents/skills/example-skill/",
      "name-collision .agents/rules/example-rule.md",
    ]);
    t.assert.snapshot(refusals);
  });

  it("refuses a skill or rule name project-owned content uses, naming both", async (t) => {
    const repo = { root: repository() };
    writeIn(repo.root, ".agents/skills/example-skill/SKILL.md", "# Ours\n");
    writeIn(repo.root, ".agents/rules/example-rule.md", "# Ours\n");
    const refusals = refusalsOf(
      planInstall(input(await fixture("example-pack"), "local", repo)),
    );
    assert.deepEqual(codes(refusals), [
      "name-collision .agents/skills/example-skill/",
      "name-collision .agents/rules/example-rule.md",
    ]);
    t.assert.snapshot(refusals);
  });

  it("refuses a hooks folder a pack of the same name from another source uses", async (t) => {
    const repo = { root: repository() };
    const old = ".agents/keelson/hooks/helper-pack/old-hook.mjs";
    writeIn(repo.root, old, "export default () => ({ decision: 'allow' });\n");
    const lockfile: Lockfile = {
      schema: 1,
      writtenBy: "keelson 0.0.0",
      agentTable: DATE,
      packs: {
        "official/helper-pack": {
          version: "1.0.0",
          commit: "a".repeat(40),
          hash: "b".repeat(64),
          files: { [old]: "c".repeat(64) },
        },
      },
    };
    const refusals = refusalsOf(
      planInstall(
        input(await fixture("helper-pack"), "local", { ...repo, lockfile }),
      ),
    );
    assert.deepEqual(codes(refusals), [
      "path-collision .agents/keelson/hooks/helper-pack/",
    ]);
    t.assert.snapshot(refusals);
  });

  it("refuses any other path that exists without belonging to the pack", async (t) => {
    const repo = { root: repository() };
    const license = ".agents/keelson/licenses/adapted-pack/UPSTREAM-LICENSE";
    writeIn(repo.root, license, "Someone else's license.\n");
    const refusals = refusalsOf(
      planInstall(input(await fixture("adapted-pack"), "official", repo)),
    );
    assert.deepEqual(codes(refusals), [`path-collision ${license}`]);
    t.assert.snapshot(refusals);
  });

  it("tells a pack's folders from another pack's, whatever the pack is called", async () => {
    const repo = { root: repository() };
    const other = ".agents/keelson/hooks/other-pack/other-hook.mjs";
    writeIn(
      repo.root,
      other,
      "export default () => ({ decision: 'allow' });\n",
    );
    const lockfile: Lockfile = {
      schema: 1,
      writtenBy: "keelson 0.0.0",
      agentTable: DATE,
      packs: {
        "official/other-pack": {
          version: "1.0.0",
          commit: "a".repeat(40),
          hash: "b".repeat(64),
          files: {
            [other]: hashFile(
              other,
              "export default () => ({ decision: 'allow' });\n",
            ),
          },
        },
      },
    };
    const pack = variant(await fixture("helper-pack"), {
      manifest: { name: "keelson" },
    });
    planOf(planInstall(input(pack, "local", { ...repo, lockfile })));
  });

  it("lets a re-add keep its own names and paths", async () => {
    const pack = await fixture("helper-pack");
    const repo = { root: repository() };
    const installed = install(
      repo,
      planOf(planInstall(input(pack, "official", repo))),
    );
    assert.equal(
      planOf(planInstall(input(pack, "official", installed))).upToDate,
      true,
    );
  });
});
