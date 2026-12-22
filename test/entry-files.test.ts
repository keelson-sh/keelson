// The entry block in AGENTS.md, entry pointers and native rule copies
// (docs/spec/adapters.md#entry-files-and-rules), through the commands that
// write them.

import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { MARKDOWN_MARKERS } from "../src/formats/entry-block.ts";
import { hashBlock } from "../src/formats/keelson-block.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { VerifyReport } from "../src/runner/verify.ts";
import {
  copyRepo,
  copyWithCatalog,
  editJson,
  filesIn,
  installed,
  run,
  spawnRunner,
  text,
  tree,
  write,
} from "./repo-helpers.ts";

const GIT_SOURCE = "https://git.example.com/acme/packs.git";
const PROJECT_ALWAYS = ".agents/rules/team-style.md";
const PROJECT_SCOPED = ".agents/rules/team-api.md";
const SCOPED_BODY = "Keep handlers small.\r\n\r\nName routes plainly.";

function setAgents(repo: string, agents: readonly string[]): void {
  editJson(repo, CONFIG_PATH, (config) => {
    config.agents = agents;
  });
}

function adapters(repo: string): Record<string, string> {
  return (
    JSON.parse(text(repo, LOCKFILE_PATH)) as {
      adapters: Record<string, string>;
    }
  ).adapters;
}

async function sync(repo: string): Promise<string> {
  const result = await run(repo, ["sync", "--yes"]);
  assert.equal(result.code, 0, result.err);
  return result.out;
}

async function findings(repo: string): Promise<[string, string][]> {
  const result = await run(repo, ["verify", "--json"]);
  return (JSON.parse(result.out) as VerifyReport).findings.map((f) => [
    f.rule,
    f.file,
  ]);
}

/**
 * A repository with example-pack (a scoped rule) and helper-pack (an
 * always rule) installed, the source named by a git URL, and two
 * project-owned rules, one always and one scoped with a CRLF body.
 */
async function base(): Promise<string> {
  const repo = await installed(["dev/example-pack", "dev/helper-pack"]);
  editJson(repo, CONFIG_PATH, (config) => {
    config.sources = { dev: GIT_SOURCE };
  });
  write(
    repo,
    PROJECT_ALWAYS,
    "---\ndescription: House style for every change.\nalways: true\n---\n\nWrite plainly.\n",
  );
  write(
    repo,
    PROJECT_SCOPED,
    `---\r\ndescription: "API handlers: how they are shaped."\r\napplies-to: ["services/api/**", "**/*.handler.ts"]\r\n---\r\n${SCOPED_BODY}`,
  );
  return repo;
}

describe("the keelson block in AGENTS.md", () => {
  let prepared = "";
  before(async () => {
    prepared = await base();
    await sync(prepared);
  });

  it("is created with only the block, holding the facts text, the rule index from packs and project, and the read-only line", (t) => {
    const agents = text(prepared, "AGENTS.md");
    assert.ok(agents.startsWith(`${MARKDOWN_MARKERS.begin}\n`));
    assert.ok(agents.endsWith(`${MARKDOWN_MARKERS.end}\n`));
    t.assert.snapshot(agents);
    assert.equal(
      adapters(prepared)["AGENTS.md#keelson"],
      hashBlock("AGENTS.md", agents, MARKDOWN_MARKERS),
    );
  });

  it("is replaced in place, keeping the rest of the file byte for byte", async () => {
    const repo = copyRepo(prepared);
    const head = "# Shop\r\n\r\nOur own notes.\r\n\r\n";
    const tail = "\r\n## More\r\nKept as it is.";
    const old = `${MARKDOWN_MARKERS.begin}\nStale.\n${MARKDOWN_MARKERS.end}`;
    write(repo, "AGENTS.md", `${head}${old}${tail}`);
    rmSync(join(repo, PROJECT_ALWAYS));
    await sync(repo);
    const agents = text(repo, "AGENTS.md");
    assert.ok(agents.startsWith(head));
    assert.ok(agents.endsWith(tail));
    assert.doesNotMatch(agents, /team-style/);
    assert.deepEqual(await findings(repo), []);
  });

  it("is added at the end when its markers are missing, and the plan says so", async (t) => {
    const repo = copyRepo(prepared);
    write(repo, "AGENTS.md", "# Shop\n\nOur own notes.\n");
    const out = await sync(repo);
    t.assert.snapshot(out);
    const agents = text(repo, "AGENTS.md");
    assert.ok(
      agents.startsWith(
        `# Shop\n\nOur own notes.\n${MARKDOWN_MARKERS.begin}\n`,
      ),
    );
  });

  it("names unverified packs with scripts only while one is installed", async (t) => {
    const repo = copyWithCatalog(await installed(["dev/example-pack"]));
    const manifest = join(repo, "../catalog/packs/adapted-pack/pack.json");
    const data = JSON.parse(readFileSync(manifest, "utf8")) as Record<
      string,
      unknown
    >;
    delete data.requires;
    write(
      repo,
      "../catalog/packs/adapted-pack/pack.json",
      JSON.stringify(data),
    );
    assert.doesNotMatch(text(repo, "AGENTS.md"), /scripts/);

    const added = await run(repo, ["add", "dev/adapted-pack"], {
      answers: [true, true],
    });
    assert.equal(added.code, 0, added.err);
    const line = text(repo, "AGENTS.md")
      .split("\n")
      .filter((l) => l.includes("dev/adapted-pack"));
    t.assert.snapshot(line);

    const removed = await run(repo, ["remove", "--yes", "dev/adapted-pack"]);
    assert.equal(removed.code, 0, removed.err);
    assert.doesNotMatch(text(repo, "AGENTS.md"), /adapted-pack/);
  });

  it("fails verify after a hand edit or a removed marker, and passes after sync", async () => {
    const repo = copyRepo(prepared);
    const agents = text(repo, "AGENTS.md");
    write(repo, "AGENTS.md", agents.replace("Never guess", "Guess"));
    assert.deepEqual(await findings(repo), [["block-edited", "AGENTS.md"]]);
    await sync(repo);
    assert.equal(text(repo, "AGENTS.md"), agents);

    write(repo, "AGENTS.md", agents.replace(MARKDOWN_MARKERS.begin, ""));
    assert.deepEqual(await findings(repo), [["block-missing", "AGENTS.md"]]);
    await sync(repo);
    assert.deepEqual(await findings(repo), []);
  });

  it("is kept current by remove and add in the same plan", async () => {
    const repo = copyWithCatalog(await installed(["dev/example-pack"]));
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    const removed = await run(repo, ["remove", "--yes", "dev/example-pack"]);
    assert.equal(removed.code, 0, removed.err);
    assert.doesNotMatch(text(repo, "AGENTS.md"), /example-rule/);
    assert.equal(existsSync(join(repo, ".claude/rules")), false);

    const added = await run(repo, ["add", "--yes", "dev/example-pack"]);
    assert.equal(added.code, 0, added.err);
    assert.match(text(repo, "AGENTS.md"), /example-rule\.md/);
    assert.ok(existsSync(join(repo, ".claude/rules/example-rule.md")));
  });
});

describe("the entry pointer in CLAUDE.md", () => {
  let prepared = "";
  before(async () => {
    prepared = await base();
    await sync(prepared);
  });

  it("is created as the one import line, hashed by its path, and deleted when claude-code goes", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    assert.equal(text(repo, "CLAUDE.md"), "@AGENTS.md\n");
    assert.ok(Object.hasOwn(adapters(repo), "CLAUDE.md"));
    assert.match(
      text(repo, ".gitattributes"),
      /^CLAUDE\.md text eol=lf linguist-generated=true gitlab-generated=true$/m,
    );
    assert.deepEqual(await findings(repo), []);
    write(repo, "CLAUDE.md", "@AGENTS.md\n@notes.md\n");
    assert.deepEqual(await findings(repo), [
      ["generated-file-edited", "CLAUDE.md"],
    ]);
    write(repo, "CLAUDE.md", "@AGENTS.md\n");

    setAgents(repo, ["codex"]);
    await sync(repo);
    assert.equal(existsSync(join(repo, "CLAUDE.md")), false);
    assert.equal(Object.hasOwn(adapters(repo), "CLAUDE.md"), false);
    assert.deepEqual(await findings(repo), []);
  });

  it("takes over a file that holds only the import line", async () => {
    const repo = copyRepo(prepared);
    write(repo, "CLAUDE.md", "@AGENTS.md");
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    assert.equal(text(repo, "CLAUDE.md"), "@AGENTS.md");
    assert.ok(Object.hasOwn(adapters(repo), "CLAUDE.md"));
    assert.deepEqual(await findings(repo), []);
    setAgents(repo, []);
    await sync(repo);
    assert.equal(existsSync(join(repo, "CLAUDE.md")), false);
  });

  it("goes in a block in a file with other content, which keeps the rest, and only the block is removed when claude-code goes", async (t) => {
    const repo = copyRepo(prepared);
    const own = "# Claude notes\r\n\r\nUse the staging database.\r\n";
    write(repo, "CLAUDE.md", own);
    setAgents(repo, ["claude-code"]);
    t.assert.snapshot(await sync(repo));
    const claude = text(repo, "CLAUDE.md");
    assert.equal(
      claude,
      `${own}${MARKDOWN_MARKERS.begin}\n@AGENTS.md\n${MARKDOWN_MARKERS.end}\n`,
    );
    assert.equal(Object.hasOwn(adapters(repo), "CLAUDE.md"), false);
    assert.equal(
      adapters(repo)["CLAUDE.md#keelson"],
      hashBlock("CLAUDE.md", claude, MARKDOWN_MARKERS),
    );
    assert.doesNotMatch(text(repo, ".gitattributes"), /^CLAUDE\.md/m);
    assert.deepEqual(await findings(repo), []);

    write(repo, "CLAUDE.md", claude.replace("@AGENTS.md", "@OTHER.md"));
    assert.deepEqual(await findings(repo), [["block-edited", "CLAUDE.md"]]);
    const failing = spawnRunner(repo, ["verify"]);
    assert.equal(failing.status, 1, failing.stdout);
    assert.match(failing.stdout, /CLAUDE\.md {2}error {2}block-edited/);
    write(repo, "CLAUDE.md", own);
    assert.deepEqual(await findings(repo), [["block-missing", "CLAUDE.md"]]);
    await sync(repo);
    assert.equal(text(repo, "CLAUDE.md"), claude);
    const passing = spawnRunner(repo, ["verify"]);
    assert.equal(passing.status, 0, passing.stdout);

    setAgents(repo, ["codex"]);
    await sync(repo);
    assert.equal(text(repo, "CLAUDE.md"), own);
    assert.equal(Object.hasOwn(adapters(repo), "CLAUDE.md#keelson"), false);
    assert.deepEqual(await findings(repo), []);
  });

  it("moves into a block when a file keelson created gains other content, and that file is left when claude-code goes", async (t) => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code"]);
    await sync(repo);
    write(repo, "CLAUDE.md", "@AGENTS.md\n\nUse the staging database.\n");
    await sync(repo);
    assert.ok(Object.hasOwn(adapters(repo), "CLAUDE.md#keelson"));
    assert.equal(Object.hasOwn(adapters(repo), "CLAUDE.md"), false);
    assert.deepEqual(await findings(repo), []);

    const other = copyRepo(prepared);
    setAgents(other, ["claude-code"]);
    await sync(other);
    write(other, "CLAUDE.md", "@AGENTS.md\n\nUse the staging database.\n");
    setAgents(other, ["codex"]);
    t.assert.snapshot(await sync(other));
    assert.equal(
      text(other, "CLAUDE.md"),
      "@AGENTS.md\n\nUse the staging database.\n",
    );
    assert.deepEqual(await findings(other), []);
  });

  it("is not written where a folder holds its path, which is left alone, and the plan says so (ADR 0105)", async (t) => {
    const repo = copyRepo(prepared);
    write(repo, ".clinerules/team.md", "Keep handlers small.\n");
    setAgents(repo, ["cline"]);
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.deepEqual([...filesIn(repo, ".clinerules").keys()], ["team.md"]);
    assert.equal(text(repo, ".clinerules/team.md"), "Keep handlers small.\n");
    assert.deepEqual(
      Object.keys(adapters(repo)).filter((key) =>
        key.startsWith(".clinerules"),
      ),
      [],
    );
    assert.deepEqual(await findings(repo), []);
    const passing = spawnRunner(repo, ["verify"]);
    assert.equal(passing.status, 0, passing.stdout);
  });

  it("is dropped from the lockfile when a folder takes the place of the file keelson created", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["cline"]);
    await sync(repo);
    assert.ok(Object.hasOwn(adapters(repo), ".clinerules"));
    rmSync(join(repo, ".clinerules"));
    write(repo, ".clinerules/team.md", "Keep handlers small.\n");
    await sync(repo);
    assert.equal(Object.hasOwn(adapters(repo), ".clinerules"), false);
    assert.deepEqual([...filesIn(repo, ".clinerules").keys()], ["team.md"]);
    assert.deepEqual(await findings(repo), []);
    setAgents(repo, ["codex"]);
    await sync(repo);
    assert.deepEqual([...filesIn(repo, ".clinerules").keys()], ["team.md"]);
  });

  it("is not written for an agent that reads AGENTS.md whatever else exists", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["codex", "cursor", "copilot", "opencode"]);
    await sync(repo);
    assert.equal(existsSync(join(repo, "CLAUDE.md")), false);
  });

  it("says when AGENTS.override.md hides the block from Codex", async (t) => {
    const repo = copyRepo(prepared);
    write(repo, "AGENTS.override.md", "# Local\n");
    setAgents(repo, ["codex"]);
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.equal(text(repo, "AGENTS.override.md"), "# Local\n");
  });
});

describe("native rule copies", () => {
  let prepared = "";
  before(async () => {
    prepared = await base();
    await sync(prepared);
  });

  const folders: [agent: string, folder: string][] = [
    ["claude-code", ".claude/rules"],
    ["cursor", ".cursor/rules"],
    ["copilot", ".github/instructions"],
  ];
  for (const [agent, folder] of folders) {
    it(`are written for [${agent}] in its format, one per scoped rule, and verify passes`, async (t) => {
      const repo = copyRepo(prepared);
      setAgents(repo, [agent]);
      await sync(repo);
      const copies = filesIn(repo, folder);
      const texts = Object.fromEntries(
        [...copies.keys()].map((name) => [
          name,
          text(repo, `${folder}/${name}`),
        ]),
      );
      t.assert.snapshot(texts);
      for (const name of copies.keys()) {
        const path = `${folder}/${name}`;
        assert.ok(Object.hasOwn(adapters(repo), path), path);
        assert.match(
          text(repo, ".gitattributes"),
          new RegExp(
            `^${path.replaceAll(".", "\\.")} text eol=lf linguist-generated=true gitlab-generated=true$`,
            "m",
          ),
        );
      }
      const copy = [...copies.keys()].find((name) =>
        name.startsWith("team-api"),
      ) as string;
      assert.ok(
        readFileSync(join(repo, folder, copy))
          .toString("utf8")
          .endsWith(`---\n${SCOPED_BODY}`),
        "the body is kept byte for byte",
      );
      assert.deepEqual(await findings(repo), []);
    });
  }

  it("are not written for Claude Code alongside Cursor's terminal UI (ADR 0050)", async () => {
    const repo = copyRepo(prepared);
    setAgents(repo, ["claude-code", "cursor-terminal-ui"]);
    await sync(repo);
    assert.equal(existsSync(join(repo, ".claude/rules")), false);
    assert.equal(text(repo, "CLAUDE.md"), "@AGENTS.md\n");
  });

  it("leave a file keelson did not write alone, and are removed with their rule", async () => {
    const repo = copyRepo(prepared);
    write(
      repo,
      ".cursor/rules/own.mdc",
      "---\nalwaysApply: true\n---\nOurs.\n",
    );
    setAgents(repo, ["cursor"]);
    await sync(repo);
    assert.ok(existsSync(join(repo, ".cursor/rules/team-api.mdc")));
    rmSync(join(repo, PROJECT_SCOPED));
    await sync(repo);
    assert.equal(existsSync(join(repo, ".cursor/rules/team-api.mdc")), false);
    assert.ok(existsSync(join(repo, ".cursor/rules/example-rule.mdc")));
    setAgents(repo, []);
    await sync(repo);
    assert.deepEqual([...filesIn(repo, ".cursor/rules").keys()], ["own.mdc"]);
    assert.deepEqual(await findings(repo), []);
  });

  it("refuse a path a file keelson did not write holds, naming it, and write nothing", async (t) => {
    const repo = copyRepo(prepared);
    write(repo, ".github/instructions/team-api.instructions.md", "Ours.\n");
    setAgents(repo, ["copilot"]);
    const before = tree(repo);
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 1);
    assert.deepEqual(tree(repo), before);
    t.assert.snapshot(result.err);
  });

  it("leave out a rule keelson cannot read, with a warning", async (t) => {
    const repo = copyRepo(prepared);
    write(repo, ".agents/rules/broken.md", "No frontmatter.\n");
    setAgents(repo, ["claude-code"]);
    const result = await run(repo, ["sync", "--yes"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);
    assert.doesNotMatch(text(repo, "AGENTS.md"), /broken/);
    assert.equal(existsSync(join(repo, ".claude/rules/broken.md")), false);
  });
});
