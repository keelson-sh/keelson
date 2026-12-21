// keelson browse (docs/spec/cli.md#browse, ADR 0101): the packs of the
// official catalog and of local-folder sources, as a tree by category from
// their catalog indexes, with each pack's state here and the command that
// adds it. The official catalog is the fixture copy in
// test/fixtures/catalog, served from a local repository, so no test uses
// the network.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { CONFIG_PATH } from "../src/formats/keelson-files.ts";
import {
  fixtureRepository,
  rulePack,
  servedEnv,
  type SourceRepository,
} from "./git-helpers.ts";
import {
  devConfig,
  installed,
  root,
  run as runKeelson,
  setup,
  tempDir,
  tree,
  write,
} from "./repo-helpers.ts";

const OFFICIAL = "https://github.com/keelson-sh/keelson-catalog";
const CATALOG = join(root, "test/fixtures/catalog");

interface PackRow {
  name: string;
  source: { name: string; location: string; kind: string };
  unverified: boolean;
  category: string;
  roles: string[];
  languages?: string[];
  projectLanguage?: boolean;
  description: string;
  bundles: string[];
  version?: string;
  state: string;
  installed?: { version: string; via: string | null };
  fork?: string;
  declinedIn?: string[];
  commands?: string[];
}

interface Report {
  packs: PackRow[];
  listed: { name: string; url: string; license: string; description: string }[];
  categories: { name: string; description: string }[];
  roles: { name: string; description: string }[];
  withoutIndex: { source: { name: string }; reason: string }[];
  unreachable: { source: string; reason: string }[];
  notes: string[];
}

/**
 * The official catalog: the fixture copy, each pack tagged at its
 * manifest's version, then one more commit on the default branch that adds
 * the pack drafts and its index entry, untagged.
 */
let official: SourceRepository;
before(() => {
  official = fixtureRepository(CATALOG);
  const index = JSON.parse(
    readFileSync(join(CATALOG, "catalog.json"), "utf8"),
  ) as { packs: Record<string, unknown> };
  index.packs.drafts = { category: "planning", roles: ["planner"] };
  official
    .write({
      ...rulePack("drafts"),
      "catalog.json": `${JSON.stringify(index, null, 2)}\n`,
    })
    .commit("Add drafts");
  official.publish();
});

/** An empty folder to run in. */
function folder(): string {
  const dir = join(tempDir("keelson-browse-"), "project");
  mkdirSync(dir);
  return dir;
}

/**
 * Runs keelson in `dir` with the official catalog served from `served`,
 * the fixture copy by default, or with every https URL unreachable.
 */
function run(
  dir: string,
  args: readonly string[],
  options: Parameters<typeof runKeelson>[2] & {
    served?: SourceRepository | "offline";
  } = {},
): ReturnType<typeof runKeelson> {
  const served = options.served ?? official;
  const env = servedEnv(
    served === "offline"
      ? { "https://": join(tempDir(), "offline") }
      : { [OFFICIAL]: served },
  );
  return runKeelson(dir, args, { ...options, io: { env, ...options.io } });
}

async function report(
  dir: string,
  args: readonly string[] = [],
  options: Parameters<typeof run>[2] = {},
): Promise<Report> {
  const result = await run(dir, ["browse", "--json", ...args], options);
  assert.equal(result.code, 0, result.err);
  return JSON.parse(result.out) as Report;
}

/** The pack `name` of `browsed`; fails the test when it is missing. */
function packOf(browsed: Report, name: string): PackRow {
  const found = browsed.packs.find((p) => p.name === name);
  assert.ok(found, name);
  return found;
}

/**
 * Whether `text` holds a control character other than a line break, or a
 * bidirectional control.
 */
function hasUnsafe(text: string): boolean {
  return Array.from(text).some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return (
      (code <= 0x1f && code !== 0x0a) ||
      (code >= 0x7f && code <= 0x9f) ||
      code === 0x200e ||
      code === 0x200f ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    );
  });
}

const names = (list: readonly { name: string }[]): string[] =>
  list.map((entry) => entry.name);

/** A catalog index for the fixture source's packs, with language tags. */
const localIndex = (more: Record<string, unknown> = {}): string =>
  `${JSON.stringify(
    {
      schema: 1,
      categories: { writing: "Copy and documents", tooling: "Tools" },
      roles: { writer: "Writes words", developer: "Builds things" },
      packs: {
        "example-pack": {
          category: "writing",
          roles: ["writer"],
          languages: ["fa"],
        },
        "adapted-pack": {
          category: "writing",
          roles: ["writer"],
          languages: ["pt-BR"],
        },
        "helper-pack": { category: "tooling", roles: ["developer"] },
      },
      ...more,
    },
    null,
    2,
  )}\n`;

describe("keelson browse without a keelson file", () => {
  it("shows the official catalog by category, with versions from the tags, and writes nothing", async (t) => {
    const dir = folder();
    const text = await run(dir, ["browse"]);
    assert.equal(text.code, 0, text.err);
    t.assert.snapshot(text.out);
    const browsed = await report(dir);
    assert.deepEqual(tree(dir), new Map());

    const drafts = packOf(browsed, "official/drafts");
    // On the default branch but not tagged: shown, with no version and no
    // command, since add cannot find it.
    assert.equal(drafts.version, undefined);
    assert.equal(drafts.commands, undefined);
    const tdd = packOf(browsed, "official/tdd");
    assert.equal(tdd.version, "0.1.0");
    assert.equal(tdd.state, "not-installed");
    assert.equal(tdd.unverified, false);
    assert.deepEqual(tdd.bundles, ["official/software-engineering"]);
    assert.deepEqual(tdd.source, {
      name: "official",
      location: OFFICIAL,
      kind: "official",
    });
    // The source is added first when there is no keelson file.
    assert.deepEqual(tdd.commands, [
      `keelson source add official ${OFFICIAL}`,
      "keelson add official/tdd",
    ]);
    // A pack whose facts read language.prose writes in the project's language.
    assert.equal(packOf(browsed, "official/kickoff").projectLanguage, true);
    assert.equal(tdd.projectLanguage, undefined);
    assert.deepEqual(names(browsed.listed), ["example-skill"]);
    assert.deepEqual(names(browsed.categories), ["planning", "development"]);
  });

  it("prints the reading line on standard error in a terminal only", async () => {
    const dir = folder();
    const terminal = await run(dir, ["browse"], { answers: [] });
    assert.equal(terminal.code, 0, terminal.err);
    assert.match(terminal.err, /^Reading/);
    const plain = await run(dir, ["browse"]);
    assert.equal(plain.err, "");
  });

  it("exits 1 with nothing on standard output when the catalog cannot be read", async (t) => {
    const result = await run(folder(), ["browse", "--json"], {
      served: "offline",
    });
    assert.equal(result.code, 1);
    assert.equal(result.out, "");
    t.assert.snapshot(result.err);
  });
});

describe("keelson browse: arguments and filters", () => {
  it("exits 2 for an argument or an unknown option", async () => {
    assert.equal((await run(folder(), ["browse", "tdd"])).code, 2);
    assert.equal((await run(folder(), ["browse", "--bogus"])).code, 2);
  });

  it("refuses an unknown category or role, naming the known ones", async (t) => {
    for (const args of [
      ["--category", "nope"],
      ["--role", "nope"],
    ]) {
      const result = await run(folder(), ["browse", "--json", ...args]);
      assert.equal(result.code, 1);
      assert.equal(result.out, "");
      t.assert.snapshot(result.err);
    }
  });

  it("shows only the category or role asked for, outside skills included", async () => {
    const planning = await report(folder(), ["--category", "planning"]);
    assert.deepEqual(
      [...new Set(planning.packs.map((p) => p.category))],
      ["planning"],
    );
    assert.deepEqual(planning.listed, []);
    const planners = await report(folder(), ["--role", "planner"]);
    assert.ok(planners.packs.length > 0);
    assert.ok(planners.packs.every((p) => p.roles.includes("planner")));
    const developers = await report(folder(), ["--role", "developer"]);
    assert.deepEqual(names(developers.listed), ["example-skill"]);
  });

  it("--language shows packs tagged with it, its regional tags, and packs that write in the project's language", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    write(join(repo, ".."), "catalog/catalog.json", localIndex());
    const fa = await report(repo, ["--language", "fa"]);
    assert.deepEqual(names(fa.packs), ["dev/example-pack"]);
    const pt = await report(repo, ["--language", "pt"]);
    assert.deepEqual(names(pt.packs), ["dev/adapted-pack"]);
    const official = await report(folder(), ["--language", "de"]);
    assert.ok(official.packs.length > 0);
    assert.ok(official.packs.every((p) => p.projectLanguage === true));
    assert.deepEqual(official.listed, []);
  });
});

describe("keelson browse in a repository", () => {
  it("shows each pack's state: installed with its bundle, forked, declined, or not installed", async () => {
    const dir = folder();
    for (const args of [
      ["init", "--yes"],
      ["fork", "--yes", "official/grilling"],
      ["remove", "--yes", "official/kickoff"],
    ]) {
      const result = await run(dir, args);
      assert.equal(result.code, 0, `${args.join(" ")}\n${result.err}`);
    }
    const before = tree(dir);
    const browsed = await report(dir);
    assert.deepEqual(tree(dir), before);
    const row = (name: string): PackRow => packOf(browsed, name);
    assert.equal(row("official/discover").state, "installed");
    assert.deepEqual(row("official/discover").installed?.via, "official/core");
    assert.equal(row("official/discover").commands, undefined);
    assert.equal(row("official/grilling").state, "forked");
    assert.equal(row("official/grilling").fork, "grilling");
    assert.equal(row("official/kickoff").state, "declined");
    assert.deepEqual(row("official/kickoff").declinedIn, ["official/core"]);
    assert.equal(row("official/tdd").state, "not-installed");
    // With a keelson file, the command adds the pack only.
    assert.deepEqual(row("official/tdd").commands, [
      "keelson add official/tdd",
    ]);
  });

  it("reads a local folder from disk, marks its packs unverified, and names a git source that it does not read", async (t) => {
    const repo = await installed(["dev/example-pack"]);
    write(join(repo, ".."), "catalog/catalog.json", localIndex());
    const config = JSON.parse(
      readFileSync(join(repo, CONFIG_PATH), "utf8"),
    ) as { sources: Record<string, string> };
    config.sources.acme = "https://git.example.com/acme/packs.git";
    write(repo, CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
    const text = await run(repo, ["browse"]);
    assert.equal(text.code, 0, text.err);
    t.assert.snapshot(text.out);
    const browsed = await report(repo);
    const example = packOf(browsed, "dev/example-pack");
    assert.equal(example.state, "installed");
    assert.equal(example.installed?.via, null);
    assert.equal(example.unverified, true);
    assert.equal(example.source.kind, "local");
    // Outside skills come from the official index only.
    assert.deepEqual(browsed.listed, []);
    assert.deepEqual(browsed.withoutIndex, [
      {
        source: {
          name: "acme",
          location: "https://git.example.com/acme/packs.git",
          kind: "git",
        },
        reason: "not-read",
      },
    ]);
  });

  it("names a local folder without an index", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    const browsed = await report(repo);
    assert.deepEqual(browsed.packs, []);
    assert.deepEqual(
      browsed.withoutIndex.map((entry) => [entry.source.name, entry.reason]),
      [["dev", "no-index"]],
    );
  });

  it("goes on without a source it cannot read, with an unreachable entry and exit 0", async () => {
    const repo = setup({
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { official: OFFICIAL, dev: "../catalog" } }, null, 2)}\n`,
    });
    write(join(repo, ".."), "catalog/catalog.json", localIndex());
    const browsed = await report(repo, [], { served: "offline" });
    assert.deepEqual(
      browsed.unreachable.map((entry) => entry.source),
      ["official"],
    );
    assert.ok(browsed.packs.length > 0);
    const text = await run(repo, ["browse"], { served: "offline" });
    assert.equal(text.code, 0, text.err);
    assert.match(text.out, /goes on without official/);
  });

  it("exits 1 when no source it reads can be read", async () => {
    const repo = setup({
      [CONFIG_PATH]: `${JSON.stringify({ schema: 1, agents: [], sources: { gone: "../nowhere" } }, null, 2)}\n`,
    });
    const result = await run(repo, ["browse", "--json"]);
    assert.equal(result.code, 1);
    assert.equal(result.out, "");
  });
});

describe("keelson browse: untrusted text", () => {
  const ESC = "\u001b";
  const hostile = `${ESC}[31mRed${ESC}[0m ${ESC}]8;;https://evil.example${ESC}\\link${ESC}]8;;${ESC}\\ \u202eevil\u202c\u2066x\u2069\u200f\u0007 done`;

  it("removes escape sequences, control and bidirectional characters, and caps lengths", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    const catalog = join(repo, "..", "catalog");
    write(
      catalog,
      "catalog.json",
      localIndex({
        categories: {
          writing: hostile,
          tooling: "x".repeat(1000),
        },
      }),
    );
    const manifest = JSON.parse(
      readFileSync(join(catalog, "packs/example-pack/pack.json"), "utf8"),
    ) as Record<string, unknown>;
    write(
      catalog,
      "packs/example-pack/pack.json",
      `${JSON.stringify({ ...manifest, description: hostile }, null, 2)}\n`,
    );
    const result = await run(repo, ["browse"]);
    assert.equal(result.code, 0, result.err);
    for (const output of [
      result.out,
      (await run(repo, ["browse", "--json"])).out,
    ]) {
      assert.equal(hasUnsafe(output), false);
    }
    const browsed = await report(repo);
    const example = packOf(browsed, "dev/example-pack");
    assert.equal(example.description, "Red link evilx done");
    const tooling = browsed.categories.find((c) => c.name === "tooling");
    assert.ok((tooling?.description.length ?? 0) <= 300);
  });

  it("leaves out a pack or term that is not valid, or has no entry, with a note for each", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    const catalog = join(repo, "..", "catalog");
    write(
      catalog,
      "catalog.json",
      localIndex({
        categories: { writing: "Copy", "Not A Name": "Bad" },
        packs: {
          "example-pack": { category: "nowhere", roles: ["writer"] },
          "adapted-pack": { category: "writing", roles: ["writer"] },
        },
      }),
    );
    write(catalog, "packs/helper-pack/pack.json", "{ broken");
    const browsed = await report(repo);
    assert.deepEqual(names(browsed.packs), ["dev/adapted-pack"]);
    assert.deepEqual(names(browsed.categories), ["writing"]);
    // The term, the example-pack entry, example-pack without an entry, and
    // helper-pack's manifest.
    assert.equal(browsed.notes.length, 4);
  });

  it("counts an index of another format as a source it cannot read", async () => {
    const repo = setup({ [CONFIG_PATH]: devConfig });
    write(join(repo, ".."), "catalog/catalog.json", '{ "schema": 2 }\n');
    const result = await run(repo, ["browse", "--json"]);
    assert.equal(result.code, 1);
    assert.equal(result.out, "");
  });

  it("leaves out an outside skill whose URL, commit or licence fails its pattern, with a note", async () => {
    const index = JSON.parse(
      readFileSync(join(CATALOG, "catalog.json"), "utf8"),
    ) as { listed: Record<string, unknown>[] };
    const [good] = index.listed;
    index.listed = [
      { ...good, description: `Fine.${ESC}[2J` },
      { ...good, name: "bad-url", repository: `https://x.example/${ESC}[2J` },
      { ...good, name: "bad-commit", commit: "HEAD" },
      { ...good, name: "bad-license", license: "MIT\u202e" },
    ];
    const hostileCatalog = fixtureRepository(CATALOG);
    hostileCatalog
      .write({ "catalog.json": `${JSON.stringify(index, null, 2)}\n` })
      .commit("Hostile index");
    hostileCatalog.publish();
    const browsed = await report(folder(), [], { served: hostileCatalog });
    assert.deepEqual(names(browsed.listed), ["example-skill"]);
    assert.equal(browsed.listed[0]?.description, "Fine.");
    assert.equal(browsed.notes.length, 3);
    assert.ok(browsed.notes.some((note) => note.includes("bad-url")));
  });
});
