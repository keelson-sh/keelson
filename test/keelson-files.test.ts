import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { KeelsonConfig } from "../src/formats/config.ts";
import {
  CONFIG_PATH,
  LOCKFILE_PATH,
  readConfig,
  readLockfile,
  renderConfig,
  renderLockfile,
} from "../src/formats/keelson-files.ts";
import type { Lockfile } from "../src/formats/lockfile.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const filesDir = join(root, "test/fixtures/files");
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

/** A temporary repository with the given files. */
function repo(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-files-"));
  temps.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const fixtureText = (path: string): string =>
  readFileSync(join(filesDir, path), "utf8");
const hash = (c: string): string => c.repeat(64);
const commit = (c: string): string => c.repeat(40);

describe("reading keelson's files", () => {
  it("reads the spec's example keelson file and lockfile", () => {
    const dir = repo({
      [CONFIG_PATH]: fixtureText("config/valid/spec-example.json"),
      [LOCKFILE_PATH]: fixtureText("lock/valid/spec-example.json"),
    });
    const config = readConfig(dir);
    const lock = readLockfile(dir);
    assert.equal(config.state, "valid");
    assert.equal(lock.state, "valid");
    assert.equal(config.path, ".agents/keelson/config.json");
    assert.equal(lock.path, ".agents/keelson/lock.json");
  });

  it("tells a missing file from an invalid one", () => {
    const dir = repo();
    assert.equal(readConfig(dir).state, "missing");
    assert.equal(readLockfile(dir).state, "missing");
  });

  it("throws a read error other than a missing file", () => {
    const dir = repo();
    mkdirSync(join(dir, CONFIG_PATH), { recursive: true });
    assert.throws(() => readConfig(dir), { code: "EISDIR" });
  });

  for (const [name, text, rule] of [
    ["malformed JSON", '{ "schema": 1,', "json-syntax"],
    ["a wrong schema", '{ "schema": 1, "sources": {} }', "config-field"],
  ] as const) {
    it(`reports ${name} in the keelson file as invalid, with the rule`, () => {
      const result = readConfig(repo({ [CONFIG_PATH]: text }));
      assert.equal(result.state, "invalid");
      assert.equal(result.path, CONFIG_PATH);
      assert.ok(
        result.issues.some((i) => i.rule === rule && i.severity === "error"),
      );
    });
  }

  it("reports a lockfile that fails its schema as invalid", () => {
    const result = readLockfile(
      repo({ [LOCKFILE_PATH]: '{ "schema": 1, "packs": {} }' }),
    );
    assert.equal(result.state, "invalid");
    assert.ok(result.issues.some((i) => i.rule === "lock-field"));
  });
});

describe("writing keelson's files", () => {
  it("writes the keelson file in the spec's field order with sorted map keys", () => {
    // Fields and keys deliberately out of order; arrays keep their order.
    const config = {
      pinned: { "official/tdd": "1.0.0", "acme/notes": "0.1.0" },
      packs: ["official/git-guard", "acme/notes"],
      bundles: { "official/web": {}, "acme/team": { declined: ["acme/b"] } },
      sources: {
        official: "https://github.com/keelson-sh/keelson-catalog",
        acme: "../acme",
      },
      agents: ["codex", "claude-code"],
      schema: 1,
    } as const satisfies KeelsonConfig;
    assert.equal(
      renderConfig(config),
      `{
  "schema": 1,
  "agents": [
    "codex",
    "claude-code"
  ],
  "sources": {
    "acme": "../acme",
    "official": "https://github.com/keelson-sh/keelson-catalog"
  },
  "bundles": {
    "acme/team": {
      "declined": [
        "acme/b"
      ]
    },
    "official/web": {}
  },
  "packs": [
    "official/git-guard",
    "acme/notes"
  ],
  "pinned": {
    "acme/notes": "0.1.0",
    "official/tdd": "1.0.0"
  }
}
`,
    );
  });

  it("writes the lockfile in the spec's field order with keys sorted by bytes", () => {
    // "10" and "9" are integer-like keys, which JavaScript objects would
    // otherwise order numerically; "B" sorts before "a" by bytes.
    const lock = {
      notInstalled: { aider: ["hooks"], "9": ["mcp"], "10": ["skills"] },
      adapters: { "b.md": hash("2"), "B.md": hash("1"), "a.md": hash("3") },
      forks: {
        tdd: {
          files: { "s/z.md": hash("8"), "s/y.md": hash("9") },
          checks: [{ description: "D.", script: "checks/c.mjs", id: "c" }],
          hash: hash("4"),
          commit: commit("c"),
          version: "1.1.0",
          from: "official/tdd",
        },
      },
      bundles: { "official/web": { commit: commit("7"), version: "1.3.0" } },
      packs: {
        "official/grilling": {
          consent: {
            scripts: { "s/b.mjs": hash("6"), "s/a.mjs": hash("5") },
            date: "2026-12-15",
          },
          files: { "z/SKILL.md": hash("8"), "a/SKILL.md": hash("9") },
          checks: [
            {
              description: "Every source file has a test file.",
              script: "checks/tests-exist.mjs",
              id: "tests-exist",
            },
          ],
          hooks: [
            {
              match: ["**/*.ts"],
              module: "hooks/lint-on-edit.mjs",
              event: "after-file-edit",
              id: "lint-on-edit",
            },
          ],
          requires: ["official/tdd", "official/git-guard"],
          via: "official/web",
          hash: hash("a"),
          commit: commit("9"),
          version: "1.2.0",
        },
        "acme/notes": {
          files: {},
          hash: hash("b"),
          commit: commit("d"),
          version: "0.4.0",
        },
      },
      agentTable: "2026-12-15",
      writtenBy: "keelson 1.4.0",
      schema: 1,
    } as const satisfies Lockfile;
    const text = renderLockfile(lock);
    assert.equal(
      text,
      `{
  "schema": 1,
  "writtenBy": "keelson 1.4.0",
  "agentTable": "2026-12-15",
  "packs": {
    "acme/notes": {
      "version": "0.4.0",
      "commit": "${commit("d")}",
      "hash": "${hash("b")}",
      "files": {}
    },
    "official/grilling": {
      "version": "1.2.0",
      "commit": "${commit("9")}",
      "hash": "${hash("a")}",
      "via": "official/web",
      "requires": [
        "official/tdd",
        "official/git-guard"
      ],
      "hooks": [
        {
          "id": "lint-on-edit",
          "event": "after-file-edit",
          "module": "hooks/lint-on-edit.mjs",
          "match": [
            "**/*.ts"
          ]
        }
      ],
      "checks": [
        {
          "id": "tests-exist",
          "script": "checks/tests-exist.mjs",
          "description": "Every source file has a test file."
        }
      ],
      "files": {
        "a/SKILL.md": "${hash("9")}",
        "z/SKILL.md": "${hash("8")}"
      },
      "consent": {
        "date": "2026-12-15",
        "scripts": {
          "s/a.mjs": "${hash("5")}",
          "s/b.mjs": "${hash("6")}"
        }
      }
    }
  },
  "bundles": {
    "official/web": {
      "version": "1.3.0",
      "commit": "${commit("7")}"
    }
  },
  "forks": {
    "tdd": {
      "from": "official/tdd",
      "version": "1.1.0",
      "commit": "${commit("c")}",
      "hash": "${hash("4")}",
      "checks": [
        {
          "id": "c",
          "script": "checks/c.mjs",
          "description": "D."
        }
      ],
      "files": {
        "s/y.md": "${hash("9")}",
        "s/z.md": "${hash("8")}"
      }
    }
  },
  "adapters": {
    "B.md": "${hash("1")}",
    "a.md": "${hash("3")}",
    "b.md": "${hash("2")}"
  },
  "notInstalled": {
    "10": [
      "skills"
    ],
    "9": [
      "mcp"
    ],
    "aider": [
      "hooks"
    ]
  }
}
`,
    );
  });

  it("round-trips the keelson file through disk", () => {
    const first = readConfig(
      repo({ [CONFIG_PATH]: fixtureText("config/valid/spec-example.json") }),
    );
    assert.equal(first.state, "valid");
    const text = renderConfig(first.value);
    const second = readConfig(repo({ [CONFIG_PATH]: text }));
    assert.equal(second.state, "valid");
    assert.deepEqual(second.value, first.value);
  });

  it("round-trips the lockfile through disk", () => {
    const first = readLockfile(
      repo({ [LOCKFILE_PATH]: fixtureText("lock/valid/spec-example.json") }),
    );
    assert.equal(first.state, "valid");
    const text = renderLockfile(first.value);
    const second = readLockfile(repo({ [LOCKFILE_PATH]: text }));
    assert.equal(second.state, "valid");
    assert.deepEqual(second.value, first.value);
  });
});
