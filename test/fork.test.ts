// `keelson fork <pack>` (docs/spec/cli.md#fork, ADR 0019, ADR 0071): the
// pack moves from the lockfile's `packs` to `forks`, its files stay as they
// are and become project-owned, and its hooks, checks, MCP entries and
// facts keep working under the fork's name.

import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { LockedPack, Lockfile } from "../src/formats/lockfile.ts";
import { PROJECT_HOOKS_PATH } from "../src/formats/project-files.ts";
import { runChecks, type ChecksReport } from "../src/runner/checks.ts";
import { runHook } from "../src/runner/hook.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  installed,
  run,
  spawnRunner,
  tempDir,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

const CLAUDE_CONFIG = json({
  schema: 1,
  agents: ["claude-code"],
  sources: { dev: "../catalog" },
});

const HELPER_SKILL = ".agents/skills/helper-skill/SKILL.md";
const HELPER_RULE = ".agents/rules/helper-always.md";

function lock(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

function config(repo: string): {
  packs?: string[];
  pinned?: Record<string, string>;
  bundles?: Record<string, { declined?: string[] }>;
} {
  return JSON.parse(text(repo, CONFIG_PATH)) as ReturnType<typeof config>;
}

async function verify(repo: string): Promise<VerifyReport> {
  return JSON.parse(
    (await run(repo, ["verify", "--json"])).out,
  ) as VerifyReport;
}

async function fork(repo: string, name: string): Promise<void> {
  const result = await run(repo, ["fork", "--yes", name]);
  assert.equal(result.code, 0, result.err);
}

/** The pack entry `name` of `lockfile` as a fork entry records it. */
function asFork(name: string, entry: LockedPack): Record<string, unknown> {
  const fork: Record<string, unknown> = { from: name, ...entry };
  delete fork.via;
  delete fork.consent;
  return fork;
}

/** The pack files of `repo` that a fork must leave as they are. */
function packFiles(repo: string, entry: LockedPack): Map<string, string> {
  const all = tree(repo);
  return new Map(
    Object.keys(entry.files).map((path) => [path, all.get(path) ?? ""]),
  );
}

/** A pack in the catalog next to `repo`, with one rule, merged with `manifest`. */
function catalogPack(
  repo: string,
  name: string,
  manifest: Record<string, unknown> = {},
): void {
  const catalog = join(repo, "..", "catalog");
  write(
    catalog,
    `packs/${name}/pack.json`,
    json({
      schema: 1,
      name,
      version: "1.0.0",
      description: `A rule for ${name}.`,
      license: "MIT",
      rules: [`rules/${name}.md`],
      ...manifest,
    }),
  );
  write(
    catalog,
    `packs/${name}/rules/${name}.md`,
    `---\ndescription: Notes about ${name}. Read before editing ${name} files.\napplies-to: ["**/${name}/**"]\n---\n\nKeep ${name} notes short.\n`,
  );
}

describe("keelson fork", () => {
  it("moves the pack to forks, keeps its files, hooks, checks and MCP entries, and verify passes", async (t) => {
    const repo = await installed(["dev/helper-pack"], {
      [CONFIG_PATH]: CLAUDE_CONFIG,
    });
    const before = lock(repo);
    const entry = before.packs["dev/helper-pack"] as LockedPack;
    const files = packFiles(repo, entry);
    const mcp = text(repo, ".mcp.json");
    const hooks = text(repo, ".claude/settings.json");

    const result = await run(repo, ["fork", "--yes", "dev/helper-pack"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);

    const after = lock(repo);
    assert.equal(after.packs["dev/helper-pack"], undefined);
    assert.deepEqual(
      after.forks?.["helper-pack"],
      asFork("dev/helper-pack", entry),
    );
    assert.deepEqual(packFiles(repo, entry), files);
    assert.equal(config(repo).packs, undefined);
    assert.equal(text(repo, ".mcp.json"), mcp);
    assert.equal(text(repo, ".claude/settings.json"), hooks);
    assert.deepEqual((await verify(repo)).findings, []);
    assert.equal(spawnRunner(repo, ["verify"]).status, 0);

    const checks = JSON.parse((await run(repo, ["checks", "--json"])).out) as {
      findings: { pack: string; check: string }[];
    };
    assert.deepEqual(
      checks.findings.map((finding) => [finding.pack, finding.check]),
      [["helper-pack", "has-readme"]],
    );
  });

  it("leaves an edited fork to verify's copy check only, which sync settles", async () => {
    const repo = await installed(["dev/helper-pack"], {
      [CONFIG_PATH]: CLAUDE_CONFIG,
    });
    await fork(repo, "dev/helper-pack");
    write(repo, HELPER_RULE, `${text(repo, HELPER_RULE)}\nAnd be kind.\n`);
    write(repo, HELPER_SKILL, `${text(repo, HELPER_SKILL)}\nOne more step.\n`);
    write(repo, ".agents/skills/helper-skill/notes.md", "Our own notes.\n");
    assert.deepEqual(
      [
        ...new Set(
          (await verify(repo)).findings.map((finding) => finding.rule),
        ),
      ],
      ["skill-copy-stale"],
    );
    assert.equal((await run(repo, ["sync", "--yes"])).code, 0);
    assert.deepEqual((await verify(repo)).findings, []);
  });

  it("forks an edited pack, whose edits become the fork's, and records the locked hash", async () => {
    const repo = await installed(["dev/helper-pack"]);
    const entry = lock(repo).packs["dev/helper-pack"] as LockedPack;
    write(repo, HELPER_RULE, "Our own words.\n");
    write(repo, ".agents/skills/helper-skill/added.md", "Added.\n");
    await fork(repo, "dev/helper-pack");
    assert.equal(text(repo, HELPER_RULE), "Our own words.\n");
    assert.equal(lock(repo).forks?.["helper-pack"]?.hash, entry.hash);
    assert.deepEqual((await verify(repo)).findings, []);
  });

  it("takes a pinned pack out of pinned", async () => {
    const repo = await installed(["dev/example-pack@1.0.0"]);
    assert.deepEqual(config(repo).pinned, { "dev/example-pack": "1.0.0" });
    await fork(repo, "dev/example-pack");
    assert.equal(config(repo).pinned, undefined);
    assert.equal(config(repo).packs, undefined);
  });

  it("keeps a bundle member's fork as installed for its bundle, declining nothing", async () => {
    const repo = await installed([]);
    const added = await run(repo, ["add", "dev/starter"], {
      answers: [true, true, true],
      typed: ["", ""],
    });
    assert.equal(added.code, 0, added.err);
    await fork(repo, "dev/helper-pack");
    assert.deepEqual(config(repo).bundles, { "dev/starter": {} });
    const outdated = await run(repo, ["outdated"]);
    assert.equal(outdated.code, 0, outdated.out);
    const again = await run(repo, ["add", "--yes", "dev/starter"]);
    assert.equal(again.code, 0, again.err);
    assert.equal(lock(repo).packs["dev/helper-pack"], undefined);
    assert.deepEqual(Object.keys(lock(repo).forks ?? {}), ["helper-pack"]);
  });

  describe("a pack another pack requires", () => {
    it("is forked with a note that the fork stands in for it", async (t) => {
      const repo = await installed([]);
      catalogPack(repo, "needs-example", { requires: ["example-pack"] });
      assert.equal(
        (await run(repo, ["add", "--yes", "dev/needs-example"])).code,
        0,
      );
      const result = await run(repo, ["fork", "--yes", "dev/example-pack"]);
      assert.equal(result.code, 0, result.err);
      t.assert.snapshot(result.out);
    });

    it("is not installed beside its fork when a pack that requires it is added", async () => {
      const repo = await installed(["dev/example-pack"]);
      catalogPack(repo, "needs-example", { requires: ["example-pack"] });
      await fork(repo, "dev/example-pack");
      const added = await run(repo, ["add", "--yes", "dev/needs-example"]);
      assert.equal(added.code, 0, added.err);
      assert.deepEqual(Object.keys(lock(repo).packs), ["dev/needs-example"]);
    });
  });

  it("keeps remove from taking a pack a fork requires, naming the fork", async (t) => {
    const repo = await installed([]);
    catalogPack(repo, "needs-example", { requires: ["example-pack"] });
    assert.equal(
      (await run(repo, ["add", "--yes", "dev/needs-example"])).code,
      0,
    );
    await fork(repo, "dev/needs-example");
    const before = tree(repo);
    const removed = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(removed.code, 1, removed.out);
    t.assert.snapshot(removed.err);
    assert.deepEqual(tree(repo), before);
  });

  it("lists the fork's facts in keelson facts, under its name", async () => {
    const repo = await installed(["dev/example-pack"]);
    await fork(repo, "dev/example-pack");
    const facts = JSON.parse((await run(repo, ["facts", "--json"])).out) as {
      facts: { key: string; packs: string[] }[];
    };
    assert.deepEqual(
      facts.facts.map((fact) => [fact.key, fact.packs]),
      [
        ["commands.test", ["example-pack"]],
        ["docs.glossary", ["example-pack"]],
      ],
    );
  });

  it("keeps the fork when the pack is added again with --yes, naming it and exiting 1 (ADR 0067)", async (t) => {
    const repo = await installed(["dev/helper-pack"]);
    await fork(repo, "dev/helper-pack");
    const before = tree(repo);
    const added = await run(repo, ["add", "--yes", "dev/helper-pack"]);
    assert.equal(added.code, 1);
    t.assert.snapshot(added.err);
    assert.deepEqual(tree(repo), before);
  });

  describe("refuses, writing nothing", () => {
    const refusals: [string, (repo: string) => Promise<string[]>][] = [
      [
        "a pack that is not installed",
        () => Promise.resolve(["dev/example-pack"]),
      ],
      [
        "a pack that is already a fork",
        async (repo) => {
          await fork(repo, "dev/helper-pack");
          return ["dev/helper-pack"];
        },
      ],
      [
        "a pack whose name a fork already has",
        async (repo) => {
          await fork(repo, "dev/helper-pack");
          const other = join(repo, "..", "other");
          write(
            other,
            "packs/helper-pack/pack.json",
            json({
              schema: 1,
              name: "helper-pack",
              version: "1.0.0",
              description: "Another helper pack.",
              license: "MIT",
              rules: ["rules/other-helper.md"],
            }),
          );
          write(
            other,
            "packs/helper-pack/rules/other-helper.md",
            '---\ndescription: Other notes. Read before editing other files.\napplies-to: ["**/other/**"]\n---\n\nKeep it short.\n',
          );
          assert.equal(
            (await run(repo, ["source", "add", "--yes", "other", "../other"]))
              .code,
            0,
          );
          assert.equal(
            (await run(repo, ["add", "--yes", "other/helper-pack"])).code,
            0,
          );
          return ["other/helper-pack"];
        },
      ],
      [
        "a pack named project",
        async (repo) => {
          catalogPack(repo, "project");
          assert.equal(
            (await run(repo, ["add", "--yes", "dev/project"])).code,
            0,
          );
          return ["dev/project"];
        },
      ],
    ];
    for (const [label, prepare] of refusals) {
      it(label, async (t) => {
        const repo = await installed(["dev/helper-pack"]);
        const args = await prepare(repo);
        const before = tree(repo);
        const result = await run(repo, ["fork", "--yes", ...args]);
        assert.equal(result.code, 1, result.out);
        t.assert.snapshot(result.err);
        assert.deepEqual(tree(repo), before);
      });
    }

    for (const args of [[], ["helper-pack"], ["dev/a", "dev/b"]]) {
      it(`exits 2 for ${JSON.stringify(args)}`, async () => {
        const repo = await installed([]);
        assert.equal((await run(repo, ["fork", ...args])).code, 2);
      });
    }
  });
});

describe("a fork's hooks and checks run under its name, after the packs' and before the project's (ADR 0071)", () => {
  const returns = (value: unknown): string =>
    `export default function run() { return ${JSON.stringify(value)}; }\n`;
  const entry = (fields: Record<string, unknown>): Record<string, unknown> => ({
    version: "1.0.0",
    commit: "a".repeat(40),
    hash: "b".repeat(64),
    ...fields,
    files: {},
  });

  /** A repository with a pack `acme/zeta`, a fork `alpha` and the project's own hook and check. */
  function repository(): string {
    const root = tempDir("keelson-fork-run-");
    const hook = (id: string) => [
      { id, event: "before-shell-command", module: `hooks/${id}.mjs` },
    ];
    const check = (id: string) => [
      { id, script: `checks/${id}.mjs`, description: `The ${id} check.` },
    ];
    write(
      root,
      LOCKFILE_PATH,
      json({
        schema: 1,
        writtenBy: "keelson 0.0.0",
        agentTable: "2026-12-16",
        packs: {
          "acme/zeta": entry({ hooks: hook("guard"), checks: check("scan") }),
        },
        forks: {
          alpha: entry({
            from: "acme/alpha",
            hooks: hook("guard"),
            checks: check("scan"),
          }),
        },
      }),
    );
    for (const [folder, who] of [
      [".agents/keelson/hooks/zeta", "Pack"],
      [".agents/keelson/hooks/alpha", "Fork"],
      [".agents/project/hooks", "Project"],
    ] as const)
      write(
        root,
        `${folder}/guard.mjs`,
        returns({ decision: "block", reason: `${who} says no.` }),
      );
    for (const [folder, who] of [
      [".agents/keelson/checks/zeta", "pack"],
      [".agents/keelson/checks/alpha", "fork"],
      [".agents/project/checks", "project"],
    ] as const)
      write(
        root,
        `${folder}/scan.mjs`,
        returns([{ file: `${who}.ts`, message: "Found." }]),
      );
    write(root, PROJECT_HOOKS_PATH, json(hook("guard")));
    write(root, ".agents/project/checks.json", json(check("scan")));
    return root;
  }

  it("in the hook's reasons", async () => {
    const root = repository();
    const output = await runHook("claude-code", "before-shell-command", {
      root,
      cwd: root,
      stdin: text(
        join(import.meta.dirname, "fixtures", "hooks"),
        "claude-code/before-shell-command.json",
      ),
      now: () => new Date("2026-12-19T10:00:00.000Z"),
    });
    const reply = JSON.parse(output.stdout) as {
      hookSpecificOutput: { permissionDecisionReason: string };
    };
    assert.equal(
      reply.hookSpecificOutput.permissionDecisionReason,
      "Pack says no.\nFork says no.\nProject says no.",
    );
  });

  it("in the checks' findings", async () => {
    const root = repository();
    const result = await runChecks({ root, staged: false, env: process.env });
    assert.equal(result.kind, "report");
    const report = (result as { report: ChecksReport }).report;
    assert.deepEqual(
      report.findings.map((finding) => [finding.pack, finding.file]),
      [
        ["acme/zeta", "pack.ts"],
        ["alpha", "fork.ts"],
        ["project", "project.ts"],
      ],
    );
  });
});
