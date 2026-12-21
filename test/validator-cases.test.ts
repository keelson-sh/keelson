// Secondary cases of each rule, built as small packs and sources at test
// time. The committed fixtures cover one failing case per rule; these cover
// the other branches, and their messages are kept in a snapshot.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { validatePath } from "../src/validator/index.ts";
import {
  scriptLanguages,
  shebangInterpreter,
} from "../src/validator/pack-checks.ts";

/**
 * The CLI version validation runs for: fixed, so that min-keelson messages
 * do not change with keelson's own version.
 */
const CLI = "1.0.0";

const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

type Files = Record<string, string | object>;

function build(files: Files): string {
  const dir = mkdtempSync(join(tmpdir(), "keelson-cases-"));
  temps.push(dir);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(
      join(dir, path),
      typeof content === "string"
        ? content
        : `${JSON.stringify(content, null, 2)}\n`,
    );
  }
  return dir;
}

function manifest(extra: object = {}): object {
  return {
    schema: 1,
    name: "case-pack",
    version: "1.0.0",
    description: "A pack built by a test.",
    license: "MIT",
    skills: [{ name: "example-skill", invocation: "auto" }],
    ...extra,
  };
}

/** A catalog index with one category and one role, and `packs`. */
function catalog(packs: object): object {
  return {
    schema: 1,
    categories: { writing: "Copy and documents" },
    roles: { writer: "Writes the product's words" },
    packs,
  };
}

const SKILL =
  "---\nname: example-skill\ndescription: Does an example task.\n---\n\n# Example\n";

function skill(frontmatter: string, body = "# Example\n"): string {
  return `---\n${frontmatter}---\n\n${body}`;
}

function pack(files: Files, extra: object = {}): string {
  return build({
    "pack.json": manifest(extra),
    "skills/example-skill/SKILL.md": SKILL,
    ...files,
  });
}

const RULE =
  '---\ndescription: A rule.\napplies-to: ["**/*.md"]\n---\n\nText.\n';

interface Case {
  readonly name: string;
  readonly dir: () => string;
  /** The rule ids expected, with severities, sorted. */
  readonly expect: readonly string[];
}

const cases: Case[] = [
  // Skill frontmatter
  {
    name: "SKILL.md without frontmatter",
    dir: () => pack({ "skills/example-skill/SKILL.md": "# No frontmatter\n" }),
    expect: ["skill-frontmatter:error"],
  },
  {
    name: "frontmatter without name or description",
    dir: () =>
      pack({ "skills/example-skill/SKILL.md": skill("license: MIT\n") }),
    expect: ["skill-frontmatter:error"],
  },
  {
    name: "frontmatter fields of the wrong type",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\nlicense: 5\ncompatibility: [a]\nmetadata: text\nallowed-tools: 5\ndisable-model-invocation: maybe\n",
        ),
      }),
    expect: ["skill-frontmatter:error"],
  },
  {
    name: "allowed-tools as a list is fine",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\nallowed-tools: [Read, Grep]\n",
        ),
      }),
    expect: [],
  },
  // Markers
  {
    name: "an auto skill with all three manual markers",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\ndisable-model-invocation: true\nmetadata:\n  opencode/autoinvoke: false\n",
        ),
        "skills/example-skill/agents/openai.yaml":
          "policy:\n  allow_implicit_invocation: false\n",
      }),
    expect: ["manual-marker:error"],
  },
  {
    name: "an openai.yaml that is not a mapping",
    dir: () =>
      pack({ "skills/example-skill/agents/openai.yaml": "- a\n- b\n" }),
    expect: ["manual-marker:error"],
  },
  {
    name: "an openai.yaml that is not YAML",
    dir: () => pack({ "skills/example-skill/agents/openai.yaml": "a: [\n" }),
    expect: ["manual-marker:error"],
  },
  {
    name: "a manual skill whose Codex marker allows implicit invocation",
    dir: () =>
      pack(
        {
          "skills/example-skill/SKILL.md": skill(
            "name: example-skill\ndescription: Does an example task.\ndisable-model-invocation: true\nmetadata:\n  opencode/autoinvoke: false\n",
          ),
          "skills/example-skill/agents/openai.yaml":
            "policy:\n  allow_implicit_invocation: true\n",
        },
        { skills: [{ name: "example-skill", invocation: "manual" }] },
      ),
    expect: ["manual-marker:error"],
  },
  // Listed files
  {
    name: "listed skill folder, hook and check that do not exist",
    dir: () =>
      build({
        "pack.json": manifest({
          skills: [
            { name: "example-skill", invocation: "auto" },
            { name: "missing-skill", invocation: "auto" },
            { name: "empty-skill", invocation: "auto" },
          ],
          hooks: [
            { id: "h", event: "before-shell-command", module: "hooks/h.mjs" },
          ],
          checks: [
            { id: "c", script: "checks/c.mjs", description: "A check." },
          ],
        }),
        "skills/example-skill/SKILL.md": SKILL,
        "skills/empty-skill/notes.md": "No SKILL.md here.\n",
      }),
    expect: ["listed-file-missing:error"],
  },
  {
    name: "a skill folder the manifest does not list",
    dir: () => pack({ "skills/stray/SKILL.md": SKILL }),
    expect: ["unlisted-file:error"],
  },
  // Origin
  {
    name: "Apache-2.0 origin with a license file and no NOTICE file",
    dir: () =>
      pack(
        { "UPSTREAM-LICENSE": "License.\n" },
        {
          origin: {
            repository: "https://github.com/acme/upstream",
            path: "skills/x",
            commit: "b".repeat(40),
            license: "Apache-2.0",
            modified: true,
            licenseFile: "UPSTREAM-LICENSE",
          },
        },
      ),
    expect: [],
  },
  {
    name: "origin naming a NOTICE file that is missing",
    dir: () =>
      pack(
        { "UPSTREAM-LICENSE": "License.\n" },
        {
          origin: {
            repository: "https://github.com/acme/upstream",
            path: "skills/x",
            commit: "b".repeat(40),
            license: "MIT OR Apache-2.0",
            modified: true,
            licenseFile: "UPSTREAM-LICENSE",
            noticeFile: "UPSTREAM-NOTICE",
          },
        },
      ),
    expect: ["origin-license-file:error"],
  },
  {
    name: "origin naming README.md as its NOTICE file",
    dir: () =>
      pack(
        { "UPSTREAM-LICENSE": "License.\n", "README.md": "Notice.\n" },
        {
          origin: {
            repository: "https://github.com/acme/upstream",
            path: "skills/x",
            commit: "b".repeat(40),
            license: "Apache-2.0",
            modified: true,
            licenseFile: "UPSTREAM-LICENSE",
            noticeFile: "README.md",
          },
        },
      ),
    expect: ["origin-file-name:error"],
  },
  // Installed paths
  {
    name: "a space in a skill file's name, a bracket in an origin file's name",
    dir: () =>
      pack(
        {
          "skills/example-skill/step one.txt": "Step.\n",
          "UPSTREAM[LICENSE]": "License.\n",
        },
        {
          origin: {
            repository: "https://github.com/acme/upstream",
            path: "skills/x",
            commit: "b".repeat(40),
            license: "MIT",
            modified: true,
            licenseFile: "UPSTREAM[LICENSE]",
          },
        },
      ),
    expect: ["file-path-invalid:error"],
  },
  {
    name: "a non-ASCII folder name in a skill, and an unlisted file not checked",
    dir: () =>
      pack({
        "skills/example-skill/réf/notes.txt": "Notes.\n",
        "stray file.txt": "Not listed.\n",
      }),
    expect: ["file-path-invalid:error", "unlisted-file:error"],
  },
  // Scripts
  {
    name: "a hook with a dynamic import and a require",
    dir: () =>
      pack(
        {
          "hooks/h.mjs":
            'const name = "x";\nexport default async function h() {\n  await import(name);\n  require("node:fs");\n  return { decision: "allow" };\n}\n',
        },
        {
          hooks: [
            { id: "h", event: "before-shell-command", module: "hooks/h.mjs" },
          ],
        },
      ),
    expect: ["script-import:error"],
  },
  {
    name: "scripts by #! line, named or not in compatibility",
    dir: () =>
      pack(
        {
          "skills/example-skill/SKILL.md": skill(
            "name: example-skill\ndescription: Does an example task.\ncompatibility: Needs Ruby.\n",
          ),
          "skills/example-skill/scripts/fetch":
            "#!/usr/bin/env python3\nprint(1)\n",
          "skills/example-skill/scripts/tidy": "#!/usr/bin/env ruby\nputs 1\n",
          "skills/example-skill/scripts/run":
            "#!/usr/bin/env node\nconsole.log(1)\n",
          "skills/example-skill/scripts/data": "plain text\n",
        },
        { stack: ["ruby"] },
      ),
    expect: ["script-compatibility:warning"],
  },
  // Rules
  {
    name: "rule frontmatter problems",
    dir: () =>
      pack(
        {
          "rules/none.md": "No frontmatter.\n",
          "rules/unknown.md":
            "---\ndescription: A rule.\nalways: true\nglobs: x\n---\n",
          "rules/nodesc.md": "---\nalways: true\n---\n",
          "rules/neither.md": "---\ndescription: A rule.\n---\n",
          "rules/empty.md": "---\ndescription: A rule.\napplies-to: []\n---\n",
          "rules/false.md": "---\ndescription: A rule.\nalways: false\n---\n",
        },
        {
          rules: [
            "rules/none.md",
            "rules/unknown.md",
            "rules/nodesc.md",
            "rules/neither.md",
            "rules/empty.md",
            "rules/false.md",
          ],
        },
      ),
    expect: ["rule-frontmatter:error"],
  },
  // Facts
  {
    name: "long facts: unlisted, unused, and named by a check script",
    dir: () =>
      pack(
        {
          "skills/example-skill/SKILL.md": skill(
            "name: example-skill\ndescription: Does an example task.\n",
            "Read `docs.glossary` and `docs.brief`.\n",
          ),
          "checks/c.mjs":
            "export default function c(input) {\n  return input.facts.commands?.lint ? [] : [];\n}\n// commands.lint\n",
        },
        {
          facts: {
            requires: ["commands.lint"],
            reads: ["glossary", "decisions"],
          },
          checks: [
            { id: "c", script: "checks/c.mjs", description: "A check." },
          ],
        },
      ),
    expect: ["fact-unlisted:error", "fact-unused:error"],
  },
  {
    name: "optional short facts in facts.reads: one named, one unused",
    dir: () =>
      pack(
        {
          "skills/example-skill/SKILL.md": skill(
            "name: example-skill\ndescription: Does an example task.\n",
            "If the project has a lint command (`commands.lint`), run it.\n",
          ),
        },
        { facts: { reads: ["commands.lint", "commands.format"] } },
      ),
    expect: ["fact-unused:error"],
  },
  {
    name: "a fact in both facts.requires and facts.reads",
    dir: () =>
      pack(
        {
          "skills/example-skill/SKILL.md": skill(
            "name: example-skill\ndescription: Does an example task.\n",
            "Run the lint command (`commands.lint`).\n",
          ),
        },
        { facts: { requires: ["commands.lint"], reads: ["commands.lint"] } },
      ),
    expect: ["manifest-field:error"],
  },
  // Links
  {
    name: "links: absolute, leaving skills and rules, missing own rule; others ignored",
    dir: () =>
      pack(
        {
          "skills/example-skill/SKILL.md": skill(
            "name: example-skill\ndescription: Does an example task.\n",
            [
              "[abs](/etc/x.md) [out](../../pack.json) [rule](../../rules/a.md#top)",
              "[web](https://example.com) [mail](mailto:a@example.com) [anchor](#top) [self](SKILL.md?x=1)",
              "[encoded](ref%20one.md) [bad%](100%.md)",
            ].join("\n"),
          ),
          // Its name fails file-path-invalid; the encoded link still resolves.
          "skills/example-skill/ref one.md": "Reference.\n",
          "rules/a.md": RULE,
        },
        { rules: ["rules/a.md"] },
      ),
    expect: ["file-path-invalid:error", "link-unresolved:error"],
  },
  {
    name: "a link outside the pack when the pack depends on nothing",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "See [other](../other-skill/SKILL.md).\n",
        ),
      }),
    expect: ["link-not-a-dependency:error"],
  },
  {
    name: "cross-pack links in a source: required, missing file, unknown target",
    dir: () =>
      build({
        "packs/first/pack.json": manifest({
          name: "first",
          requires: ["second"],
        }),
        "packs/first/skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "Use [the guide](../second-skill/SKILL.md). Read [notes](../second-skill/missing.md). See [x](../nobody/SKILL.md).\n",
        ),
        "packs/second/pack.json": manifest({
          name: "second",
          skills: [{ name: "second-skill", invocation: "manual" }],
        }),
        "packs/second/skills/second-skill/SKILL.md": skill(
          "name: second-skill\ndescription: Writes release notes.\ndisable-model-invocation: true\nmetadata:\n  opencode/autoinvoke: false\n",
        ),
        "packs/second/skills/second-skill/agents/openai.yaml":
          "policy:\n  allow_implicit_invocation: false\n",
      }),
    expect: ["link-unresolved:error"],
  },
  // Across a source, and exemptions
  {
    name: "two packs with the same name",
    dir: () =>
      build({
        "packs/a/pack.json": manifest(),
        "packs/a/skills/example-skill/SKILL.md": SKILL,
        "packs/b/pack.json": manifest({ skills: [] }),
      }),
    expect: ["name-collision:error"],
  },
  {
    name: "an invalid bundle is reported once and not checked further",
    dir: () =>
      build({
        "packs/a/pack.json": manifest(),
        "packs/a/skills/example-skill/SKILL.md": SKILL,
        "bundles/b/bundle.json": "{ not json",
      }),
    expect: ["json-syntax:error"],
  },
  {
    name: "a bundle for a newer keelson reports only min-keelson",
    dir: () =>
      build({
        "packs/a/pack.json": manifest(),
        "packs/a/skills/example-skill/SKILL.md": SKILL,
        "bundles/b/bundle.json": {
          schema: 1,
          name: "b",
          version: "1.0.0",
          description: "d",
          packs: ["ghost"],
          minKeelson: "999.0.0",
          extra: true,
        },
      }),
    expect: ["min-keelson:error"],
  },
  // The catalog index (ADR 0100)
  {
    name: "a catalog index under the content root that matches its packs",
    dir: () =>
      build({
        "keelson-source.json": { schema: 1, root: "content" },
        "content/packs/a/pack.json": manifest(),
        "content/packs/a/skills/example-skill/SKILL.md": SKILL,
        "content/catalog.json": catalog({
          "case-pack": { category: "writing", roles: ["writer"] },
        }),
      }),
    expect: [],
  },
  {
    name: "a catalog index with a term error is still checked against the packs",
    dir: () =>
      build({
        "packs/a/pack.json": manifest(),
        "packs/a/skills/example-skill/SKILL.md": SKILL,
        "catalog.json": catalog({
          ghost: { category: "design", roles: ["writer"] },
        }),
      }),
    expect: ["catalog-index-pack:error", "catalog-index-term:error"],
  },
  {
    name: "a catalog index with a field error is not checked against the packs",
    dir: () =>
      build({
        "packs/a/pack.json": manifest(),
        "packs/a/skills/example-skill/SKILL.md": SKILL,
        "catalog.json": catalog({ ghost: { category: "writing" } }),
      }),
    expect: ["catalog-index-field:error"],
  },
  {
    name: "a pack whose manifest cannot be read keeps its entry by folder name",
    dir: () =>
      build({
        "packs/a/pack.json": manifest({ name: "Case" }),
        "packs/a/skills/example-skill/SKILL.md": SKILL,
        "catalog.json": catalog({
          a: { category: "writing", roles: ["writer"] },
        }),
      }),
    expect: ["name-invalid:error"],
  },
  {
    name: "a product name in its own casing",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "Publish the entries in Contentful.\n",
        ),
      }),
    expect: ["product-name:warning"],
  },
  {
    name: "a product name in another casing is not a hit",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "Keep each page contentful and short.\n",
        ),
      }),
    expect: [],
  },
  {
    name: "a known phrase that holds a product name is not a hit",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "Measure the Largest Contentful Paint (LCP) of each page.\n",
        ),
      }),
    expect: [],
  },
  {
    name: "a product name beside a known phrase that holds it",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "Track the Largest Contentful Paint of pages served from Contentful.\n",
        ),
      }),
    expect: ["product-name:warning"],
  },
  {
    name: "malformed and misdirected exemptions",
    dir: () =>
      pack({
        "skills/example-skill/SKILL.md": skill(
          "name: example-skill\ndescription: Does an example task.\n",
          "<!-- keelson-ignore stack-name -->\n<!-- keelson-ignore no-such-rule: why -->\nText.\n",
        ),
      }),
    expect: ["exemption-invalid:warning"],
  },
  {
    name: "an exemption in a script exempts a secret",
    dir: () =>
      pack(
        {
          "checks/c.mjs":
            '// keelson-ignore secret: a documented example value, not a credential\nconst sample = { password: "correct-horse-battery-staple" };\nexport default function c() {\n  return sample ? [] : [];\n}\n',
        },
        {
          checks: [
            { id: "c", script: "checks/c.mjs", description: "A check." },
          ],
        },
      ),
    expect: [],
  },
];

describe("secondary cases", () => {
  const messages: Record<string, string[]> = {};
  for (const testCase of cases) {
    it(testCase.name, () => {
      const result = validatePath(testCase.dir(), CLI);
      const found = [
        ...new Set(result.findings.map((f) => `${f.rule}:${f.severity}`)),
      ].sort();
      messages[testCase.name] = result.findings.map(
        (f) => `${f.rule} ${f.file}:${f.line}: ${f.message}`,
      );
      assert.deepEqual(
        found,
        testCase.expect,
        JSON.stringify(result.findings, null, 2),
      );
    });
  }

  it("report these messages", (t) => {
    t.assert.snapshot(messages);
  });
});

describe("shebangInterpreter", () => {
  for (const [line, expected] of [
    ["#!/usr/bin/env python3\n", "python"],
    ["#!/usr/bin/env -S node --no-warnings\n", "node"],
    ["#!/bin/sh\n", "sh"],
    ["#! /usr/bin/ruby2.7 -w\r\n", "ruby"],
    ["#!/usr/bin/env\n", undefined],
    ["echo hi\n", undefined],
  ] as const) {
    it(`reads ${JSON.stringify(line)}`, () => {
      assert.equal(shebangInterpreter(Buffer.from(line)), expected);
    });
  }
});

describe("scriptLanguages", () => {
  for (const [path, content, expected] of [
    ["scripts/run.mjs", "export {};\n", "node"],
    ["scripts/count.py", "print(1)\n", "python"],
    ["scripts/run", "#!/usr/bin/env node\n", "node"],
    ["scripts/run", "#!/bin/sh\n", "bash"],
    ["scripts/run", "#!/usr/bin/env deno\n", "deno"],
    ["scripts/notes.txt", "#!/bin/sh\n", undefined],
    ["scripts/data", "#!/bin/sh\n\0", undefined],
    ["reference.md", "# Reference\n", undefined],
  ] as const) {
    it(`detects ${path} holding ${JSON.stringify(content)}`, () => {
      assert.equal(scriptLanguages(path, Buffer.from(content))?.[0], expected);
    });
  }
});
