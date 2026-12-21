import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import { checkText, checkValue } from "../src/formats/document.ts";
import { parseFrontmatter } from "../src/formats/frontmatter.ts";
import {
  FORMATS,
  renderJsonSchema,
  toJsonSchema,
  type FormatName,
} from "../src/formats/index.ts";
import { JsonSyntaxError, parseJson } from "../src/formats/json.ts";
import {
  DEPENDENCY,
  HOOK_MODULE,
  NAME,
  NAMESPACED,
  RELATIVE_PATH,
  SEMVER,
  SPDX,
  normalizeSourceUrl,
} from "../src/formats/primitives.ts";
import { displayPath, validate } from "../src/formats/schema.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const filesDir = join(root, "test/fixtures/files");

const FILE_KINDS: Record<string, FormatName> = {
  config: "config",
  lock: "lockfile",
  facts: "facts",
  source: "source",
  catalog: "catalog",
};

/** The CLI version the manifest and bundle checks run for. */
const CLI = "2.0.0";

const RULES = [
  "schema-version",
  "json-syntax",
  "json-duplicate-key",
  "config-field",
  "config-official-source",
  "config-unknown-source",
  "lock-field",
  "facts-field",
  "source-field",
  "name-invalid",
  "catalog-index-field",
  "catalog-index-term",
];

function fixtures(kind: string, sub: string): string[] {
  const dir = join(filesDir, kind, sub);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => join(dir, name));
}

function walkJson(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walkJson(path));
    else if (name.endsWith(".json")) out.push(path);
  }
  return out;
}

describe("keelson, lock and facts files", () => {
  for (const [dirName, format] of Object.entries(FILE_KINDS)) {
    const kind = FORMATS[format].kind;
    for (const file of fixtures(dirName, "valid")) {
      it(`${dirName}/valid/${basename(file)} has no errors`, () => {
        const result = checkText(kind, readFileSync(file, "utf8"));
        assert.deepEqual(
          result.issues.filter((i) => i.severity === "error"),
          [],
        );
        assert.equal(result.valid, true);
        if (basename(file) !== "unknown-keys-warn.json")
          assert.deepEqual(result.issues, []);
      });
    }
    for (const file of fixtures(dirName, "invalid")) {
      const stem = basename(file, ".json");
      const rule = RULES.filter((r) => stem.startsWith(r)).sort(
        (a, b) => b.length - a.length,
      )[0];
      it(`${dirName}/invalid/${stem} fails ${String(rule)}`, () => {
        assert.ok(rule, `no known rule id prefixes ${stem}`);
        const result = checkText(kind, readFileSync(file, "utf8"));
        assert.equal(result.valid, false);
        assert.ok(
          result.issues.some((i) => i.rule === rule && i.severity === "error"),
          `expected ${rule}, got ${result.issues.map((i) => i.rule).join(", ")}`,
        );
      });
    }
  }

  it("warns about unknown facts keys without failing", () => {
    const result = checkText(
      FORMATS.facts.kind,
      readFileSync(
        join(filesDir, "facts/valid/unknown-keys-warn.json"),
        "utf8",
      ),
    );
    assert.deepEqual(
      result.issues.map((i) => [i.rule, i.severity, i.pointer]),
      [
        ["facts-field", "warning", "/commands/e2e"],
        ["facts-field", "warning", "/team"],
      ],
    );
  });

  it("warns about unknown catalog index fields without failing (ADR 0100)", () => {
    const result = checkText(
      FORMATS.catalog.kind,
      readFileSync(
        join(filesDir, "catalog/valid/unknown-keys-warn.json"),
        "utf8",
      ),
    );
    assert.deepEqual(
      result.issues.map((i) => [i.rule, i.severity, i.pointer]),
      [
        ["catalog-index-field", "warning", "/packs/copywriting/bench"],
        ["catalog-index-field", "warning", "/listed/0/stars"],
        ["catalog-index-field", "warning", "/featured"],
      ],
    );
  });

  it("reports findings with lines, messages and fixes", (t) => {
    const report: Record<string, unknown> = {};
    for (const [dirName, format] of Object.entries(FILE_KINDS)) {
      for (const sub of ["valid", "invalid"]) {
        for (const file of fixtures(dirName, sub)) {
          const { issues } = checkText(
            FORMATS[format].kind,
            readFileSync(file, "utf8"),
          );
          if (issues.length > 0) {
            report[relative(filesDir, file).split("\\").join("/")] = issues.map(
              (i) =>
                `${i.severity} ${i.rule} line ${i.line}: ${i.message} Fix: ${i.fix}`,
            );
          }
        }
      }
    }
    t.assert.snapshot(report);
  });
});

describe("pack manifest", () => {
  const kind = FORMATS.manifest.kind;
  const valid = {
    schema: 1,
    name: "tdd",
    version: "1.2.0",
    description: "Test-first development: one skill, one rule, one check.",
    license: "MIT",
    skills: [{ name: "tdd", invocation: "auto" }],
    rules: ["rules/testing.md"],
    checks: [
      {
        id: "tests-exist",
        script: "checks/tests-exist.mjs",
        description: "Changed source files have a test file.",
      },
    ],
    facts: { requires: ["commands.test"], reads: ["testing-conventions"] },
    suggests: ["official/grilling"],
    detect: [{ anyFile: ["package.json", "pyproject.toml", "Cargo.toml"] }],
  };

  it("accepts the spec's full example", () => {
    assert.deepEqual(checkValue(kind, valid, CLI), []);
  });

  it("accepts every optional field", () => {
    const full = {
      ...valid,
      skills: [
        { name: "tdd", invocation: "auto", overlaps: ["fix-bug"] },
        { name: "tdd-setup", invocation: "manual" },
      ],
      facts: {
        requires: ["commands.test"],
        reads: ["testing-conventions"],
        writes: ["testing-conventions"],
      },
      hooks: [
        {
          id: "block-destructive-git",
          event: "before-shell-command",
          module: "hooks/block-destructive-git.mjs",
        },
        {
          id: "lint-on-edit",
          event: "after-file-edit",
          module: "hooks/lint/on-edit.mjs",
          match: ["**/*.ts"],
        },
      ],
      mcp: [
        {
          name: "playwright",
          command: "node",
          args: ["node_modules/@playwright/mcp/cli.js", "--headless"],
          env: ["PLAYWRIGHT_BROWSERS_PATH"],
        },
      ],
      requires: ["official/git-guard", "grilling"],
      stack: ["react"],
      origin: {
        repository: "https://github.com/acme/skills",
        path: "skills/tdd",
        commit: "a".repeat(40),
        license: "Apache-2.0",
        modified: true,
        licenseFile: "UPSTREAM-LICENSE",
        noticeFile: "UPSTREAM-NOTICE",
      },
      minKeelson: "1.4.0",
    };
    assert.deepEqual(checkValue(kind, full, CLI), []);
  });

  it("reports field problems with stable rule ids", (t) => {
    const broken = {
      schema: 1,
      name: "TDD_pack",
      version: "1.2",
      description: "Two\nlines",
      license: "MIT or Apache",
      skills: [
        { name: "tdd", invocation: "sometimes" },
        { name: "tdd", invocation: "auto", extra: true },
      ],
      rules: ["rules/Testing.md", "docs/testing.md"],
      hooks: [{ id: "h", event: "before-commit", module: "hooks/h.js" }],
      mcp: [{ name: "srv", command: "node", env: ["API_KEY=abc123"] }],
      checks: [{ id: "c", script: "../c.mjs" }],
      facts: { requires: ["commands.e2e"], reads: [] },
      requires: ["acme/other", "official/git-guard"],
      detect: [{ allFiles: ["x"] }],
      origin: { repository: "acme/skills", commit: "abc", modified: false },
      minKeelson: "latest",
      tags: ["x"],
    };
    const issues = checkValue(kind, broken, CLI);
    for (const rule of [
      "manifest-field",
      "name-invalid",
      "mcp-env-value",
      "dependency-name",
    ]) {
      assert.ok(
        issues.some((i) => i.rule === rule),
        rule,
      );
    }
    t.assert.snapshot(
      issues.map((i) => `${i.rule} ${i.pointer}: ${i.message} Fix: ${i.fix}`),
    );
  });

  it("accepts only long-fact names in facts.writes", () => {
    const issues = checkValue(
      kind,
      {
        ...valid,
        facts: { writes: ["testing-conventions", "commands.test", "Brief"] },
      },
      CLI,
    );
    assert.deepEqual(
      issues.map((i) => [i.rule, i.pointer]),
      [
        ["manifest-field", "/facts/writes/1"],
        ["manifest-field", "/facts/writes/2"],
      ],
    );
  });

  it("names the wrong type it found", () => {
    const issues = checkValue(
      kind,
      {
        ...valid,
        skills: {},
        rules: "rules/testing.md",
        hooks: [true],
        facts: null,
        stack: [7],
        description: "",
      },
      CLI,
    );
    assert.deepEqual(
      issues.map((i) => i.message),
      [
        "description is empty; it must be one sentence for people, on one line.",
        "skills is an object; it must be a list of skill entries.",
        'rules is a string; it must be a list of rule files such as "rules/testing.md".',
        "hooks[0] is a boolean; it must be a hook entry with an id, an event and a module.",
        "facts is null; it must be an object with requires, reads and writes.",
        "stack[0] is a number; it must be a stack or tool name.",
      ],
    );
    assert.deepEqual(
      checkValue(FORMATS.lockfile.kind, {
        schema: 1,
        writtenBy: "keelson 1.0.0",
        agentTable: "2026-12-15",
        packs: [],
      }).map((i) => i.message),
      ["packs is an array; it must be a map of installed packs."],
    );
  });

  it("stops at a newer format number", () => {
    const issues = checkValue(kind, { ...valid, schema: 2, name: "BAD" }, CLI);
    assert.deepEqual(
      issues.map((i) => i.rule),
      ["schema-version"],
    );
  });

  it("stops at a minKeelson above the CLI's version, and only then (ADR 0103)", () => {
    const needs = (minKeelson: string): string[] =>
      checkValue(kind, { ...valid, name: "BAD", minKeelson }, CLI).map(
        (i) => `${i.rule} ${i.pointer}`,
      );
    assert.deepEqual(needs("2.0.1"), ["min-keelson /minKeelson"]);
    assert.deepEqual(needs("2.0.0"), ["name-invalid /name"]);
    assert.deepEqual(needs("2.0.0-beta.1"), ["name-invalid /name"]);
  });

  it("refuses to check without the CLI's version", () => {
    assert.throws(() => checkValue(kind, valid), /CLI's version/);
  });

  it("rejects a non-object", () => {
    assert.deepEqual(
      checkValue(kind, [], CLI).map((i) => i.message),
      ["the file is an array; it must be a pack manifest object."],
    );
  });
});

describe("bundle", () => {
  const kind = FORMATS.bundle.kind;
  it("accepts the spec's example", () => {
    assert.deepEqual(
      checkValue(
        kind,
        {
          schema: 1,
          name: "software-engineering",
          version: "1.3.0",
          description: "Everyday engineering skills for any stack.",
          packs: ["grilling", "tdd", "fix-bug", "code-review"],
        },
        CLI,
      ),
      [],
    );
  });
  it("rejects packs from another source, duplicates and an empty list", () => {
    const issues = checkValue(
      kind,
      {
        schema: 1,
        name: "b",
        version: "1.0.0",
        description: "d",
        packs: ["official/tdd", "tdd", "tdd"],
      },
      CLI,
    );
    assert.deepEqual(
      issues.map((i) => [i.rule, i.pointer]),
      [
        ["bundle-pack-name", "/packs/0"],
        ["bundle-field", "/packs/2"],
      ],
    );
    assert.deepEqual(
      checkValue(
        kind,
        {
          schema: 1,
          name: "b",
          version: "1.0.0",
          description: "d",
          packs: [],
        },
        CLI,
      ).map((i) => i.rule),
      ["bundle-field"],
    );
  });
  it("accepts minKeelson, and stops at one above the CLI's version (ADR 0103)", () => {
    const bundle = (minKeelson: string): unknown => ({
      schema: 1,
      name: "b",
      version: "1.0.0",
      description: "d",
      packs: [],
      minKeelson,
    });
    assert.deepEqual(
      checkValue(kind, bundle("1.4.0"), CLI).map((i) => i.rule),
      ["bundle-field"],
    );
    assert.deepEqual(
      checkValue(kind, bundle("3.0.0"), CLI).map((i) => i.rule),
      ["min-keelson"],
    );
  });
  it("accepts a stack of lowercase names, and rejects an empty, repeated or capitalized one (ADR 0098)", () => {
    const bundle = (stack: unknown): unknown => ({
      schema: 1,
      name: "python-django",
      version: "0.1.0",
      description: "d",
      packs: ["python-django"],
      stack,
    });
    assert.deepEqual(checkValue(kind, bundle(["python", "django"]), CLI), []);
    for (const stack of [[], ["django", "django"], ["Django"], "django"])
      assert.deepEqual(
        checkValue(kind, bundle(stack), CLI).map((i) => i.rule),
        ["bundle-field"],
        JSON.stringify(stack),
      );
  });
});

describe("JSON Schema files", () => {
  for (const format of Object.values(FORMATS)) {
    it(`schemas/${format.schemaFile} is up to date (run npm run schemas)`, () => {
      assert.equal(
        readFileSync(join(root, "schemas", format.schemaFile), "utf8"),
        renderJsonSchema(format),
      );
    });
  }

  it("agree with the TypeScript validators on every fixture", () => {
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    const compiled = Object.fromEntries(
      Object.entries(FORMATS).map(([name, format]) => [
        name,
        ajv.compile(toJsonSchema(format)),
      ]),
    ) as Record<FormatName, ReturnType<typeof ajv.compile>>;
    const formatFor = (path: string): FormatName | undefined => {
      if (basename(path) === "pack.json") return "manifest";
      if (basename(path) === "bundle.json") return "bundle";
      if (basename(path) === "catalog.json") return "catalog";
      const rel = relative(filesDir, path).split("\\").join("/");
      const dir = rel.split("/")[0] ?? "";
      return rel.startsWith("..") ? undefined : FILE_KINDS[dir];
    };
    let compared = 0;
    for (const path of walkJson(join(root, "test/fixtures"))) {
      const name = formatFor(path);
      if (name === undefined) continue;
      let value: unknown;
      try {
        value = JSON.parse(readFileSync(path, "utf8"));
      } catch {
        continue;
      }
      const tsValid = !validate(FORMATS[name].kind.schema, value, "x").some(
        (i) => i.severity === "error",
      );
      assert.equal(
        compiled[name](value),
        tsValid,
        `${relative(root, path)}: Ajv and keelson disagree`,
      );
      compared++;
    }
    assert.ok(compared >= 25, `compared only ${compared} fixtures`);
  });
});

describe("parseJson", () => {
  it("records value and key lines by JSON pointer", () => {
    const parsed = parseJson(
      '\ufeff{\n  "a": [\n    1,\n    {"b/c": "x~"}\n  ],\n  "d": null\n}',
    );
    assert.deepEqual(parsed.value, { a: [1, { "b/c": "x~" }], d: null });
    assert.equal(parsed.keyLines.get("/a"), 2);
    assert.equal(parsed.valueLines.get("/a/0"), 3);
    assert.equal(parsed.valueLines.get("/a/1/b~1c"), 4);
    assert.equal(parsed.keyLines.get("/d"), 6);
  });

  it("parses every JSON value form", () => {
    const text =
      '{"s":"\\"\\\\\\/\\b\\f\\n\\r\\t\\u00e9","n":-1.5e2,"t":true,"f":false,"e":{},"l":[]}';
    assert.deepEqual(parseJson(text).value, JSON.parse(text));
  });

  it("keeps __proto__ as an ordinary key and reports duplicates", () => {
    const parsed = parseJson('{"__proto__": 1, "a": 1, "a": 2}');
    assert.equal(Object.getPrototypeOf(parsed.value), Object.prototype);
    assert.deepEqual(Object.keys(parsed.value as object), ["__proto__", "a"]);
    assert.deepEqual(parsed.duplicateKeys, ["/a"]);
  });

  for (const [text, message, line] of [
    ['{"a": 1,}', "Expected a key in quotes, found '}'", 1],
    ['{\n"a" 1}', "Expected ':' after a key, found '1'", 2],
    ['{"a": 1 "b": 2}', "Expected ',' or '}', found '\"'", 1],
    ["[1 2]", "Expected ',' or ']', found '2'", 1],
    ['"abc', "Unterminated string", 1],
    ['"\\x"', "Invalid escape in string", 1],
    ['"\\u12"', "Invalid \\u escape", 1],
    ['"a\tb"', "Control character in string", 1],
    ["// comment\n{}", "Unexpected '/'", 1],
    ["{}\n{}", "Unexpected '{' after the end of the JSON value", 2],
    ["", "Unexpected end of file", 1],
  ] as const) {
    it(`reports ${message}`, () => {
      assert.throws(
        () => parseJson(text),
        (error: unknown) =>
          error instanceof JsonSyntaxError &&
          error.message === message &&
          error.line === line,
      );
    });
  }
});

describe("value formats", () => {
  const cases: [string, RegExp, string[], string[]][] = [
    [
      "NAME",
      NAME,
      ["tdd", "fix-bug", "a1-b2"],
      ["Tdd", "-a", "a-", "a--b", "a_b", ""],
    ],
    [
      "DEPENDENCY",
      DEPENDENCY,
      ["grilling", "official/grilling"],
      ["acme/grilling", "official/", "a/b/c"],
    ],
    [
      "NAMESPACED",
      NAMESPACED,
      ["official/tdd", "acme/x-y"],
      ["tdd", "Official/tdd"],
    ],
    [
      "SEMVER",
      SEMVER,
      ["1.2.0", "0.0.1-rc.1", "1.0.0+build.5"],
      ["1.2", "01.2.3", "v1.2.3", "1.2.3-"],
    ],
    [
      "SPDX",
      SPDX,
      [
        "MIT",
        "Apache-2.0",
        "GPL-2.0+",
        "MIT OR Apache-2.0",
        "(MIT OR Apache-2.0) AND BSD-3-Clause",
        "GPL-2.0-only WITH Classpath-exception-2.0",
        "LicenseRef-acme",
      ],
      ["MIT or Apache-2.0", "", "(MIT", "MIT AND", "M I T"],
    ],
    [
      "RELATIVE_PATH",
      RELATIVE_PATH,
      ["a.md", "docs/a.md", ".agents/skills/x/SKILL.md", "AGENTS.md#keelson"],
      ["/a", "../a", "a/../b", "a//b", "a/", "./a", "a\\b"],
    ],
    [
      "HOOK_MODULE",
      HOOK_MODULE,
      ["hooks/a.mjs", "hooks/sub/a-b.mjs"],
      ["hooks/a.js", "hooks/../a.mjs", "hooks/.a.mjs", "a.mjs"],
    ],
  ];
  for (const [name, pattern, good, bad] of cases) {
    it(`${name} accepts and rejects the right values`, () => {
      for (const value of good)
        assert.ok(pattern.test(value), `${name} should accept ${value}`);
      for (const value of bad)
        assert.ok(!pattern.test(value), `${name} should reject ${value}`);
    });
  }

  it("normalises source URLs", () => {
    for (const url of [
      "https://github.com/keelson-sh/keelson-catalog",
      "https://github.com/keelson-sh/keelson-catalog.git",
      "https://github.com/Keelson-sh/keelson-catalog/",
      "git@github.com:keelson-sh/keelson-catalog.git",
      "ssh://git@github.com/keelson-sh/keelson-catalog.git",
      "ssh://git@github.com:22/keelson-sh/keelson-catalog",
    ]) {
      assert.equal(
        normalizeSourceUrl(url),
        "github.com/keelson-sh/keelson-catalog",
        url,
      );
    }
    assert.notEqual(
      normalizeSourceUrl("https://github.com/someone/keelson-catalog"),
      "github.com/keelson-sh/keelson-catalog",
    );
  });

  it("renders pointers as readable paths", () => {
    assert.equal(displayPath(""), "the file");
    assert.equal(displayPath("/skills/0/name"), "skills[0].name");
    assert.equal(displayPath("/packs/official~1tdd"), 'packs["official/tdd"]');
  });
});

describe("parseFrontmatter", () => {
  it("parses keys, their lines and the body", () => {
    const result = parseFrontmatter(
      "---\nname: tdd\ndescription: >\n  Folded\n  text.\nmetadata:\n  opencode/autoinvoke: false\n---\n# Body\n",
    );
    assert.ok(result.ok);
    assert.deepEqual(result.frontmatter.data, {
      name: "tdd",
      description: "Folded text.\n",
      metadata: { "opencode/autoinvoke": false },
    });
    assert.equal(result.frontmatter.keyLines.get("name"), 2);
    assert.equal(result.frontmatter.keyLines.get("metadata"), 6);
    assert.equal(result.frontmatter.bodyLine, 9);
    assert.equal(result.frontmatter.body, "# Body\n");
  });

  it("handles CRLF and a byte order mark", () => {
    const result = parseFrontmatter("\ufeff---\r\nname: a\r\n---\r\nbody\r\n");
    assert.ok(result.ok);
    assert.equal(result.frontmatter.data.name, "a");
  });

  for (const [text, line, start] of [
    ["# no frontmatter", 1, "The file does not start"],
    ["---\nname: a\n", 1, "The frontmatter block has no closing"],
    ["---\nname: a\nname: b\n---\n", 3, "The frontmatter is not valid YAML"],
    ["---\nname: [a\n---\n", 2, "The frontmatter is not valid YAML"],
    ["---\n- a\n---\n", 2, "The frontmatter must be a mapping"],
  ] as const) {
    it(`reports: ${start}`, () => {
      const result = parseFrontmatter(text);
      assert.ok(!result.ok);
      assert.ok(result.message.startsWith(start), result.message);
      assert.equal(result.line, line);
    });
  }
});
