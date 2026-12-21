import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { validatePath, type ValidationResult } from "../src/validator/index.ts";
import { RULES, RULES_BY_ID } from "../src/validator/rules.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const sourceDir = join(root, "test/fixtures/source");
const invalidDir = join(root, "test/fixtures/invalid");

/**
 * The CLI version validation runs for: fixed, so that min-keelson messages
 * do not change with keelson's own version.
 */
const CLI = "1.0.0";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-validator-"));
  temps.push(dir);
  return dir;
}

/** A copy of an invalid-fixture pack that is otherwise clean. */
function minimalPack(): string {
  const dir = temp();
  writeFileSync(
    join(dir, "pack.json"),
    JSON.stringify({
      schema: 1,
      name: "built-pack",
      version: "1.0.0",
      description: "A pack built by the test.",
      license: "MIT",
      skills: [{ name: "example-skill", invocation: "auto" }],
    }),
  );
  cpSync(join(invalidDir, "unlisted-file/skills"), join(dir, "skills"), {
    recursive: true,
  });
  return dir;
}

function rules(result: ValidationResult): string[] {
  return [
    ...new Set(result.findings.map((f) => `${f.rule}:${f.severity}`)),
  ].sort();
}

/** Rules whose failing case is built at test time instead of committed. */
const BUILT_AT_TEST_TIME = new Set(["symlink", "file-size", "pack-size"]);

/**
 * The version rules compare a source with its tags, so their failing cases
 * are built in git repositories: test/release.test.ts for the rules release
 * checks, and the resolver's tests for version-tag-mismatch, which is
 * checked when a tag is fetched (ADR 0048).
 */
const IN_GIT_REPOSITORIES = new Set(
  RULES.filter((r) => r.group === "versions").map((r) => r.id),
);

const invalidFixtures = readdirSync(invalidDir).sort();

describe("the fixture source", () => {
  it("passes every rule, with one exemption applied", () => {
    const result = validatePath(sourceDir, CLI);
    assert.deepEqual(result.findings, []);
    assert.equal(result.kind, "source");
    assert.equal(result.exemptions, 1);
    assert.deepEqual(
      result.packs.map((p) => [p.name, p.path, p.passiveTokens]),
      [
        ["adapted-pack", "packs/adapted-pack", 48],
        ["example-pack", "packs/example-pack", 20],
        ["helper-pack", "packs/helper-pack", 26],
      ],
    );
  });

  it("passes with --strict, since its overlap is acknowledged", () => {
    assert.deepEqual(
      validatePath(sourceDir, CLI, { strict: true }).findings,
      [],
    );
  });

  it("reports a cross-pack link as unchecked when a pack is validated alone", () => {
    const result = validatePath(join(sourceDir, "packs/example-pack"), CLI);
    assert.equal(result.kind, "pack");
    assert.deepEqual(rules(result), ["link-unchecked:warning"]);
    assert.equal(
      validatePath(join(sourceDir, "packs/helper-pack"), CLI).findings.length,
      0,
    );
    assert.equal(
      validatePath(join(sourceDir, "packs/adapted-pack"), CLI).findings.length,
      0,
    );
  });

  it("still passes when checked out with CRLF line endings", () => {
    const dir = temp();
    cpSync(sourceDir, dir, { recursive: true });
    const convert = (path: string): void => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory()) convert(child);
        else
          writeFileSync(
            child,
            readFileSync(child, "utf8").replace(/\n/g, "\r\n"),
          );
      }
    };
    convert(dir);
    const result = validatePath(dir, CLI);
    assert.deepEqual(result.findings, []);
    assert.equal(result.exemptions, 1);
  });
});

describe("failing fixtures", () => {
  it("cover every rule", () => {
    const covered = new Set(invalidFixtures.map((name) => name.split("--")[0]));
    const missing = RULES.map((r) => r.id).filter(
      (id) =>
        !covered.has(id) &&
        !BUILT_AT_TEST_TIME.has(id) &&
        !IN_GIT_REPOSITORIES.has(id),
    );
    assert.deepEqual(missing, []);
    for (const name of covered)
      assert.ok(
        RULES_BY_ID.has(name ?? ""),
        `${String(name)} is not a rule id`,
      );
  });

  for (const name of invalidFixtures) {
    const [rule = "", variant] = name.split("--");
    const info = RULES_BY_ID.get(rule);
    const severity =
      variant === "error"
        ? "error"
        : info?.group === "size"
          ? "warning"
          : info?.severity;
    it(`${name} fails ${rule} (${String(severity)}) and nothing else`, () => {
      const result = validatePath(join(invalidDir, name), CLI);
      assert.deepEqual(rules(result), [`${rule}:${String(severity)}`]);
      assert.equal(result.errors > 0, severity === "error");
    });
  }

  it("make trigger overlap an error with --strict", () => {
    const result = validatePath(join(invalidDir, "trigger-overlap"), CLI, {
      strict: true,
    });
    assert.deepEqual(rules(result), ["trigger-overlap:error"]);
  });

  it("report findings with file, line, message and fix", (t) => {
    const report: Record<string, string[]> = {};
    for (const name of invalidFixtures) {
      report[name] = validatePath(join(invalidDir, name), CLI).findings.map(
        (f) =>
          `${f.severity} ${f.rule} ${f.file}:${f.line}: ${f.message} Fix: ${f.fix}`,
      );
    }
    t.assert.snapshot(report);
  });
});

describe("cases built at test time", () => {
  it("rejects a symbolic link", (t) => {
    const dir = minimalPack();
    try {
      symlinkSync(
        join(dir, "skills/example-skill/SKILL.md"),
        join(dir, "link.md"),
      );
    } catch {
      t.skip("this platform cannot create symbolic links without extra rights");
      return;
    }
    assert.deepEqual(rules(validatePath(dir, CLI)), ["symlink:error"]);
  });

  const bigFile = (dir: string, name: string, bytes: number): void => {
    // A NUL byte makes it binary, so only the size checks read it.
    writeFileSync(
      join(dir, "skills/example-skill", name),
      Buffer.alloc(bytes, 0),
    );
  };

  it("warns about a file over 256 KB and fails one over 1 MB", () => {
    const warn = minimalPack();
    bigFile(warn, "data.bin", 300 * 1024);
    assert.deepEqual(rules(validatePath(warn, CLI)), ["file-size:warning"]);
    const error = minimalPack();
    bigFile(error, "data.bin", 1100 * 1024);
    assert.deepEqual(rules(validatePath(error, CLI)), [
      "file-size:error",
      "pack-size:warning",
    ]);
  });

  it("warns about a pack over 1 MB and fails one over 5 MB", () => {
    const warn = minimalPack();
    for (let i = 0; i < 5; i++) bigFile(warn, `part-${i}.bin`, 230 * 1024);
    assert.deepEqual(rules(validatePath(warn, CLI)), ["pack-size:warning"]);
    const error = minimalPack();
    for (let i = 0; i < 23; i++) bigFile(error, `part-${i}.bin`, 230 * 1024);
    assert.deepEqual(rules(validatePath(error, CLI)), ["pack-size:error"]);
  });

  it("flags a folder under packs/ or bundles/ with no JSON file", () => {
    const dir = temp();
    cpSync(sourceDir, dir, { recursive: true });
    cpSync(
      join(dir, "packs/example-pack/skills"),
      join(dir, "packs/empty/skills"),
      { recursive: true },
    );
    cpSync(
      join(dir, "packs/example-pack/README.md"),
      join(dir, "bundles/empty/README.md"),
    );
    const result = validatePath(dir, CLI);
    assert.deepEqual(
      result.findings.map((f) => [f.rule, f.file]),
      [
        ["bundle-field", "bundles/empty"],
        ["manifest-field", "packs/empty"],
      ],
    );
  });

  it("refuses a path that is neither a pack nor a source", () => {
    assert.throws(() => validatePath(temp(), CLI), /neither a pack/);
    assert.throws(
      () => validatePath(join(sourceDir, "keelson-source.json"), CLI),
      /is not a folder/,
    );
  });

  it("reads keelson-source.json's root", () => {
    const dir = temp();
    cpSync(join(sourceDir, "packs"), join(dir, "agents/packs"), {
      recursive: true,
    });
    writeFileSync(
      join(dir, "keelson-source.json"),
      JSON.stringify({ schema: 1, root: "agents" }),
    );
    const result = validatePath(dir, CLI);
    assert.equal(result.packs.length, 3);
    assert.deepEqual(result.findings, []);
  });
});

describe("rule registry", () => {
  it("documents every rule id in docs/spec/validator.md", () => {
    const doc = readFileSync(join(root, "docs/spec/validator.md"), "utf8");
    const missing = RULES.filter((r) => !doc.includes(`\`${r.id}\``)).map(
      (r) => r.id,
    );
    assert.deepEqual(missing, []);
  });

  it("has unique ids", () => {
    assert.equal(RULES_BY_ID.size, RULES.length);
  });
});
