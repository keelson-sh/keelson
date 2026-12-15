import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findImports } from "../src/validator/js-imports.ts";

function specifiers(source: string): (string | null)[] {
  return findImports(source).map((ref) => ref.specifier);
}

describe("findImports", () => {
  it("finds static, side-effect, namespace and multi-line imports", () => {
    const source = [
      'import fs from "node:fs";',
      "import 'node:process';",
      'import * as path from "node:path";',
      "import {",
      "  a,",
      "  b as c,",
      '} from "./local.mjs";',
      'import def, { x } from "pkg";',
    ].join("\n");
    assert.deepEqual(specifiers(source), [
      "node:fs",
      "node:process",
      "node:path",
      "./local.mjs",
      "pkg",
    ]);
    assert.deepEqual(
      findImports(source).map((r) => r.line),
      [1, 2, 3, 4, 8],
    );
  });

  it("finds re-exports and ignores local exports", () => {
    const source = [
      'export * from "a";',
      'export * as ns from "b";',
      'export { x, y as z } from "c";',
      "export const from = 1;",
      "export function f() { return 'from'; }",
      "export default { from: 'd' };",
      "export { from };",
    ].join("\n");
    assert.deepEqual(specifiers(source), ["a", "b", "c"]);
  });

  it("finds dynamic imports and require calls, literal or not", () => {
    const source = [
      'await import("node:os");',
      "await import(`node:url`);",
      "await import(name);",
      'await import("x" + y);',
      'const m = require("node:fs");',
      "const n = require(id);",
      'await import("z", { with: { type: "json" } });',
    ].join("\n");
    assert.deepEqual(specifiers(source), [
      "node:os",
      "node:url",
      null,
      null,
      "node:fs",
      null,
      "z",
    ]);
    assert.deepEqual(
      findImports(source).map((r) => r.kind),
      [
        "dynamic",
        "dynamic",
        "dynamic",
        "dynamic",
        "require",
        "require",
        "dynamic",
      ],
    );
  });

  it("ignores imports inside comments, strings, templates and regexes", () => {
    const source = [
      "#!/usr/bin/env node",
      '// import a from "a";',
      '/* import b from "b";',
      '   require("c") */',
      "const s = 'import d from \"d\"';",
      'const t = "require(\\"e\\")";',
      "const u = `import f from 'f'`;",
      "const r = /import ['\"]g['\"]/;",
      "const q = a / b / c;",
      'import h from "h";',
    ].join("\n");
    assert.deepEqual(specifiers(source), ["h"]);
    assert.equal(findImports(source)[0]?.line, 10);
  });

  it("finds imports inside template substitutions", () => {
    const source =
      "const t = `a ${await import('x')} b ${`c ${require('y')}`}`;";
    assert.deepEqual(specifiers(source), ["x", "y"]);
  });

  it("handles escapes in template text", () => {
    const source = "const t = `a \\` import('no') \\${x} ${import('yes')}`;";
    assert.deepEqual(specifiers(source), ["yes"]);
    const multi = "const t = `a\\\n`;\nimport z from 'z';";
    assert.deepEqual(findImports(multi)[0]?.line, 3);
  });

  it("ignores property access and local definitions", () => {
    const source = [
      "obj.require('a');",
      "obj.import('b');",
      "const url = import.meta.url;",
      "function require(x) { return x; }",
      "const o = { import: 1, require: 2 };",
    ].join("\n");
    assert.deepEqual(specifiers(source), []);
  });

  it("handles escapes, regex classes and division after brackets", () => {
    const source = [
      "const a = 'it\\'s';",
      "const b = /[/'\"]/g.test(a);",
      "const c = (1) / 2 / (3);",
      "const d = x[0] / y;",
      "if (a) {} /re'/.test(b);",
      'import z from "z";',
    ].join("\n");
    assert.deepEqual(specifiers(source), ["z"]);
  });

  it("survives unterminated input", () => {
    assert.deepEqual(specifiers("const s = 'abc"), []);
    assert.deepEqual(specifiers("/* never closed"), []);
    assert.deepEqual(specifiers("const t = `abc ${"), []);
    assert.deepEqual(specifiers("const r = /abc"), []);
    assert.deepEqual(specifiers("import"), []);
    assert.deepEqual(specifiers("require("), [null]);
  });
});
