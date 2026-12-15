// `keelson add` from git sources: the version it picks, what it
// records, the moved-tag check, and the failures that
// write nothing. Each source is a local bare repository that the keelson
// file names by an https URL.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";
import {
  FIXTURE_SOURCE,
  fixtureRepository,
  servedEnv,
  sourceRepository,
  type SourceRepository,
} from "./git-helpers.ts";
import { run, setup, tempDir, text, tree } from "./repo-helpers.ts";

const URL = "https://git.example.com/acme/packs.git";
const OFFICIAL_URL = "https://github.com/keelson-sh/keelson-catalog";
const config = `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL } }, null, 2)}\n`;
/** The keelson file naming acme and the official catalog. */
const bothConfig = `${JSON.stringify({ schema: 1, agents: [], sources: { acme: URL, official: OFFICIAL_URL } }, null, 2)}\n`;

/** A repository whose keelson file names `repository` as acme, and the env that serves it. */
function consumer(
  repository: SourceRepository | string,
  files: Record<string, string> = {},
): { repo: string; env: Record<string, string> } {
  return {
    repo: setup({ [CONFIG_PATH]: config, ...files }),
    env: servedEnv({ [URL]: repository }),
  };
}

/**
 * The files of a pack with one rule named after it, as a source holds them,
 * with `manifest` merged into its pack.json.
 */
function rulePack(
  name: string,
  manifest: Record<string, unknown> = {},
): Record<string, string> {
  const pack = {
    schema: 1,
    name,
    version: "1.0.0",
    description: `A rule for ${name}.`,
    license: "MIT",
    rules: [`rules/${name}.md`],
    ...manifest,
  };
  return {
    [`packs/${name}/pack.json`]: `${JSON.stringify(pack, null, 2)}\n`,
    [`packs/${name}/rules/${name}.md`]: `---\ndescription: Notes about ${name}. Read before editing ${name} files.\napplies-to: ["**/${name}/**"]\n---\n\nKeep ${name} notes short.\n`,
  };
}

/** A source holding `files`, committed, with each pack tagged at the version its manifest names. */
function released(files: Readonly<Record<string, string>>): SourceRepository {
  const repository = sourceRepository().write(files);
  repository.commit();
  for (const [path, content] of Object.entries(files)) {
    const match = /^packs\/([^/]+)\/pack\.json$/.exec(path);
    if (match === null) continue;
    const { version } = JSON.parse(content) as { version: string };
    repository.tag(match[1] as string, version);
  }
  return repository.publish();
}

/** A repository naming acme and the official catalog, and the env that serves both. */
function consumerOfBoth(
  acme: SourceRepository,
  official: SourceRepository,
): { repo: string; env: Record<string, string> } {
  return {
    repo: setup({ [CONFIG_PATH]: bothConfig }),
    env: servedEnv({ [URL]: acme, [OFFICIAL_URL]: official }),
  };
}

function lockfileOf(repo: string): Lockfile {
  return JSON.parse(text(repo, LOCKFILE_PATH)) as Lockfile;
}

/** example-pack's manifest at `version`. */
function manifestAt(version: string): string {
  const manifest = JSON.parse(
    readFileSync(join(FIXTURE_SOURCE, "packs/example-pack/pack.json"), "utf8"),
  ) as Record<string, unknown>;
  return `${JSON.stringify({ ...manifest, version }, null, 2)}\n`;
}

/** A source holding example-pack, committed and tagged at each version in turn. */
function releasedAt(...versions: string[]): SourceRepository {
  const repository = sourceRepository().copy(
    join(FIXTURE_SOURCE, "packs/example-pack"),
    "packs/example-pack",
  );
  for (const version of versions) {
    repository.write({ "packs/example-pack/pack.json": manifestAt(version) });
    repository.commit(`Release ${version}`);
    repository.tag("example-pack", version);
  }
  return repository.publish();
}

describe("keelson add from a git source", () => {
  it("installs the pack at its tag, recording the tag's commit and the pack hash, and verify passes", async () => {
    const repository = fixtureRepository();
    const { repo, env } = consumer(repository);
    const result = await run(repo, ["add", "--yes", "acme/example-pack"], {
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    const locked = lockfileOf(repo).packs["acme/example-pack"];
    assert.equal(locked?.version, "1.0.0");
    assert.equal(
      locked.commit,
      repository.commitOf("keelson/example-pack/v1.0.0"),
    );
    assert.match(locked.hash, /^[0-9a-f]{64}$/);
    assert.deepEqual(
      readFileSync(join(repo, ".agents/rules/example-rule.md")),
      readFileSync(
        join(FIXTURE_SOURCE, "packs/example-pack/rules/example-rule.md"),
      ),
    );
    const verify = await run(repo, ["verify"]);
    assert.equal(verify.code, 0, verify.out + verify.err);
  });

  it("installs the newest version that is not a pre-release, of any major", async () => {
    const { repo, env } = consumer(
      releasedAt("1.0.0", "2.0.0", "1.1.0", "3.0.0-rc.1"),
    );
    const result = await run(repo, ["add", "--yes", "acme/example-pack"], {
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
    assert.equal(lockfileOf(repo).packs["acme/example-pack"]?.version, "2.0.0");
  });

  describe("at a named version", () => {
    for (const version of ["1.0.0", "2.0.0-rc.1"]) {
      it(`installs ${version} and pins it`, async () => {
        const { repo, env } = consumer(
          releasedAt("1.0.0", "1.1.0", "2.0.0-rc.1"),
        );
        const result = await run(
          repo,
          ["add", "--yes", `acme/example-pack@${version}`],
          { io: { env } },
        );
        assert.equal(result.code, 0, result.err);
        assert.equal(
          lockfileOf(repo).packs["acme/example-pack"]?.version,
          version,
        );
        const written = JSON.parse(text(repo, CONFIG_PATH)) as {
          packs: string[];
          pinned: Record<string, string>;
        };
        assert.deepEqual(written.packs, ["acme/example-pack"]);
        assert.deepEqual(written.pinned, { "acme/example-pack": version });
      });
    }
  });

  describe("with required packs", () => {
    it("installs a same-source and an official required pack, records them, and verify passes", async (t) => {
      const { repo, env } = consumerOfBoth(
        released({
          ...rulePack("notes", { requires: ["drafts", "official/guard"] }),
          ...rulePack("drafts"),
        }),
        released(rulePack("guard")),
      );
      const result = await run(repo, ["add", "--yes", "acme/notes"], {
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      t.assert.snapshot(result.out);
      const { packs } = lockfileOf(repo);
      assert.deepEqual(Object.keys(packs).sort(), [
        "acme/drafts",
        "acme/notes",
        "official/guard",
      ]);
      assert.deepEqual(packs["acme/notes"]?.requires, [
        "acme/drafts",
        "official/guard",
      ]);
      assert.equal(
        Object.hasOwn(packs["acme/drafts"] ?? {}, "requires"),
        false,
      );
      const written = JSON.parse(text(repo, CONFIG_PATH)) as {
        packs: string[];
      };
      assert.deepEqual(written.packs, [
        "acme/notes",
        "acme/drafts",
        "official/guard",
      ]);
      const verify = await run(repo, ["verify"]);
      assert.equal(verify.code, 0, verify.out + verify.err);
    });

    it("installs required packs transitively, a bare name in the official catalog meaning official", async () => {
      const { repo, env } = consumerOfBoth(
        released({
          ...rulePack("notes", { requires: ["drafts"] }),
          ...rulePack("drafts", { requires: ["official/guard"] }),
        }),
        released({
          ...rulePack("guard", { requires: ["base"] }),
          ...rulePack("base"),
        }),
      );
      const result = await run(repo, ["add", "--yes", "acme/notes"], {
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      const { packs } = lockfileOf(repo);
      assert.deepEqual(
        Object.fromEntries(
          Object.entries(packs).map(([name, locked]) => [
            name,
            locked.requires ?? [],
          ]),
        ),
        {
          "acme/drafts": ["official/guard"],
          "acme/notes": ["acme/drafts"],
          "official/base": [],
          "official/guard": ["official/base"],
        },
      );
    });

    it("leaves a required pack that is installed at its version", async () => {
      const repository = released(rulePack("drafts"));
      const { repo, env } = consumer(repository);
      const first = await run(repo, ["add", "--yes", "acme/drafts"], {
        io: { env },
      });
      assert.equal(first.code, 0, first.err);
      repository.write({
        ...rulePack("drafts", { version: "1.1.0" }),
        ...rulePack("notes", { requires: ["drafts"] }),
      });
      repository.commit();
      repository.tag("drafts", "1.1.0").tag("notes", "1.0.0").publish();
      const result = await run(repo, ["add", "--yes", "acme/notes"], {
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      const { packs } = lockfileOf(repo);
      assert.equal(packs["acme/drafts"]?.version, "1.0.0");
      assert.deepEqual(packs["acme/notes"]?.requires, ["acme/drafts"]);
    });
  });

  describe("with suggested packs", () => {
    it("installs an accepted suggestion with its required packs, and offers no suggestion of its own", async () => {
      const { repo, env } = consumer(
        released({
          ...rulePack("notes", { suggests: ["drafts"] }),
          ...rulePack("drafts", { requires: ["base"], suggests: ["extra"] }),
          ...rulePack("base"),
          ...rulePack("extra"),
        }),
      );
      const result = await run(repo, ["add", "acme/notes"], {
        answers: [true, true],
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Install acme/drafts too, which acme/notes suggests?",
        "Apply this plan?",
      ]);
      assert.deepEqual(Object.keys(lockfileOf(repo).packs).sort(), [
        "acme/base",
        "acme/drafts",
        "acme/notes",
      ]);
      const written = JSON.parse(text(repo, CONFIG_PATH)) as {
        packs: string[];
      };
      assert.deepEqual(written.packs, [
        "acme/notes",
        "acme/drafts",
        "acme/base",
      ]);
    });

    it("offers the suggestions of required packs too, once each", async () => {
      const { repo, env } = consumer(
        released({
          ...rulePack("notes", { requires: ["drafts"], suggests: ["extra"] }),
          ...rulePack("drafts", { suggests: ["extra", "notes"] }),
          ...rulePack("extra"),
        }),
      );
      const result = await run(repo, ["add", "acme/notes"], {
        answers: [false, true],
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, [
        "Install acme/extra too, which acme/notes suggests?",
        "Apply this plan?",
      ]);
    });

    it("lists an official suggestion while the keelson file has no official source, without asking", async (t) => {
      const { repo, env } = consumer(
        released(rulePack("notes", { suggests: ["official/guard"] })),
      );
      const result = await run(repo, ["add", "acme/notes"], {
        answers: [true],
        io: { env },
      });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(result.questions, ["Apply this plan?"]);
      t.assert.snapshot(result.out);
    });
  });

  it("reads packs under the root keelson-source.json names", async () => {
    const repository = sourceRepository()
      .copy(FIXTURE_SOURCE, "agents")
      .write({ "keelson-source.json": '{ "schema": 1, "root": "agents" }\n' });
    repository.commit();
    repository.tag("example-pack", "1.0.0").publish();
    const { repo, env } = consumer(repository);
    const result = await run(repo, ["add", "--yes", "acme/example-pack"], {
      io: { env },
    });
    assert.equal(result.code, 0, result.err);
  });

  describe("refuses, exits 1 and writes nothing for", () => {
    /** Runs add with `env` and checks that it failed and changed nothing. */
    async function refused(
      repo: string,
      env: Record<string, string>,
      name = "acme/example-pack",
    ): Promise<string> {
      const before = tree(repo);
      const result = await run(repo, ["add", "--yes", name], { io: { env } });
      assert.equal(result.code, 1, result.out);
      assert.equal(result.out, "");
      assert.deepEqual(tree(repo), before);
      return result.err;
    }

    it("a pack with only pre-release versions, saying to name a version", async (t) => {
      const { repo, env } = consumer(releasedAt("1.0.0-beta.1", "1.0.0-rc.1"));
      t.assert.snapshot(await refused(repo, env));
    });

    it("a version the source does not have, naming those it has", async (t) => {
      const { repo, env } = consumer(
        releasedAt("1.0.0", "1.1.0", "2.0.0-rc.1"),
      );
      t.assert.snapshot(await refused(repo, env, "acme/example-pack@9.9.9"));
    });

    it("a version of a pack that is installed", async (t) => {
      const { repo, env } = consumer(releasedAt("1.0.0", "1.1.0"));
      const first = await run(repo, ["add", "--yes", "acme/example-pack"], {
        io: { env },
      });
      assert.equal(first.code, 0, first.err);
      t.assert.snapshot(await refused(repo, env, "acme/example-pack@1.0.0"));
    });

    describe("a required pack that cannot be installed:", () => {
      it("an official pack while the keelson file has no official source", async (t) => {
        const { repo, env } = consumer(
          released(rulePack("notes", { requires: ["official/guard"] })),
        );
        t.assert.snapshot(await refused(repo, env, "acme/notes"));
      });

      it("one that fails validation", async (t) => {
        const { repo, env } = consumer(
          released({
            ...rulePack("notes", { requires: ["drafts"] }),
            ...rulePack("drafts"),
            "packs/drafts/rules/drafts.md": "No frontmatter.\n",
          }),
        );
        t.assert.snapshot(await refused(repo, env, "acme/notes"));
      });

      it("one with hooks, checks or MCP entries from a git source that is not official", async (t) => {
        const repository = sourceRepository()
          .copy(join(FIXTURE_SOURCE, "packs/helper-pack"), "packs/helper-pack")
          .write(rulePack("notes", { requires: ["helper-pack"] }));
        repository.commit();
        repository.tag("helper-pack", "2.1.0").tag("notes", "1.0.0").publish();
        const { repo, env } = consumer(repository);
        t.assert.snapshot(await refused(repo, env, "acme/notes"));
      });

      it("one whose rule name another pack in the plan uses", async (t) => {
        const notes = rulePack("notes", { requires: ["drafts"] });
        const drafts = rulePack("drafts", { rules: ["rules/notes.md"] });
        delete drafts["packs/drafts/rules/drafts.md"];
        drafts["packs/drafts/rules/notes.md"] = notes[
          "packs/notes/rules/notes.md"
        ] as string;
        const { repo, env } = consumer(released({ ...notes, ...drafts }));
        t.assert.snapshot(await refused(repo, env, "acme/notes"));
      });

      it("one with scripts, which --yes gives no consent to", async () => {
        const adapted = JSON.parse(
          readFileSync(
            join(FIXTURE_SOURCE, "packs/adapted-pack/pack.json"),
            "utf8",
          ),
        ) as Record<string, unknown>;
        delete adapted.requires;
        const repository = sourceRepository()
          .copy(
            join(FIXTURE_SOURCE, "packs/adapted-pack"),
            "packs/adapted-pack",
          )
          .write({
            "packs/adapted-pack/pack.json": `${JSON.stringify(adapted, null, 2)}\n`,
            ...rulePack("notes", { requires: ["adapted-pack"] }),
          });
        repository.commit();
        repository.tag("adapted-pack", "0.3.0").tag("notes", "1.0.0");
        const { repo, env } = consumer(repository.publish());
        const before = tree(repo);
        const result = await run(repo, ["add", "--yes", "acme/notes"], {
          io: { env },
        });
        assert.equal(result.code, 1, result.err);
        assert.match(
          result.err,
          /Missing consent: the scripts of acme\/adapted-pack/,
        );
        assert.deepEqual(tree(repo), before);
      });
    });

    it("a manifest whose version is not the tag's, naming both", async (t) => {
      const repository = releasedAt("1.0.0");
      repository.tag("example-pack", "1.1.0").publish();
      const { repo, env } = consumer(repository);
      const err = await refused(repo, env);
      assert.match(err, /1\.1\.0/);
      assert.match(err, /1\.0\.0/);
      t.assert.snapshot(err);
    });

    it("a manifest that cannot be read at its tag", async (t) => {
      const repository = releasedAt("1.0.0");
      repository.write({ "packs/example-pack/pack.json": "{ not json\n" });
      repository.commit();
      repository.tag("example-pack", "1.1.0").publish();
      const { repo, env } = consumer(repository);
      t.assert.snapshot(await refused(repo, env));
    });

    it("a source that cannot be reached", async (t) => {
      const { repo, env } = consumer(join(tempDir(), "missing.git"));
      const err = await refused(repo, env);
      t.assert.snapshot(err.split("\n")[0]);
    });

    it("a machine without git", async (t) => {
      const { repo } = consumer("unused");
      t.assert.snapshot(await refused(repo, { PATH: tempDir() }));
    });

    it("a locked version whose tag moved, showing both commits", async (t) => {
      const repository = fixtureRepository();
      const { repo, env } = consumer(repository);
      const first = await run(repo, ["add", "--yes", "acme/example-pack"], {
        io: { env },
      });
      assert.equal(first.code, 0, first.err);
      const locked = repository.commitOf("keelson/example-pack/v1.0.0");
      repository.write({ "packs/example-pack/README.md": "Moved.\n" });
      const moved = repository.commit("Move the tag");
      repository.tag("example-pack", "1.0.0").publish();
      for (const name of ["acme/example-pack", "acme/adapted-pack"]) {
        const err = await refused(repo, env, name);
        assert.ok(err.includes(locked) && err.includes(moved), err);
        t.assert.snapshot(
          err.replaceAll(locked, "<locked>").replaceAll(moved, "<moved>"),
        );
      }
    });
  });
});
