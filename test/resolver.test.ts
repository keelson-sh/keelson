import assert from "node:assert/strict";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CommandError, type CommandIo } from "../src/cli/command.ts";
import { NO_COMMIT, localResolver } from "../src/cli/local-source.ts";
import {
  resolverFor,
  type Resolution,
  type ResolvedPack,
  type Resolver,
  type SourceRef,
} from "../src/cli/resolver.ts";
import { sourceKind } from "../src/formats/primitives.ts";
import { hashFiles } from "../src/hash/content-hash.ts";
import { fixtureRepository, servedEnv } from "./git-helpers.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixtureSource = join(root, "test/fixtures/source");
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-resolver-"));
  temps.push(dir);
  return dir;
}

/**
 * Resolves `name` with `resolver` at the one version the source lists for
 * it, or at 0.0.0 when it lists none.
 */
async function resolveHeld(
  resolver: Resolver,
  source: SourceRef,
  name: string,
): Promise<Resolution> {
  const listed = (await resolver.list(source)).versions.get(name);
  return resolver.resolve(source, name, listed?.[0]?.version ?? "0.0.0");
}

const fixtureRef = { name: "dev", location: "test/fixtures/source" };

/** Resolves `name` from the fixture source, named by a path relative to the repository root. */
async function resolveFixture(name: string): Promise<Resolution> {
  return resolveHeld(localResolver(root), fixtureRef, name);
}

function packOf(resolution: Resolution): ResolvedPack {
  assert.equal(resolution.kind, "pack");
  return (resolution as { pack: ResolvedPack }).pack;
}

function text(pack: ResolvedPack, path: string): string {
  const bytes = pack.files.get(path);
  assert.ok(bytes !== undefined, `${path} is in the file map`);
  return Buffer.from(bytes).toString("utf8");
}

describe("source kinds", () => {
  it("tells official, other git URLs and local folders apart", () => {
    assert.equal(
      sourceKind("git@github.com:keelson-sh/keelson-catalog.git"),
      "official",
    );
    assert.equal(
      sourceKind("https://github.com/keelson-sh/keelson-catalog"),
      "official",
    );
    assert.equal(sourceKind("https://github.com/acme/keelson-catalog"), "git");
    assert.equal(sourceKind("git@git.example.com:team/packs.git"), "git");
    assert.equal(sourceKind("../keelson-catalog"), "local");
    assert.equal(sourceKind("/srv/packs"), "local");
  });
});

describe("the local-folder resolver", () => {
  it("maps each installed file of a pack to its bytes, leaving out pack.json and README.md", async () => {
    const pack = packOf(await resolveFixture("example-pack"));
    assert.deepEqual(
      [...pack.files.keys()].sort(),
      [
        "rules/example-rule.md",
        "skills/example-skill/reference.md",
        "skills/example-skill/SKILL.md",
      ].sort(),
    );
    assert.equal(
      text(pack, "rules/example-rule.md"),
      readFileSync(
        join(fixtureSource, "packs/example-pack/rules/example-rule.md"),
        "utf8",
      ),
    );
  });

  it("includes hooks, checks and every file of a skill folder", async () => {
    const pack = packOf(await resolveFixture("helper-pack"));
    assert.deepEqual(
      [...pack.files.keys()].sort(),
      [
        "checks/has-readme.mjs",
        "hooks/warn-on-edit.mjs",
        "rules/helper-always.md",
        "skills/helper-skill/agents/openai.yaml",
        "skills/helper-skill/SKILL.md",
      ].sort(),
    );
  });

  it("includes the upstream license and notice files origin names", async () => {
    const pack = packOf(await resolveFixture("adapted-pack"));
    assert.deepEqual(
      [...pack.files.keys()].sort(),
      [
        "skills/review-code/scripts/count.py",
        "skills/review-code/SKILL.md",
        "skills/review-diff/SKILL.md",
        "UPSTREAM-LICENSE",
        "UPSTREAM-NOTICE",
      ].sort(),
    );
  });

  it("records the manifest's version, the all-zero commit and the hash of the file map", async () => {
    for (const name of ["example-pack", "helper-pack", "adapted-pack"]) {
      const pack = packOf(await resolveFixture(name));
      const manifest = JSON.parse(
        readFileSync(join(fixtureSource, "packs", name, "pack.json"), "utf8"),
      ) as { version: string };
      assert.equal(pack.manifest.name, name);
      assert.equal(pack.version, manifest.version);
      assert.equal(pack.commit, NO_COMMIT);
      assert.match(pack.commit, /^0{40}$/);
      assert.equal(
        pack.hash,
        hashFiles(
          [...pack.files].map(([path, content]) => ({ path, content })),
        ),
      );
    }
  });

  it("returns the validator's findings for the pack, with paths inside the source", async () => {
    const pack = packOf(await resolveFixture("example-pack"));
    assert.deepEqual(
      pack.findings.map((f) => [f.rule, f.severity, f.file]),
      [
        [
          "link-unchecked",
          "warning",
          "packs/example-pack/skills/example-skill/SKILL.md",
        ],
      ],
    );
  });

  it("reads a bundle's bundle.json, with the all-zero commit", async () => {
    const resolution = await resolveFixture("starter");
    assert.ok(resolution.kind === "bundle");
    assert.equal(resolution.bundle.bundle.name, "starter");
    assert.equal(resolution.bundle.version, "1.0.0");
    assert.equal(resolution.bundle.commit, NO_COMMIT);
    assert.deepEqual(resolution.bundle.bundle.packs, [
      "example-pack",
      "helper-pack",
    ]);
  });

  it("offers each pack and bundle at the one version the folder holds, with the all-zero commit", async () => {
    const listing = await localResolver(root).list(fixtureRef);
    assert.deepEqual(
      Object.fromEntries(listing.versions),
      Object.fromEntries(
        [
          ["adapted-pack", "0.3.0"],
          ["example-pack", "1.0.0"],
          ["helper-pack", "2.1.0"],
          ["starter", "1.0.0"],
        ].map(([name, version]) => [name, [{ version, commit: NO_COMMIT }]]),
      ),
    );
    assert.equal(listing.unreadable.size, 0);
  });

  it("says a version the folder does not hold is not found", async () => {
    assert.deepEqual(
      await localResolver(root).resolve(fixtureRef, "example-pack", "2.0.0"),
      { kind: "not-found" },
    );
  });

  it("says when the source has no such pack or bundle", async () => {
    assert.deepEqual(await resolveFixture("no-such-pack"), {
      kind: "not-found",
    });
  });

  describe("with a source built at run time", () => {
    const source = tempDir();
    cpSync(
      join(fixtureSource, "packs/example-pack"),
      join(source, "agents/packs/example-pack"),
      { recursive: true },
    );
    cpSync(
      join(root, "test/fixtures/invalid/secret"),
      join(source, "agents/packs/secret"),
      { recursive: true },
    );
    cpSync(
      join(root, "test/fixtures/invalid/manifest-field"),
      join(source, "agents/packs/manifest-field"),
      { recursive: true },
    );
    writeFileSync(
      join(source, "keelson-source.json"),
      '{ "schema": 1, "root": "agents" }\n',
    );
    mkdirSync(join(source, "agents/bundles/broken"), { recursive: true });
    const pack = join(source, "agents/packs/example-pack");
    writeFileSync(join(pack, "NOTICE.md"), "Notice.\n");
    const crlf = "# Example rule\r\n\r\nWrite tests first.\r\n";
    writeFileSync(join(pack, "rules/example-rule.md"), crlf);
    const resolver = localResolver(root);
    const ref = { name: "dev", location: relative(root, source) };

    it("reads packs under the root keelson-source.json names, leaving out NOTICE.md", async () => {
      const resolved = packOf(await resolveHeld(resolver, ref, "example-pack"));
      assert.equal(resolved.files.has("NOTICE.md"), false);
      assert.equal(resolved.files.has("rules/example-rule.md"), true);
    });

    it("keeps a file's bytes exactly, CR bytes included", async () => {
      const resolved = packOf(await resolveHeld(resolver, ref, "example-pack"));
      assert.deepEqual(
        resolved.files.get("rules/example-rule.md"),
        Buffer.from(crlf, "utf8"),
      );
    });

    it("returns a pack with an error with its findings, for the caller to decide", async () => {
      const resolved = packOf(await resolveHeld(resolver, ref, "secret"));
      assert.ok(
        resolved.findings.some(
          (f) => f.rule === "secret" && f.severity === "error",
        ),
      );
    });

    it("says a pack whose manifest cannot be read is invalid, with the findings", async () => {
      const resolution = await resolveHeld(resolver, ref, "manifest-field");
      assert.ok(resolution.kind === "invalid");
      assert.deepEqual(
        resolution.findings.map((f) => f.rule),
        ["manifest-field"],
      );
    });

    it("lists a pack whose manifest cannot be read as unreadable, by folder name, with the findings", async () => {
      const listing = await resolver.list(ref);
      assert.equal(listing.versions.has("manifest-field"), false);
      assert.deepEqual(
        listing.unreadable.get("manifest-field")?.map((f) => f.rule),
        ["manifest-field"],
      );
    });

    it("says a bundle whose bundle.json cannot be read is invalid, and lists it as unreadable", async () => {
      writeFileSync(
        join(source, "agents/bundles/broken/bundle.json"),
        '{ "schema": 1, "name": "broken" }\n',
      );
      const resolution = await resolveHeld(resolver, ref, "broken");
      assert.ok(resolution.kind === "invalid");
      assert.ok(resolution.findings.every((f) => f.rule === "bundle-field"));
      assert.ok((await resolver.list(ref)).unreadable.has("broken"));
    });
  });

  it("refuses a folder that is not a source", async () => {
    const empty = tempDir();
    mkdirSync(join(empty, "docs"));
    await assert.rejects(
      localResolver(root).list({ name: "dev", location: empty }),
      CommandError,
    );
  });
});

describe("choosing a resolver", () => {
  const io: CommandIo = {
    out: () => undefined,
    err: () => undefined,
    terminal: false,
    env: {},
    cwd: root,
    ask: () => Promise.resolve(false),
    prompt: () => Promise.resolve(""),
    select: () => Promise.resolve(""),
    multiselect: () => Promise.resolve([]),
  };

  it("reads a local folder source with the local-folder resolver", async () => {
    const resolution = await resolveHeld(
      resolverFor(fixtureRef, io),
      fixtureRef,
      "starter",
    );
    assert.equal(resolution.kind, "bundle");
  });

  it("reads a git URL source, official or not, with git in the command's environment", async () => {
    const repository = fixtureRepository();
    const sources = [
      { name: "acme", location: "https://git.example.com/acme/packs.git" },
      {
        name: "official",
        location: "https://github.com/keelson-sh/keelson-catalog",
      },
    ];
    const env = servedEnv(
      Object.fromEntries(sources.map(({ location }) => [location, repository])),
    );
    for (const source of sources) {
      const resolver = resolverFor(source, { ...io, env });
      const pack = packOf(await resolveHeld(resolver, source, "helper-pack"));
      assert.equal(pack.version, "2.1.0");
      assert.equal(pack.commit, repository.commitOf("HEAD"));
    }
  });
});
