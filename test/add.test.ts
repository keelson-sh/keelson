import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CommandError, type CommandIo } from "../src/cli/command.ts";
import { AGENT_TABLE, builtRunner } from "../src/cli/generated.ts";
import { main } from "../src/cli/main.ts";
import { CLI_WRITTEN_BY } from "../src/cli/version.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import { hashFile, hashFiles } from "../src/hash/content-hash.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const RUNNER = readFileSync(join(root, "dist/runner/runner.mjs"));
const BEGIN = "# keelson:begin — generated, edit outside this block";
const END = "# keelson:end";
/** The date the injected clock gives, in local time. */
const TODAY = "2027-01-04";
const clock = (): Date => new Date(2027, 0, 4, 12);

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/**
 * A temporary folder holding `repo/`, the repository the command runs in,
 * with the given files, and `catalog/`, a copy of the fixture source, so the
 * source's path from the repository is `../catalog`.
 */
function setup(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-add-"));
  temps.push(dir);
  cpSync(join(root, "test/fixtures/source"), join(dir, "catalog"), {
    recursive: true,
  });
  const repo = join(dir, "repo");
  mkdirSync(repo);
  for (const [path, text] of Object.entries(files)) write(repo, path, text);
  return repo;
}

function write(dir: string, path: string, text: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

const devConfig = `${JSON.stringify({ schema: 1, agents: [], sources: { dev: "../catalog" } }, null, 2)}\n`;

/** A repository whose keelson file names the fixture source as `dev`. */
function withSource(files: Record<string, string> = {}): string {
  return setup({ [CONFIG_PATH]: devConfig, ...files });
}

interface Run {
  code: number;
  out: string;
  err: string;
  questions: string[];
}

/**
 * Runs keelson in `repo` with the fixed clock. `answers` are given in order
 * to the questions asked, and `typed` to the text prompts; a run with
 * either has a terminal.
 */
async function run(
  repo: string,
  args: string[],
  options: {
    answers?: boolean[];
    typed?: string[];
    /** Answers to the list questions: a value for one pick, values for many. */
    picked?: (string | string[])[];
    io?: Partial<CommandIo>;
  } = {},
): Promise<Run> {
  const printed = { out: "", err: "" };
  const questions: string[] = [];
  const answers = [...(options.answers ?? [])];
  const typed = [...(options.typed ?? [])];
  const picked = [...(options.picked ?? [])];
  const pick = (question: string): string | string[] => {
    questions.push(question);
    const answer = picked.shift();
    if (answer === undefined) throw new Error(`unexpected list: ${question}`);
    return answer;
  };
  const code = await main(args, {
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
    terminal:
      options.answers !== undefined ||
      options.typed !== undefined ||
      options.picked !== undefined,
    env: {},
    cwd: repo,
    ask: (question) => {
      questions.push(question);
      const answer = answers.shift();
      if (answer === undefined)
        return Promise.reject(new Error(`unexpected question: ${question}`));
      return Promise.resolve(answer);
    },
    prompt: (question) => {
      questions.push(question);
      const answer = typed.shift();
      if (answer === undefined)
        return Promise.reject(new Error(`unexpected prompt: ${question}`));
      return Promise.resolve(answer);
    },
    select: (question) => {
      const answer = pick(question);
      if (typeof answer !== "string")
        return Promise.reject(new Error(`a list answer for: ${question}`));
      return Promise.resolve(answer);
    },
    multiselect: (question) => {
      const answer = pick(question);
      if (typeof answer === "string")
        return Promise.reject(new Error(`a single answer for: ${question}`));
      return Promise.resolve(answer);
    },
    clock,
    ...options.io,
  });
  return { code, ...printed, questions };
}

/** Every file under `dir`, path with `/` to bytes and modification time. */
function tree(dir: string, prefix = ""): Map<string, [Buffer, number]> {
  const out = new Map<string, [Buffer, number]>();
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      for (const [path, value] of tree(dir, rel)) out.set(path, value);
    } else {
      const path = join(dir, rel);
      out.set(rel, [readFileSync(path), statSync(path).mtimeMs]);
    }
  }
  return out;
}

function read(repo: string, path: string): Buffer {
  return readFileSync(join(repo, path));
}

function text(repo: string, path: string): string {
  return readFileSync(join(repo, path), "utf8");
}

/** The file's bytes in the fixture catalog next to `repo`. */
function source(repo: string, path: string): Buffer {
  return readFileSync(join(repo, "../catalog/packs", path));
}

function lockOf(repo: string): {
  packs: Record<string, { consent?: unknown; files: Record<string, string> }>;
  adapters: Record<string, string>;
} {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as ReturnType<typeof lockOf>;
}

const examplePaths: Record<string, string> = {
  ".agents/rules/example-rule.md": "example-pack/rules/example-rule.md",
  ".agents/skills/example-skill/SKILL.md":
    "example-pack/skills/example-skill/SKILL.md",
  ".agents/skills/example-skill/reference.md":
    "example-pack/skills/example-skill/reference.md",
};

const helperPaths: Record<string, string> = {
  ".agents/keelson/checks/helper-pack/has-readme.mjs":
    "helper-pack/checks/has-readme.mjs",
  ".agents/keelson/hooks/helper-pack/warn-on-edit.mjs":
    "helper-pack/hooks/warn-on-edit.mjs",
  ".agents/rules/helper-always.md": "helper-pack/rules/helper-always.md",
  ".agents/skills/helper-skill/SKILL.md":
    "helper-pack/skills/helper-skill/SKILL.md",
  ".agents/skills/helper-skill/agents/openai.yaml":
    "helper-pack/skills/helper-skill/agents/openai.yaml",
};

/** The block for these installed paths and the runner, sorted. */
function blockFor(...paths: string[]): string {
  const lines = [".agents/keelson/runner.mjs", ...paths]
    .sort()
    .map((path) => `${path} text eol=lf`);
  return [BEGIN, ...lines, END].join("\n");
}

describe("keelson add", () => {
  it("writes the pack's files, the keelson file, the lockfile, the runner and .gitattributes", async (t) => {
    const repo = setup();
    assert.equal(
      (await run(repo, ["source", "add", "--yes", "dev", "../catalog"])).code,
      0,
    );
    const before = tree(repo);
    const result = await run(repo, ["add", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    t.assert.snapshot(result.out);

    const after = tree(repo);
    assert.deepEqual(
      [...after.keys()].filter((path) => !before.has(path)).sort(),
      [
        ".agents/keelson/lock.json",
        ".agents/keelson/runner.mjs",
        ".agents/rules/example-rule.md",
        ".agents/skills/example-skill/SKILL.md",
        ".agents/skills/example-skill/reference.md",
        ".gitattributes",
        "AGENTS.md",
      ],
    );
    for (const [installed, inPack] of Object.entries(examplePaths)) {
      assert.deepEqual(read(repo, installed), source(repo, inPack), installed);
    }
    assert.deepEqual(read(repo, ".agents/keelson/runner.mjs"), RUNNER);
    assert.equal(
      text(repo, CONFIG_PATH),
      `${JSON.stringify({ schema: 1, agents: [], sources: { dev: "../catalog" }, packs: ["dev/example-pack"] }, null, 2)}\n`,
    );
    const block = blockFor(...Object.keys(examplePaths));
    assert.equal(text(repo, ".gitattributes"), `${block}\n`);

    // Every hash recomputed here, from the source and the expected texts.
    const packFiles = Object.values(examplePaths).map((path) => ({
      path: path.slice("example-pack/".length),
      content: source(repo, path),
    }));
    const expected = {
      schema: 1,
      writtenBy: CLI_WRITTEN_BY,
      agentTable: AGENT_TABLE,
      packs: {
        "dev/example-pack": {
          version: "1.0.0",
          commit: "0".repeat(40),
          hash: hashFiles(packFiles),
          // The manifest's facts, as it gives them (ADR 0070).
          facts: {
            requires: ["commands.test"],
            reads: ["glossary", "commands.lint"],
          },
          files: Object.fromEntries(
            Object.entries(examplePaths).map(([installed, inPack]) => [
              installed,
              hashFiles([
                {
                  path: installed.split("/").at(-1) as string,
                  content: source(repo, inPack),
                },
              ]),
            ]),
          ),
        },
      },
      adapters: {
        ".agents/keelson/runner.mjs": hashFiles([
          { path: "runner.mjs", content: RUNNER },
        ]),
        ".gitattributes#keelson": hashFiles([
          { path: ".gitattributes", content: block },
        ]),
        "AGENTS.md#keelson": hashFiles([
          { path: "AGENTS.md", content: text(repo, "AGENTS.md").trimEnd() },
        ]),
      },
    };
    assert.equal(
      text(repo, LOCKFILE_PATH),
      `${JSON.stringify(expected, null, 2)}\n`,
    );
  });

  it("keeps the rest of .gitattributes byte for byte and adds a second pack's lines to the block, sorted", async () => {
    const own =
      "*.png binary\r\n# team settings\r\ndocs/** linguist-documentation";
    const repo = withSource({ ".gitattributes": own });
    assert.equal(
      (await run(repo, ["add", "--yes", "dev/example-pack"])).code,
      0,
    );
    const first = blockFor(...Object.keys(examplePaths));
    assert.equal(text(repo, ".gitattributes"), `${own}\n${first}\n`);

    writeFileSync(
      join(repo, ".gitattributes"),
      `${own}\n${first}\nafter the block\r\n`,
    );
    const result = await run(repo, ["add", "dev/helper-pack"], {
      answers: [true, true],
    });
    assert.equal(result.code, 0, result.err);
    const both = blockFor(
      ...Object.keys(examplePaths),
      ...Object.keys(helperPaths),
    );
    assert.equal(
      text(repo, ".gitattributes"),
      `${own}\n${both}\nafter the block\r\n`,
    );
    assert.equal(
      lockOf(repo).adapters[".gitattributes#keelson"],
      hashFiles([{ path: ".gitattributes", content: both }]),
    );
    const config = JSON.parse(text(repo, CONFIG_PATH)) as { packs: string[] };
    assert.deepEqual(config.packs, ["dev/example-pack", "dev/helper-pack"]);
  });

  describe("a pack with hooks and checks from a local folder", () => {
    it("is installed after a yes to its content that runs on its own", async (t) => {
      const repo = withSource();
      const result = await run(repo, ["add", "dev/helper-pack"], {
        answers: [true, true],
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Install the content of dev/helper-pack that runs on its own?",
        "Apply this plan?",
      ]);
      for (const [installed, inPack] of Object.entries(helperPaths)) {
        assert.deepEqual(
          read(repo, installed),
          source(repo, inPack),
          installed,
        );
      }
      assert.deepEqual(
        Object.keys(lockOf(repo).packs["dev/helper-pack"]?.files ?? {}).sort(),
        Object.keys(helperPaths).sort(),
      );
      t.assert.snapshot(result.out);
    });

    it("is not installed when the answer is no", async () => {
      const repo = withSource();
      const before = tree(repo);
      const result = await run(repo, ["add", "dev/helper-pack"], {
        answers: [false],
      });
      assert.equal(result.code, 1);
      assert.deepEqual(tree(repo), before);
    });

    for (const [label, args] of [
      ["with --yes", ["add", "--yes", "dev/helper-pack"]],
      ["without a terminal", ["add", "dev/helper-pack"]],
    ] as const) {
      it(`reports the missing consent and writes nothing ${label}`, async (t) => {
        const repo = withSource();
        const before = tree(repo);
        const result = await run(repo, [...args]);
        assert.equal(result.code, 1);
        assert.deepEqual(result.questions, []);
        assert.deepEqual(tree(repo), before);
        // The newer-lockfile message names this CLI's version.
        if (!label.includes("newer")) t.assert.snapshot(result.err);
      });
    }
  });

  describe("a pack with a script in a skill folder", () => {
    /** The fixture source's adapted-pack, without the pack it requires. */
    function adaptedRepo(): string {
      const repo = withSource();
      const manifest = join(repo, "../catalog/packs/adapted-pack/pack.json");
      const data = JSON.parse(readFileSync(manifest, "utf8")) as Record<
        string,
        unknown
      >;
      delete data.requires;
      writeFileSync(manifest, JSON.stringify(data, null, 2));
      return repo;
    }

    it("records the consent with today's date and installs the license files", async (t) => {
      const repo = adaptedRepo();
      const result = await run(repo, ["add", "dev/adapted-pack"], {
        answers: [true, true],
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Do you consent to the scripts of dev/adapted-pack?",
        "Apply this plan?",
      ]);
      const script = ".agents/skills/review-code/scripts/count.py";
      assert.deepEqual(lockOf(repo).packs["dev/adapted-pack"]?.consent, {
        date: TODAY,
        scripts: { [script]: hashFile(script, read(repo, script)) },
      });
      for (const file of ["UPSTREAM-LICENSE", "UPSTREAM-NOTICE"]) {
        assert.deepEqual(
          read(repo, `.agents/keelson/licenses/adapted-pack/${file}`),
          source(repo, `adapted-pack/${file}`),
        );
      }
      t.assert.snapshot(result.out);
    });

    it("is not installed with --yes, which gives no consent", async () => {
      const repo = adaptedRepo();
      const before = tree(repo);
      const result = await run(repo, ["add", "--yes", "dev/adapted-pack"]);
      assert.equal(result.code, 1);
      assert.match(result.err, /consent/);
      assert.deepEqual(tree(repo), before);
    });
  });

  it("installs a local folder's one version when it is named, pre-release included, and pins it", async () => {
    const repo = withSource();
    const manifest = join(repo, "../catalog/packs/example-pack/pack.json");
    const data = JSON.parse(readFileSync(manifest, "utf8")) as Record<
      string,
      unknown
    >;
    writeFileSync(manifest, JSON.stringify({ ...data, version: "1.1.0-rc.1" }));
    const result = await run(repo, [
      "add",
      "--yes",
      "dev/example-pack@1.1.0-rc.1",
    ]);
    assert.equal(result.code, 0, result.err);
    const config = JSON.parse(text(repo, CONFIG_PATH)) as {
      packs: string[];
      pinned: Record<string, string>;
    };
    assert.deepEqual(config.packs, ["dev/example-pack"]);
    assert.deepEqual(config.pinned, { "dev/example-pack": "1.1.0-rc.1" });
  });

  it("asks about a required pack's content that runs on its own, from a local folder", async () => {
    const repo = withSource();
    const manifest = join(repo, "../catalog/packs/example-pack/pack.json");
    const data = JSON.parse(readFileSync(manifest, "utf8")) as Record<
      string,
      unknown
    >;
    writeFileSync(
      manifest,
      JSON.stringify({ ...data, requires: ["helper-pack"] }, null, 2),
    );
    const result = await run(repo, ["add", "dev/example-pack"], {
      answers: [false, true, true],
    });
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(result.questions, [
      "Enter the missing facts now?",
      "Install the content of dev/helper-pack that runs on its own?",
      "Apply this plan?",
    ]);
    assert.deepEqual(Object.keys(lockOf(repo).packs).sort(), [
      "dev/example-pack",
      "dev/helper-pack",
    ]);
  });

  describe("a suggested pack", () => {
    it("is asked about in an interactive run, and a yes installs it into packs", async (t) => {
      const repo = withSource();
      const result = await run(repo, ["add", "dev/example-pack"], {
        answers: [true, false, true, true],
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Install dev/helper-pack too, which dev/example-pack suggests?",
        "Enter the missing facts now?",
        "Install the content of dev/helper-pack that runs on its own?",
        "Apply this plan?",
      ]);
      assert.deepEqual(Object.keys(lockOf(repo).packs).sort(), [
        "dev/example-pack",
        "dev/helper-pack",
      ]);
      const config = JSON.parse(text(repo, CONFIG_PATH)) as { packs: string[] };
      assert.deepEqual(config.packs, ["dev/example-pack", "dev/helper-pack"]);
      t.assert.snapshot(result.out);
    });

    it("is not installed after a no, which is not recorded", async () => {
      const repo = withSource();
      const result = await run(repo, ["add", "dev/example-pack"], {
        answers: [false, false, true],
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(Object.keys(lockOf(repo).packs), ["dev/example-pack"]);
      assert.equal(
        text(repo, CONFIG_PATH),
        `${JSON.stringify({ schema: 1, agents: [], sources: { dev: "../catalog" }, packs: ["dev/example-pack"] }, null, 2)}\n`,
      );
    });

    it("is listed, not installed, with --yes, and the add still exits 0", async () => {
      const repo = withSource();
      const result = await run(repo, ["add", "--yes", "dev/example-pack"]);
      assert.equal(result.code, 0, result.err);
      assert.match(result.out, /suggests dev\/helper-pack/);
      assert.deepEqual(Object.keys(lockOf(repo).packs), ["dev/example-pack"]);
    });

    it("is not offered when it is installed", async () => {
      const repo = withSource();
      const helper = await run(repo, ["add", "dev/helper-pack"], {
        answers: [true, true],
      });
      assert.equal(helper.code, 0, helper.err);
      const result = await run(repo, ["add", "dev/example-pack"], {
        answers: [false, true],
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Enter the missing facts now?",
        "Apply this plan?",
      ]);
      assert.doesNotMatch(result.out, /suggests/);
    });
  });

  describe("a link into another pack (link-unchecked)", () => {
    it("is not reported when the linked pack is in the same plan", async () => {
      const repo = withSource();
      const result = await run(repo, ["add", "dev/example-pack"], {
        answers: [true, false, true, true],
      });
      assert.equal(result.code, 0, result.err);
      assert.doesNotMatch(result.out, /link-unchecked/);
    });

    it("is not reported when the linked pack is installed", async () => {
      const repo = withSource();
      const helper = await run(repo, ["add", "dev/helper-pack"], {
        answers: [true, true],
      });
      assert.equal(helper.code, 0, helper.err);
      const result = await run(repo, ["add", "--yes", "dev/example-pack"]);
      assert.equal(result.code, 0, result.err);
      assert.doesNotMatch(result.out, /link-unchecked/);
    });

    it("is reported when the linked pack is neither in the plan nor installed", async () => {
      const repo = withSource();
      const result = await run(repo, ["add", "--yes", "dev/example-pack"]);
      assert.equal(result.code, 0, result.err);
      assert.match(result.out, /link-unchecked/);
    });

    it("is reported when the installed pack does not have the linked file", async () => {
      const repo = withSource();
      const skill = join(
        repo,
        "../catalog/packs/example-pack/skills/example-skill/SKILL.md",
      );
      writeFileSync(
        skill,
        readFileSync(skill, "utf8").replace(
          "../helper-skill/SKILL.md",
          "../helper-skill/missing.md",
        ),
      );
      const helper = await run(repo, ["add", "dev/helper-pack"], {
        answers: [true, true],
      });
      assert.equal(helper.code, 0, helper.err);
      const result = await run(repo, ["add", "--yes", "dev/example-pack"]);
      assert.equal(result.code, 0, result.err);
      assert.match(result.out, /link-unchecked/);
    });
  });

  it("changes nothing and touches no file when the pack is already installed", async () => {
    const repo = withSource();
    assert.equal(
      (await run(repo, ["add", "--yes", "dev/example-pack"])).code,
      0,
    );
    const before = tree(repo);
    const result = await run(repo, ["add", "dev/example-pack"]);
    assert.equal(result.code, 0);
    assert.equal(result.out, "Nothing to change.\n");
    assert.deepEqual(tree(repo), before);
  });

  it("installs again when the local folder holds other content at the same version", async () => {
    const repo = withSource();
    assert.equal(
      (await run(repo, ["add", "--yes", "dev/example-pack"])).code,
      0,
    );
    write(
      repo,
      "../catalog/packs/example-pack/rules/example-rule.md",
      '---\ndescription: Planning notes. Read before writing a plan file.\napplies-to: ["**/PLAN.md"]\n---\n\nKeep plans very short.\n',
    );
    const result = await run(repo, ["add", "--yes", "dev/example-pack"]);
    assert.equal(result.code, 0, result.err);
    assert.match(text(repo, ".agents/rules/example-rule.md"), /very short/);
    assert.deepEqual(Object.keys(lockOf(repo).packs), ["dev/example-pack"]);
  });

  it("leaves the repository as it was when a write fails part-way", async () => {
    // hooks/ is a file, so the hook module cannot be written after the check
    // script was.
    const repo = withSource({ ".agents/keelson/hooks": "not a folder\n" });
    const before = tree(repo);
    const result = await run(repo, ["add", "dev/helper-pack"], {
      answers: [true, true],
    });
    assert.equal(result.code, 1);
    assert.match(result.err, /hooks\/helper-pack\/warn-on-edit\.mjs/);
    assert.deepEqual(tree(repo), before);
  });

  it("tells a consumer to update keelson for a pack that needs a newer one (ADR 0103)", async () => {
    const repo = withSource({
      "../catalog/packs/broken-pack/pack.json": JSON.stringify({
        schema: 1,
        name: "broken-pack",
        version: "1.0.0",
        description: "A pack for a newer keelson.",
        license: "MIT",
        minKeelson: "999.0.0",
        later: true,
      }),
    });
    const result = await run(repo, ["add", "--yes", "dev/broken-pack"]);
    assert.equal(result.code, 1);
    const lines = result.err.split("\n");
    assert.deepEqual(
      lines
        .filter((line) => line.includes(" error "))
        .map((line) => line.split(" ")[2]),
      ["min-keelson:"],
    );
  });

  describe("refuses, exits 1 and writes nothing for", () => {
    const cases: [string, string, Record<string, string>][] = [
      ["a repository without a keelson file", "dev/example-pack", {}],
      [
        "a source the keelson file does not name",
        "acme/example-pack",
        { [CONFIG_PATH]: devConfig },
      ],
      [
        "a version other than the one a local folder holds",
        "dev/example-pack@2.0.0",
        { [CONFIG_PATH]: devConfig },
      ],
      [
        "a pack that requires an official pack without an official source",
        "dev/adapted-pack",
        { [CONFIG_PATH]: devConfig },
      ],
      ["an unknown pack", "dev/missing-pack", { [CONFIG_PATH]: devConfig }],
      [
        "a manifest that cannot be read",
        "dev/broken-pack",
        {
          [CONFIG_PATH]: devConfig,
          "../catalog/packs/broken-pack/pack.json": "{ not json\n",
        },
      ],
      [
        "a file whose path is not plain",
        "dev/example-pack",
        {
          [CONFIG_PATH]: devConfig,
          "../catalog/packs/example-pack/skills/example-skill/step one.md":
            "Step.\n",
        },
      ],
      [
        "a skill name project-owned content already uses",
        "dev/example-pack",
        {
          [CONFIG_PATH]: devConfig,
          ".agents/skills/example-skill/SKILL.md": "# ours\n",
        },
      ],
      [
        "a lockfile written by a newer keelson",
        "dev/example-pack",
        {
          [CONFIG_PATH]: devConfig,
          [LOCKFILE_PATH]: JSON.stringify({
            schema: 1,
            writtenBy: "keelson 99.0.0",
            agentTable: "2026-12-15",
            packs: {},
          }),
        },
      ],
    ];
    for (const [label, name, files] of cases) {
      it(label, async (t) => {
        const repo = setup(files);
        const before = tree(repo);
        const result = await run(repo, ["add", "--yes", name]);
        assert.equal(result.code, 1);
        assert.equal(result.out, "");
        assert.deepEqual(tree(repo), before);
        // The newer-lockfile message names this CLI's version.
        if (!label.includes("newer")) t.assert.snapshot(result.err);
      });
    }
  });

  for (const args of [
    ["add"],
    ["add", "example-pack"],
    ["add", "a/b", "c/d"],
    ["add", "dev/example-pack@latest"],
    ["add", "dev/example-pack@"],
  ]) {
    it(`exits 2 for ${JSON.stringify(args.slice(1))}`, async () => {
      const result = await run(withSource(), args);
      assert.equal(result.code, 2);
    });
  }

  it("says how to name a version when the one given is not a semantic version", async (t) => {
    const result = await run(withSource(), ["add", "dev/example-pack@latest"]);
    assert.equal(result.code, 2);
    t.assert.snapshot(result.err.split("\n")[0]);
  });

  it("says when keelson's own runner is missing", () => {
    assert.throws(
      () => builtRunner(new URL("missing/runner.mjs", import.meta.url)),
      CommandError,
    );
  });

  it("finds the runner from dist/ when the built binary runs", () => {
    const repo = withSource();
    const result = spawnSync(
      process.execPath,
      [join(root, "dist/cli/bin.js"), "add", "--yes", "dev/example-pack"],
      { cwd: repo, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read(repo, ".agents/keelson/runner.mjs"), RUNNER);
  });
});
