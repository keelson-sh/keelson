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
import { CommandError, type Command } from "../src/cli/command.ts";
import { main } from "../src/cli/main.ts";
import { loadForWriting, loadKeelsonFiles } from "../src/cli/repository.ts";
import { CLI_VERSION, CLI_WRITTEN_BY } from "../src/cli/version.ts";
import { CONFIG_PATH, LOCKFILE_PATH } from "../src/formats/keelson-files.ts";
import { WRITTEN_BY } from "../src/formats/primitives.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function repo(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-repository-"));
  temps.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const config = '{ "schema": 1, "agents": [], "sources": {} }\n';
const lock = (writtenBy: string): string =>
  JSON.stringify({
    schema: 1,
    writtenBy,
    agentTable: "2026-12-15",
    packs: {},
  });

describe("the CLI's version", () => {
  it("is package.json's version, written as keelson <version>", () => {
    const pkg = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8"),
    ) as { version: string };
    assert.equal(CLI_VERSION, pkg.version);
    assert.equal(CLI_WRITTEN_BY, `keelson ${pkg.version}`);
    assert.match(CLI_WRITTEN_BY, WRITTEN_BY);
  });
});

describe("loading keelson's files", () => {
  it("gives undefined for a missing file", () => {
    assert.deepEqual(loadKeelsonFiles(repo()), {
      config: undefined,
      lockfile: undefined,
    });
  });

  it("gives the values of valid files", () => {
    const files = loadKeelsonFiles(
      repo({ [CONFIG_PATH]: config, [LOCKFILE_PATH]: lock("keelson 1.0.0") }),
    );
    assert.deepEqual(files.config?.agents, []);
    assert.equal(files.lockfile?.writtenBy, "keelson 1.0.0");
  });

  for (const [name, path, text, rule] of [
    ["a malformed keelson file", CONFIG_PATH, "{ nope", "json-syntax"],
    ["a lockfile that fails its schema", LOCKFILE_PATH, "{}", "lock-field"],
  ] as const) {
    it(`stops with an error naming the file for ${name}`, async (t) => {
      const dir = repo({ [path]: text });
      assert.throws(
        () => loadKeelsonFiles(dir),
        (error) =>
          error instanceof CommandError &&
          error.message.includes(path) &&
          error.details.some((line) => line.includes(rule)),
      );
      // Through the CLI: exit 1 and a message, not a crash.
      const reader: Command = {
        name: "read",
        args: "",
        summary: "Reads keelson's files.",
        run: () => {
          loadKeelsonFiles(dir);
          return 0;
        },
      };
      let err = "";
      const code = await main(
        ["read"],
        {
          out: () => undefined,
          err: (s) => (err += s),
          terminal: false,
          env: {},
          cwd: dir,
          ask: () => Promise.resolve(false),
          prompt: () => Promise.resolve(""),
          select: () => Promise.resolve(""),
          multiselect: () => Promise.resolve([]),
        },
        undefined,
        [reader],
      );
      assert.equal(code, 1);
      t.assert.snapshot(err);
    });
  }
});

describe("loading keelson's files for writing", () => {
  it("refuses a lockfile written by a newer keelson and says to upgrade", () => {
    const dir = repo({ [LOCKFILE_PATH]: lock("keelson 1.4.0") });
    assert.throws(
      () => loadForWriting(dir, "1.3.9"),
      (error) => error instanceof CommandError && /upgrade/i.test(error.fix),
    );
  });

  it("compares by version precedence, not as text", () => {
    const dir = repo({ [LOCKFILE_PATH]: lock("keelson 1.10.0") });
    assert.throws(() => loadForWriting(dir, "1.9.0"), CommandError);
    assert.doesNotThrow(() => loadForWriting(dir, "1.10.0"));
    assert.doesNotThrow(() => loadForWriting(dir, "1.11.0-beta.1"));
  });

  it("accepts a lockfile from the same or an older keelson, or none", () => {
    assert.equal(loadForWriting(repo(), "1.0.0").lockfile, undefined);
    const dir = repo({ [LOCKFILE_PATH]: lock("keelson 1.0.0-beta.1") });
    assert.equal(
      loadForWriting(dir, "1.0.0").lockfile?.writtenBy,
      "keelson 1.0.0-beta.1",
    );
  });

  it("does not stop a reading command on a newer lockfile", () => {
    const dir = repo({ [LOCKFILE_PATH]: lock("keelson 99.0.0") });
    assert.equal(loadKeelsonFiles(dir).lockfile?.writtenBy, "keelson 99.0.0");
  });
});
