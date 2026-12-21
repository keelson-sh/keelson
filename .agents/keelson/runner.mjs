// keelson runner. Generated file: do not edit. Needs Node 22 or later and nothing else.

// src/runner/main.ts
import { Buffer as Buffer7 } from "node:buffer";
import { realpathSync as realpathSync2 } from "node:fs";
import { dirname as dirname4, resolve as resolve5 } from "node:path";
import { fileURLToPath } from "node:url";

// src/runner/checks.ts
import { spawnSync } from "node:child_process";
import { readFileSync as readFileSync3 } from "node:fs";
import { isAbsolute as isAbsolute2, join as join3 } from "node:path";

// src/formats/primitives.ts
var NAME_SOURCE = "[a-z0-9]+(?:-[a-z0-9]+)*";
var NAME = new RegExp(`^${NAME_SOURCE}$`);
var NAME_MAX_LENGTH = 64;
var NAME_HINT = "lowercase letters and digits joined by single hyphens, at most 64 characters";
var DEPENDENCY = new RegExp(`^(?:official/)?${NAME_SOURCE}$`);
var DEPENDENCY_HINT = 'a pack name from the same source ("grilling") or from the official catalog ("official/grilling")';
var NAMESPACED = new RegExp(`^${NAME_SOURCE}/${NAME_SOURCE}$`);
var NAMESPACED_HINT = 'a source name and a pack name, as in "official/grilling"';
var SEMVER_SOURCE = "(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)(?:-(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?(?:\\+[0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*)?";
var SEMVER = new RegExp(`^${SEMVER_SOURCE}$`);
var SEMVER_HINT = 'a semantic version such as "1.2.0"';
var WRITTEN_BY = new RegExp(`^keelson ${SEMVER_SOURCE}$`);
var SPDX_ID = "(?:(?:DocumentRef-[A-Za-z0-9.-]+:)?LicenseRef-[A-Za-z0-9.-]+|[A-Za-z0-9][A-Za-z0-9.-]*\\+?)";
var SPDX_SIMPLE = `${SPDX_ID}(?: WITH ${SPDX_ID})?`;
var SPDX_FLAT = `${SPDX_SIMPLE}(?: (?:AND|OR) ${SPDX_SIMPLE})*`;
var SPDX_TERM = `(?:${SPDX_SIMPLE}|\\(${SPDX_FLAT}\\))`;
var SPDX = new RegExp(`^${SPDX_TERM}(?: (?:AND|OR) ${SPDX_TERM})*$`);
var SPDX_HINT = 'an SPDX license expression such as "MIT" or "Apache-2.0"';
var HASH = /^[0-9a-f]{64}$/;
var HASH_HINT = "a content hash: 64 lowercase hex characters";
var COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
var COMMIT_HINT = "a full git commit id: 40 or 64 lowercase hex characters";
var DATE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
var SEGMENT = "(?![.]{1,2}(?:/|$))[^/\\\\\\u0000]+";
var RELATIVE_PATH = new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`);
var RELATIVE_PATH_HINT = 'a relative path with "/" separators and no "." or ".." parts';
var PLAIN_PATH = /^[A-Za-z0-9._/-]+$/;
var PLAIN_PATH_HINT = 'ASCII letters, digits, ".", "_", "-" and "/" only';
function packFile(folder, extension) {
  const part = "[A-Za-z0-9_][A-Za-z0-9._-]*";
  return new RegExp(`^${folder}/(?:${part}/)*${part}\\.${extension}$`);
}
var RULE_FILE = new RegExp(`^rules/${NAME_SOURCE}\\.md$`);
var HOOK_MODULE = packFile("hooks", "mjs");
var CHECK_SCRIPT = packFile("checks", "mjs");
var ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
var GIT_URL = /^(?:https:\/\/|ssh:\/\/|git@)[^\s]+$/;
var SHORT_FACT_KEYS = [
  "project.name",
  "project.kind",
  "language.prose",
  "language.ui",
  "stack.packageManager",
  "stack.manifests",
  "commands.install",
  "commands.dev",
  "commands.build",
  "commands.test",
  "commands.lint",
  "commands.format",
  "tracker.type",
  "tracker.cli"
];
var READS_ENTRY = new RegExp(
  `^(?:${NAME_SOURCE}|${SHORT_FACT_KEYS.map((key) => key.replace(".", "\\.")).join("|")})$`
);
var CONTENT_TYPES = [
  "skills",
  "rules",
  "hooks",
  "mcp",
  "checks"
];
var KNOWN_SCHEMA = 1;
var OFFICIAL_SOURCE = "github.com/keelson-sh/keelson-catalog";
function normalizeSourceUrl(url) {
  let out = url.trim();
  out = out.replace(/^[a-z+]+:\/\//i, "");
  out = out.replace(/^[^@/]+@/, "");
  out = out.replace(/^([^/:]+):(?!\d+\/)/, "$1/");
  out = out.replace(/^([^/:]+):\d+\//, "$1/");
  out = out.replace(/\/+$/, "").replace(/\.git$/, "");
  return out.toLowerCase();
}
function sourceKind(location) {
  if (!GIT_URL.test(location)) return "local";
  return normalizeSourceUrl(location) === OFFICIAL_SOURCE ? "official" : "git";
}

// src/formats/json.ts
var JsonSyntaxError = class extends Error {
  line;
  column;
  constructor(message, line, column) {
    super(message);
    this.name = "JsonSyntaxError";
    this.line = line;
    this.column = column;
  }
};
function pointerChild(pointer, key) {
  return `${pointer}/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`;
}
function parseJson(text2) {
  const valueLines = /* @__PURE__ */ new Map();
  const keyLines = /* @__PURE__ */ new Map();
  const duplicateKeys = [];
  let i = text2.charCodeAt(0) === 65279 ? 1 : 0;
  let line = 1;
  let lineStart = i;
  const fail = (message) => {
    throw new JsonSyntaxError(message, line, i - lineStart + 1);
  };
  const skipWhitespace = () => {
    while (i < text2.length) {
      const ch = text2[i];
      if (ch === "\n") {
        line++;
        i++;
        lineStart = i;
      } else if (ch === " " || ch === "	" || ch === "\r") {
        i++;
      } else {
        break;
      }
    }
  };
  const describe = () => i >= text2.length ? "end of file" : `'${text2.charAt(i)}'`;
  const parseString = () => {
    i++;
    let out = "";
    for (; ; ) {
      if (i >= text2.length) fail("Unterminated string");
      const ch = text2.charAt(i);
      if (ch === '"') {
        i++;
        return out;
      }
      if (ch === "\\") {
        const esc = text2.charAt(i + 1);
        const simple = {
          '"': '"',
          "\\": "\\",
          "/": "/",
          b: "\b",
          f: "\f",
          n: "\n",
          r: "\r",
          t: "	"
        };
        const mapped = simple[esc];
        if (mapped !== void 0) {
          out += mapped;
          i += 2;
        } else if (esc === "u") {
          const hex = text2.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Invalid \\u escape");
          out += String.fromCharCode(parseInt(hex, 16));
          i += 6;
        } else {
          i++;
          fail("Invalid escape in string");
        }
      } else if (ch.charCodeAt(0) < 32) {
        fail("Control character in string");
      } else {
        out += ch;
        i++;
      }
    }
  };
  const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const parseValue = (pointer) => {
    skipWhitespace();
    valueLines.set(pointer, line);
    const ch = text2[i];
    if (ch === "{") {
      i++;
      const obj = {};
      skipWhitespace();
      if (text2[i] === "}") {
        i++;
        return obj;
      }
      for (; ; ) {
        skipWhitespace();
        if (text2[i] !== '"')
          fail(`Expected a key in quotes, found ${describe()}`);
        const keyLine = line;
        const key = parseString();
        const child = pointerChild(pointer, key);
        if (Object.hasOwn(obj, key)) duplicateKeys.push(child);
        keyLines.set(child, keyLine);
        skipWhitespace();
        if (text2[i] !== ":")
          fail(`Expected ':' after a key, found ${describe()}`);
        i++;
        Object.defineProperty(obj, key, {
          value: parseValue(child),
          enumerable: true,
          writable: true,
          configurable: true
        });
        skipWhitespace();
        if (text2[i] === ",") {
          i++;
          continue;
        }
        if (text2[i] === "}") {
          i++;
          return obj;
        }
        fail(`Expected ',' or '}', found ${describe()}`);
      }
    }
    if (ch === "[") {
      i++;
      const arr = [];
      skipWhitespace();
      if (text2[i] === "]") {
        i++;
        return arr;
      }
      for (; ; ) {
        arr.push(parseValue(pointerChild(pointer, arr.length)));
        skipWhitespace();
        if (text2[i] === ",") {
          i++;
          continue;
        }
        if (text2[i] === "]") {
          i++;
          return arr;
        }
        fail(`Expected ',' or ']', found ${describe()}`);
      }
    }
    if (ch === '"') return parseString();
    for (const [word, value3] of [
      ["true", true],
      ["false", false],
      ["null", null]
    ]) {
      if (text2.startsWith(word, i)) {
        i += word.length;
        return value3;
      }
    }
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(text2);
    if (match !== null) {
      i += match[0].length;
      return Number(match[0]);
    }
    return fail(`Unexpected ${describe()}`);
  };
  const value2 = parseValue("");
  skipWhitespace();
  if (i < text2.length)
    fail(`Unexpected ${describe()} after the end of the JSON value`);
  return { value: value2, valueLines, keyLines, duplicateKeys };
}

// src/formats/schema.ts
function displayPath(pointer) {
  if (pointer === "") return "the file";
  let out = "";
  for (const raw of pointer.slice(1).split("/")) {
    const part = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (/^\d+$/.test(part)) out += `[${part}]`;
    else if (/^[A-Za-z_$][\w$]*$/.test(part))
      out += out === "" ? part : `.${part}`;
    else out += `[${JSON.stringify(part)}]`;
  }
  return out;
}
function typeName(value2) {
  if (value2 === null) return "null";
  if (Array.isArray(value2)) return "an array";
  if (typeof value2 === "object") return "an object";
  if (typeof value2 === "string") return "a string";
  if (typeof value2 === "number") return "a number";
  if (typeof value2 === "boolean") return "a boolean";
  return typeof value2;
}
function show(value2) {
  return value2 === void 0 ? "undefined" : JSON.stringify(value2);
}
function isRecord(value2) {
  return typeof value2 === "object" && value2 !== null && !Array.isArray(value2);
}
function report(ctx, pointer, opts, message, severity = "error") {
  var _a, _b;
  ctx.issues.push({
    rule: (_a = opts.rule) != null ? _a : ctx.rule,
    severity,
    pointer,
    message,
    fix: (_b = opts.fix) != null ? _b : `Change ${displayPath(pointer)} to ${opts.hint}.`
  });
  return false;
}
function withDescription(schema, opts) {
  return opts.description === void 0 ? schema : { description: opts.description, ...schema };
}
function string(opts) {
  return {
    check(value2, pointer, ctx) {
      if (typeof value2 !== "string" || value2.trim() === "") {
        return report(
          ctx,
          pointer,
          opts,
          typeof value2 === "string" ? `${displayPath(pointer)} is empty; it must be ${opts.hint}.` : `${displayPath(pointer)} is ${typeName(value2)}; it must be ${opts.hint}.`
        );
      }
      const bad = opts.pattern !== void 0 && !opts.pattern.test(value2) || opts.maxLength !== void 0 && value2.length > opts.maxLength || opts.oneLine === true && /[\r\n]/.test(value2);
      if (bad) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${JSON.stringify(value2)}; it must be ${opts.hint}.`
        );
      }
      return true;
    },
    json() {
      const schema = { type: "string", pattern: "\\S" };
      if (opts.pattern !== void 0) schema.pattern = opts.pattern.source;
      if (opts.maxLength !== void 0) schema.maxLength = opts.maxLength;
      if (opts.oneLine === true && opts.pattern === void 0) {
        schema.pattern = "^[^\\r\\n]*\\S[^\\r\\n]*$";
      }
      return withDescription(schema, opts);
    }
  };
}
function constant(value2, opts) {
  return {
    check(actual, pointer, ctx) {
      if (actual !== value2) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${show(actual)}; it must be ${opts.hint}.`
        );
      }
      return true;
    },
    json() {
      return withDescription({ const: value2 }, opts);
    }
  };
}
function oneOf(values, opts) {
  return {
    check(value2, pointer, ctx) {
      if (typeof value2 !== "string" || !values.includes(value2)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${show(value2)}; it must be ${opts.hint}.`
        );
      }
      return true;
    },
    json() {
      return withDescription({ enum: [...values] }, opts);
    }
  };
}
function array(item, opts) {
  return {
    check(value2, pointer, ctx) {
      if (!Array.isArray(value2)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value2)}; it must be ${opts.hint}.`
        );
      }
      let ok = true;
      if (opts.minItems !== void 0 && value2.length < opts.minItems) {
        ok = report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is empty; it must be ${opts.hint}.`
        );
      }
      const seen = /* @__PURE__ */ new Set();
      value2.forEach((element, index) => {
        const child = pointerChild(pointer, index);
        if (!item.check(element, child, ctx)) ok = false;
        if (opts.uniqueBy === void 0) return;
        const key = opts.uniqueBy === true ? element : isRecord(element) ? element[opts.uniqueBy] : void 0;
        if (key === void 0) return;
        if (seen.has(key)) {
          ok = report(
            ctx,
            child,
            {
              ...opts,
              fix: `Remove the second ${JSON.stringify(key)} from ${displayPath(pointer)}.`
            },
            `${displayPath(pointer)} lists ${JSON.stringify(key)} more than once.`
          );
        }
        seen.add(key);
      });
      return ok;
    },
    json() {
      const schema = { type: "array", items: item.json() };
      if (opts.minItems !== void 0) schema.minItems = opts.minItems;
      if (opts.uniqueBy === true) schema.uniqueItems = true;
      return withDescription(schema, opts);
    }
  };
}
function object(opts) {
  return {
    check(value2, pointer, ctx) {
      var _a, _b, _c, _d;
      if (!isRecord(value2)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value2)}; it must be ${opts.hint}.`
        );
      }
      let ok = true;
      for (const [key, field] of Object.entries(opts.fields)) {
        const child = pointerChild(pointer, key);
        if (!Object.hasOwn(value2, key)) {
          if (field.required === true) {
            ok = report(
              ctx,
              pointer,
              { ...opts, fix: `Add the \`${key}\` field.` },
              `${displayPath(child)} is missing; it is required.`
            );
          }
          continue;
        }
        if (!field.schema.check(value2[key], child, ctx)) ok = false;
      }
      for (const key of Object.keys(value2)) {
        if (Object.hasOwn(opts.fields, key)) continue;
        const child = pointerChild(pointer, key);
        const forbiddenFix = (_a = opts.forbidden) == null ? void 0 : _a[key];
        if (forbiddenFix !== void 0) {
          ctx.issues.push({
            rule: (_b = opts.rule) != null ? _b : ctx.rule,
            severity: "error",
            pointer: child,
            atKey: true,
            message: `${displayPath(child)} is not allowed here.`,
            fix: forbiddenFix
          });
          ok = false;
          continue;
        }
        const known = Object.keys(opts.fields).join(", ");
        ctx.issues.push({
          rule: (_c = opts.rule) != null ? _c : ctx.rule,
          severity: opts.unknown,
          pointer: child,
          atKey: true,
          message: `${displayPath(child)} is not a known field (known: ${known}).`,
          fix: (_d = opts.unknownFix) != null ? _d : `Remove \`${key}\` or correct its spelling.`
        });
        if (opts.unknown === "error") ok = false;
      }
      return ok;
    },
    json() {
      var _a;
      const properties = {};
      const required2 = [];
      for (const [key, field] of Object.entries(opts.fields)) {
        properties[key] = field.schema.json();
        if (field.required === true) required2.push(key);
      }
      const schema = {
        type: "object",
        properties,
        additionalProperties: opts.unknown === "warning"
      };
      if (required2.length > 0) schema.required = required2;
      for (const key of Object.keys((_a = opts.forbidden) != null ? _a : {})) {
        properties[key] = false;
      }
      return withDescription(schema, opts);
    }
  };
}
function record(valueSchema, opts) {
  return {
    check(value2, pointer, ctx) {
      var _a, _b, _c;
      if (!isRecord(value2)) {
        return report(
          ctx,
          pointer,
          opts,
          `${displayPath(pointer)} is ${typeName(value2)}; it must be ${opts.hint}.`
        );
      }
      let ok = true;
      for (const [key, element] of Object.entries(value2)) {
        const child = pointerChild(pointer, key);
        if (opts.key.pattern !== void 0 && !opts.key.pattern.test(key)) {
          ctx.issues.push({
            rule: (_b = (_a = opts.key.rule) != null ? _a : opts.rule) != null ? _b : ctx.rule,
            severity: "error",
            pointer: child,
            atKey: true,
            message: `The key ${JSON.stringify(key)} in ${displayPath(pointer)} is not valid; keys must be ${opts.key.hint}.`,
            fix: (_c = opts.key.fix) != null ? _c : `Rename the key to ${opts.key.hint}.`
          });
          ok = false;
        }
        if (!valueSchema.check(element, child, ctx)) ok = false;
      }
      return ok;
    },
    json() {
      const schema = {
        type: "object",
        additionalProperties: valueSchema.json()
      };
      if (opts.key.pattern !== void 0) {
        schema.propertyNames = { pattern: opts.key.pattern.source };
      }
      return withDescription(schema, opts);
    }
  };
}
function validate(schema, value2, rule) {
  const ctx = { issues: [], rule };
  schema.check(value2, "", ctx);
  return ctx.issues;
}

// src/formats/facts.ts
var FACTS_PATH = ".agents/project/facts.json";
var UNKNOWN_FIX = "Use a key from keelson's fixed set; skills cannot require other keys.";
var value = (hint) => string({ hint });
var path = string({ hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH });
function group(hint, keys) {
  const fields2 = {};
  for (const [key, schema] of Object.entries(keys)) fields2[key] = { schema };
  return {
    schema: object({
      hint,
      unknown: "warning",
      unknownFix: UNKNOWN_FIX,
      fields: fields2
    })
  };
}
var groups = {
  project: group("an object with name and kind", {
    name: value("the project's name"),
    kind: value("what kind of project it is")
  }),
  language: group("an object with prose and ui", {
    prose: value("a language code such as en"),
    ui: value("a language code such as en")
  }),
  stack: group("an object with packageManager and manifests", {
    packageManager: value("the package manager's name"),
    manifests: array(path, {
      hint: "a list of manifest paths",
      uniqueBy: true
    })
  }),
  commands: group("an object of commands", {
    install: value("a command"),
    dev: value("a command"),
    build: value("a command"),
    test: value("a command"),
    lint: value("a command"),
    format: value("a command")
  }),
  tracker: group("an object with type and cli", {
    type: value("the issue tracker host, such as github"),
    cli: value("the tracker's command-line tool")
  }),
  docs: {
    schema: record(path, {
      hint: "a map of long-fact names to paths",
      key: { hint: NAME_HINT, pattern: NAME }
    })
  }
};
var workspace = object({
  hint: "an object of facts for this workspace",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  forbidden: {
    schema: "Remove `schema`; only the root of the facts file has a format number.",
    workspaces: "Move these workspaces to the root `workspaces`; workspaces do not nest."
  },
  fields: groups
});
var factsSchema = object({
  hint: "a facts object",
  unknown: "warning",
  unknownFix: UNKNOWN_FIX,
  description: "keelson facts file (.agents/project/facts.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`
      })
    },
    ...groups,
    workspaces: {
      schema: record(workspace, {
        hint: "a map of workspace paths to facts",
        key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH }
      })
    }
  }
});

// src/formats/install-paths.ts
var SKILLS_FOLDER = ".agents/skills";
var HOOKS_FOLDER = ".agents/keelson/hooks";
var CHECKS_FOLDER = ".agents/keelson/checks";
function bareName(name) {
  return name.slice(name.indexOf("/") + 1);
}
function underPack(folder, top, name, path2) {
  if (!path2.startsWith(`${top}/`))
    throw new Error(`${path2} is not a file under ${top}/.`);
  return `${folder}/${bareName(name)}/${path2.slice(top.length + 1)}`;
}
function installedHookModule(name, module) {
  return underPack(HOOKS_FOLDER, "hooks", name, module);
}
function installedCheckScript(name, script) {
  return underPack(CHECKS_FOLDER, "checks", name, script);
}

// src/formats/keelson-files.ts
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// src/formats/manifest.ts
var nameSchema = (what) => string({
  hint: NAME_HINT,
  pattern: NAME,
  maxLength: NAME_MAX_LENGTH,
  rule: "name-invalid",
  fix: `Rename the ${what} to lowercase letters and digits joined by single hyphens.`
});
var text = (hint, description) => string({
  hint,
  oneLine: true,
  ...description === void 0 ? {} : { description }
});
var strings = (hint, item, minItems) => array(item, {
  hint,
  uniqueBy: true,
  ...minItems === void 0 ? {} : { minItems }
});
var factNeedsSchema = object({
  hint: "an object with requires, reads and writes",
  unknown: "error",
  fields: {
    requires: {
      schema: strings(
        "a list of short fact keys",
        oneOf(SHORT_FACT_KEYS, {
          hint: `one of the short fact keys (${SHORT_FACT_KEYS.join(", ")})`,
          fix: "Use a key from the fixed set in the project layer, or name the need as a long fact in facts.reads."
        })
      )
    },
    reads: {
      schema: strings(
        "a list of facts read when present: long-fact names and short fact keys",
        string({
          hint: "a long-fact name, or a short fact key such as commands.lint",
          pattern: READS_ENTRY,
          maxLength: NAME_MAX_LENGTH,
          fix: "Write a long-fact name in lowercase letters and digits joined by hyphens, or a short fact key from the fixed set."
        })
      )
    },
    writes: {
      schema: strings(
        "a list of long-fact names the pack's skills write and register",
        string({
          hint: "a long-fact name such as testing-conventions",
          pattern: NAME,
          maxLength: NAME_MAX_LENGTH,
          fix: "Write a long-fact name in lowercase letters and digits joined by hyphens; short facts cannot be listed here."
        })
      )
    }
  }
});
var pattern = (hint, value2) => string({ hint, pattern: value2 });
var dependencies = (what) => strings(
  `a list of packs this pack ${what}`,
  string({
    hint: DEPENDENCY_HINT,
    pattern: DEPENDENCY,
    rule: "dependency-name",
    fix: 'Name a pack from the same source ("grilling") or from the official catalog ("official/grilling").'
  })
);
var skill = object({
  hint: 'a skill entry such as { "name": "tdd", "invocation": "auto" }',
  unknown: "error",
  fields: {
    name: { required: true, schema: nameSchema("skill") },
    invocation: {
      required: true,
      schema: oneOf(["auto", "manual"], { hint: '"auto" or "manual"' })
    },
    overlaps: {
      schema: strings(
        "a list of skill names whose overlap is acknowledged",
        nameSchema("skill")
      )
    }
  }
});
var hookEntrySchema = object({
  hint: "a hook entry with an id, an event and a module",
  unknown: "error",
  fields: {
    id: { required: true, schema: nameSchema("hook id") },
    event: {
      required: true,
      schema: oneOf(["before-shell-command", "after-file-edit"], {
        hint: '"before-shell-command" or "after-file-edit"'
      })
    },
    module: {
      required: true,
      schema: pattern(
        'a .mjs file under hooks/, such as "hooks/name.mjs"',
        HOOK_MODULE
      )
    },
    match: {
      schema: strings("a list of file patterns", text("a file pattern"), 1)
    }
  }
});
var mcpEntrySchema = object({
  hint: "an MCP entry with a name and a command",
  unknown: "error",
  fields: {
    name: { required: true, schema: nameSchema("MCP server") },
    command: {
      required: true,
      schema: text("the command that starts the server")
    },
    args: {
      schema: array(string({ hint: "a string" }), {
        hint: "a list of strings"
      })
    },
    env: {
      schema: strings(
        "a list of environment variable names",
        string({
          hint: "an environment variable name, not a value",
          pattern: ENV_NAME,
          rule: "mcp-env-value",
          fix: "Replace the value with the variable's name; values come from each user's environment."
        })
      )
    }
  }
});
var checkEntrySchema = object({
  hint: "a check entry with an id, a script and a description",
  unknown: "error",
  fields: {
    id: { required: true, schema: nameSchema("check id") },
    script: {
      required: true,
      schema: pattern(
        'a .mjs file under checks/, such as "checks/name.mjs"',
        CHECK_SCRIPT
      )
    },
    description: {
      required: true,
      schema: text("one line describing the rule the check enforces")
    }
  }
});
var origin = object({
  hint: "an origin object",
  unknown: "error",
  fields: {
    repository: {
      required: true,
      schema: pattern("the upstream repository's git URL", GIT_URL)
    },
    path: {
      required: true,
      schema: pattern(RELATIVE_PATH_HINT, RELATIVE_PATH)
    },
    commit: { required: true, schema: pattern(COMMIT_HINT, COMMIT) },
    license: { required: true, schema: pattern(SPDX_HINT, SPDX) },
    modified: {
      required: true,
      schema: constant(true, {
        hint: "true: adapted files are always modified"
      })
    },
    licenseFile: {
      required: true,
      schema: pattern(
        `the path of the upstream license text: ${RELATIVE_PATH_HINT}`,
        RELATIVE_PATH
      )
    },
    noticeFile: {
      schema: pattern(
        `the path of the upstream NOTICE file: ${RELATIVE_PATH_HINT}`,
        RELATIVE_PATH
      )
    }
  }
});
var manifestSchema = object({
  hint: "a pack manifest object",
  unknown: "error",
  description: "keelson pack manifest (pack.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`
      })
    },
    name: { required: true, schema: nameSchema("pack") },
    version: { required: true, schema: pattern(SEMVER_HINT, SEMVER) },
    description: {
      required: true,
      schema: text("one sentence for people, on one line")
    },
    license: { required: true, schema: pattern(SPDX_HINT, SPDX) },
    skills: {
      schema: array(skill, {
        hint: "a list of skill entries",
        uniqueBy: "name"
      })
    },
    rules: {
      schema: strings(
        'a list of rule files such as "rules/testing.md"',
        string({
          hint: 'a rule file such as "rules/testing.md"',
          pattern: RULE_FILE,
          rule: "name-invalid",
          fix: "Name the rule file rules/<name>.md, with a lowercase hyphenated name."
        })
      )
    },
    hooks: {
      schema: array(hookEntrySchema, {
        hint: "a list of hook entries",
        uniqueBy: "id"
      })
    },
    mcp: {
      schema: array(mcpEntrySchema, {
        hint: "a list of MCP entries",
        uniqueBy: "name"
      })
    },
    checks: {
      schema: array(checkEntrySchema, {
        hint: "a list of check entries",
        uniqueBy: "id"
      })
    },
    facts: { schema: factNeedsSchema },
    requires: { schema: dependencies("cannot work without") },
    suggests: { schema: dependencies("suggests") },
    detect: {
      schema: array(
        object({
          hint: 'a hint such as { "anyFile": ["package.json"] }',
          unknown: "error",
          fields: {
            anyFile: {
              required: true,
              schema: strings("a list of paths", text("a path"), 1)
            }
          }
        }),
        { hint: "a list of detect hints" }
      )
    },
    stack: {
      schema: strings(
        "a list of stack or tool names",
        text("a stack or tool name")
      )
    },
    origin: { schema: origin },
    minKeelson: { schema: pattern(SEMVER_HINT, SEMVER) }
  }
});

// src/formats/config.ts
var namespaced = string({ hint: NAMESPACED_HINT, pattern: NAMESPACED });
var namespacedKey = { hint: NAMESPACED_HINT, pattern: NAMESPACED };
var configSchema = object({
  hint: "a keelson file object",
  unknown: "error",
  description: "keelson file (.agents/keelson/config.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`
      })
    },
    agents: {
      required: true,
      schema: array(nameSchema("agent id"), {
        hint: "a list of agent ids",
        uniqueBy: true
      })
    },
    sources: {
      required: true,
      schema: record(string({ hint: "a git URL or a local folder path" }), {
        hint: "a map of source names to URLs",
        key: { hint: NAME_HINT, pattern: NAME, rule: "name-invalid" }
      })
    },
    bundles: {
      schema: record(
        object({
          hint: "an object with the declined packs",
          unknown: "error",
          fields: {
            declined: {
              schema: array(namespaced, {
                hint: "a list of declined packs",
                uniqueBy: true
              })
            }
          }
        }),
        { hint: "a map of subscribed bundles", key: namespacedKey }
      )
    },
    packs: {
      schema: array(namespaced, {
        hint: "a list of packs added directly",
        uniqueBy: true
      })
    },
    pinned: {
      schema: record(string({ hint: SEMVER_HINT, pattern: SEMVER }), {
        hint: "a map of pinned packs to versions",
        key: namespacedKey
      })
    }
  }
});
function semantic(value2) {
  var _a, _b, _c, _d;
  const config = value2;
  const issues = [];
  const official = config.sources.official;
  if (official !== void 0 && normalizeSourceUrl(official) !== OFFICIAL_SOURCE) {
    issues.push({
      rule: "config-official-source",
      severity: "error",
      pointer: "/sources/official",
      message: `The name "official" is reserved for the official catalog, but it points at ${official}.`,
      fix: "Give this source another name; official must be https://github.com/keelson-sh/keelson-catalog."
    });
  }
  const check = (name, pointer, atKey) => {
    var _a2;
    const namespace = (_a2 = name.split("/")[0]) != null ? _a2 : "";
    if (Object.hasOwn(config.sources, namespace)) return;
    issues.push({
      rule: "config-unknown-source",
      severity: "error",
      pointer,
      atKey,
      message: `${name} names the source "${namespace}", which is not in sources.`,
      fix: `Add the source "${namespace}" to sources, or correct the name.`
    });
  };
  const escape = (key) => key.replaceAll("~", "~0").replaceAll("/", "~1");
  for (const [name, entry] of Object.entries((_a = config.bundles) != null ? _a : {})) {
    check(name, `/bundles/${escape(name)}`, true);
    (_b = entry.declined) == null ? void 0 : _b.forEach((pack, i) => {
      check(pack, `/bundles/${escape(name)}/declined/${i}`, false);
    });
  }
  (_c = config.packs) == null ? void 0 : _c.forEach((pack, i) => {
    check(pack, `/packs/${i}`, false);
  });
  for (const name of Object.keys((_d = config.pinned) != null ? _d : {})) {
    check(name, `/pinned/${escape(name)}`, true);
  }
  return issues;
}
var configKind = {
  label: "keelson file",
  rule: "config-field",
  schema: configSchema,
  semantic
};

// src/formats/semver.ts
function parse(version2) {
  if (!SEMVER.test(version2)) {
    throw new Error(`"${version2}" is not a semantic version.`);
  }
  const withoutBuild = version2.split("+")[0];
  const dash = withoutBuild.indexOf("-");
  const core = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
  const prerelease = dash === -1 ? [] : withoutBuild.slice(dash + 1).split(".");
  return { core: core.split(".").map(BigInt), prerelease };
}
function compareIdentifiers(a, b) {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);
  if (aNumeric && bNumeric) {
    const diff = BigInt(a) - BigInt(b);
    return diff === 0n ? 0 : diff < 0n ? -1 : 1;
  }
  if (aNumeric) return -1;
  if (bNumeric) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}
function compareVersions(a, b) {
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = left.core[i] - right.core[i];
    if (diff !== 0n) return diff < 0n ? -1 : 1;
  }
  const leftRelease = left.prerelease.length === 0;
  const rightRelease = right.prerelease.length === 0;
  if (leftRelease || rightRelease) {
    return Number(leftRelease) - Number(rightRelease);
  }
  const length = Math.min(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < length; i++) {
    const order = compareIdentifiers(
      left.prerelease[i],
      right.prerelease[i]
    );
    if (order !== 0) return order;
  }
  return left.prerelease.length - right.prerelease.length;
}

// src/formats/document.ts
function locate(parsed, issue) {
  var _a, _b;
  const lines = issue.atKey === true ? parsed.keyLines : parsed.valueLines;
  return (_b = (_a = lines.get(issue.pointer)) != null ? _a : parsed.valueLines.get(issue.pointer)) != null ? _b : 1;
}
function minKeelsonIssue(kind, value2, cliVersion) {
  const needed = value2.minKeelson;
  if (typeof needed !== "string" || !SEMVER.test(needed)) return void 0;
  if (compareVersions(needed, cliVersion) <= 0) return void 0;
  return {
    rule: "min-keelson",
    severity: "error",
    pointer: "/minKeelson",
    message: `This ${kind.label} needs keelson ${needed} or later; this keelson is ${cliVersion}.`,
    fix: `Update keelson to ${needed} or later.`
  };
}
function checkValue(kind, value2, cliVersion) {
  if (kind.minKeelson === true && cliVersion === void 0) {
    throw new Error(`Checking a ${kind.label} needs the CLI's version.`);
  }
  if (typeof value2 === "object" && value2 !== null && !Array.isArray(value2)) {
    const record2 = value2;
    const schema = record2.schema;
    if (typeof schema === "number" && Number.isInteger(schema) && schema > KNOWN_SCHEMA) {
      return [
        {
          rule: "schema-version",
          severity: "error",
          pointer: "/schema",
          message: `This ${kind.label} uses format ${schema}; this keelson knows format ${KNOWN_SCHEMA} only.`,
          fix: "Upgrade keelson to a version that knows this format."
        }
      ];
    }
    if (cliVersion !== void 0 && kind.minKeelson === true) {
      const issue = minKeelsonIssue(kind, record2, cliVersion);
      if (issue !== void 0) return [issue];
    }
  }
  const issues = validate(kind.schema, value2, kind.rule);
  if (kind.semantic !== void 0 && !issues.some((issue) => issue.severity === "error") && typeof value2 === "object" && value2 !== null) {
    issues.push(...kind.semantic(value2));
  }
  return issues;
}
function checkText(kind, text2, cliVersion) {
  let parsed;
  try {
    parsed = parseJson(text2);
  } catch (error) {
    if (!(error instanceof JsonSyntaxError)) throw error;
    return {
      value: void 0,
      valid: false,
      issues: [
        {
          rule: "json-syntax",
          severity: "error",
          pointer: "",
          line: error.line,
          message: `The ${kind.label} is not valid JSON: ${error.message} at line ${error.line}, column ${error.column}.`,
          fix: "Fix the JSON syntax; keelson's files allow no comments or trailing commas."
        }
      ]
    };
  }
  const issues = parsed.duplicateKeys.map((pointer) => {
    var _a;
    return {
      rule: "json-duplicate-key",
      severity: "error",
      pointer,
      atKey: true,
      line: (_a = parsed.keyLines.get(pointer)) != null ? _a : 1,
      message: `The key ${JSON.stringify(pointer.split("/").at(-1))} appears more than once in the same object.`,
      fix: "Keep one of the duplicate keys."
    };
  });
  for (const issue of checkValue(kind, parsed.value, cliVersion)) {
    issues.push({ ...issue, line: locate(parsed, issue) });
  }
  issues.sort((a, b) => a.line - b.line);
  return {
    value: parsed.value,
    issues,
    valid: !issues.some((issue) => issue.severity === "error")
  };
}

// src/formats/lockfile.ts
var hash = string({ hint: HASH_HINT, pattern: HASH });
var commit = string({ hint: COMMIT_HINT, pattern: COMMIT });
var version = string({ hint: SEMVER_HINT, pattern: SEMVER });
var namespaced2 = string({ hint: NAMESPACED_HINT, pattern: NAMESPACED });
var namespacedKey2 = { hint: NAMESPACED_HINT, pattern: NAMESPACED };
var idFields = {
  version: { required: true, schema: version },
  commit: { required: true, schema: commit },
  hash: { required: true, schema: hash }
};
var listFields = {
  requires: {
    schema: array(namespaced2, {
      hint: "a list of required packs, each as <source>/<pack>",
      minItems: 1,
      uniqueBy: true
    })
  },
  mcp: {
    schema: array(mcpEntrySchema, {
      hint: "a list of MCP entries, as the pack's manifest gives them",
      minItems: 1,
      uniqueBy: "name"
    })
  },
  hooks: {
    schema: array(hookEntrySchema, {
      hint: "a list of hook entries, as the pack's manifest gives them",
      minItems: 1,
      uniqueBy: "id"
    })
  },
  checks: {
    schema: array(checkEntrySchema, {
      hint: "a list of check entries, as the pack's manifest gives them",
      minItems: 1,
      uniqueBy: "id"
    })
  },
  facts: { schema: factNeedsSchema }
};
var filesField = {
  required: true,
  schema: record(hash, {
    hint: "a map of installed paths to file hashes",
    key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH }
  })
};
var lockfileSchema = object({
  hint: "a lockfile object",
  unknown: "error",
  description: "keelson lockfile (.agents/keelson/lock.json), format 1.",
  fields: {
    schema: {
      required: true,
      schema: constant(KNOWN_SCHEMA, {
        hint: `the format number ${KNOWN_SCHEMA}`
      })
    },
    writtenBy: {
      required: true,
      schema: string({
        hint: '"keelson <version>", such as "keelson 1.4.0"',
        pattern: WRITTEN_BY
      })
    },
    agentTable: {
      required: true,
      schema: string({ hint: "a date such as 2026-12-15", pattern: DATE })
    },
    packs: {
      required: true,
      schema: record(
        object({
          hint: "a locked pack entry",
          unknown: "error",
          fields: {
            ...idFields,
            via: { schema: namespaced2 },
            ...listFields,
            consent: {
              schema: object({
                hint: "a consent object with the date and the agreed scripts",
                unknown: "error",
                fields: {
                  date: {
                    required: true,
                    schema: string({
                      hint: "a date such as 2026-12-15",
                      pattern: DATE
                    })
                  },
                  scripts: {
                    required: true,
                    schema: record(hash, {
                      hint: "a map of installed script paths to file hashes",
                      key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH }
                    })
                  }
                }
              })
            },
            files: filesField
          }
        }),
        { hint: "a map of installed packs", key: namespacedKey2 }
      )
    },
    bundles: {
      schema: record(
        object({
          hint: "a locked bundle entry",
          unknown: "error",
          fields: {
            version: { required: true, schema: version },
            commit: { required: true, schema: commit }
          }
        }),
        { hint: "a map of subscribed bundles", key: namespacedKey2 }
      )
    },
    forks: {
      schema: record(
        object({
          hint: "a fork entry",
          unknown: "error",
          fields: {
            from: { required: true, schema: namespaced2 },
            ...idFields,
            ...listFields,
            files: filesField
          }
        }),
        { hint: "a map of forks", key: { hint: NAME_HINT, pattern: NAME } }
      )
    },
    adapters: {
      schema: record(hash, {
        hint: "a map of generated files and entries to hashes",
        key: {
          // A path, or a path and `#<entry>` for a keelson block or config
          // entry inside a project-owned file, as in "AGENTS.md#keelson".
          hint: `${RELATIVE_PATH_HINT}, optionally followed by #<entry>`,
          pattern: RELATIVE_PATH
        }
      })
    },
    notInstalled: {
      schema: record(
        array(
          oneOf(CONTENT_TYPES, {
            hint: `a content type (${CONTENT_TYPES.join(", ")})`
          }),
          { hint: "a list of content types", uniqueBy: true }
        ),
        {
          hint: "a map of agent ids to content types",
          key: { hint: NAME_HINT, pattern: NAME }
        }
      )
    }
  }
});
var lockfileKind = {
  label: "lockfile",
  rule: "lock-field",
  schema: lockfileSchema
};
function contentOwners(lock) {
  var _a;
  const sorted2 = (record2) => Object.keys(record2).sort().map((name) => [name, record2[name]]);
  return [...sorted2(lock.packs), ...sorted2((_a = lock.forks) != null ? _a : {})];
}

// src/formats/keelson-files.ts
var CONFIG_PATH = ".agents/keelson/config.json";
var LOCKFILE_PATH = ".agents/keelson/lock.json";
var RUNNER_PATH = ".agents/keelson/runner.mjs";
function readDocument(root, path2, kind) {
  let text2;
  try {
    text2 = readFileSync(join(root, path2), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      return { state: "missing", path: path2 };
    }
    throw error;
  }
  const result = checkText(kind, text2);
  if (!result.valid) return { state: "invalid", path: path2, issues: result.issues };
  return {
    state: "valid",
    path: path2,
    value: result.value,
    issues: result.issues
  };
}
function readConfig(root) {
  return readDocument(root, CONFIG_PATH, configKind);
}
function readLockfile(root) {
  return readDocument(root, LOCKFILE_PATH, lockfileKind);
}
function isMap(value2) {
  return value2 instanceof Map;
}
function write(value2, indent) {
  const inner = `${indent}  `;
  if (isMap(value2)) {
    if (value2.size === 0) return "{}";
    const members = [...value2].map(
      ([key, member]) => `${inner}${JSON.stringify(key)}: ${write(member, inner)}`
    );
    return `{
${members.join(",\n")}
${indent}}`;
  }
  if (Array.isArray(value2)) {
    if (value2.length === 0) return "[]";
    const items = value2.map((item) => `${inner}${write(item, inner)}`);
    return `[
${items.join(",\n")}
${indent}]`;
  }
  return JSON.stringify(value2);
}
function render(value2) {
  return `${write(value2, "")}
`;
}
function fields(entries) {
  const out = /* @__PURE__ */ new Map();
  for (const [key, value2] of entries) {
    if (value2 !== void 0) out.set(key, value2);
  }
  return out;
}
function sorted(record2, convert) {
  if (record2 === void 0) return void 0;
  const keys = Object.keys(record2).sort(
    (a, b) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
  );
  return new Map(keys.map((key) => [key, convert(record2[key])]));
}
var asIs = (value2) => value2;
var list = (values) => values;
function lockedPack(pack) {
  return fields(entryFields(pack));
}
function lockedFork(fork) {
  return fields([["from", fork.from], ...entryFields(fork)]);
}
function entryFields(pack) {
  var _a, _b, _c;
  const { consent, via } = "from" in pack ? {} : pack;
  return [
    ["version", pack.version],
    ["commit", pack.commit],
    ["hash", pack.hash],
    ["via", via],
    ["requires", pack.requires],
    [
      "mcp",
      (_a = pack.mcp) == null ? void 0 : _a.map(
        (entry) => fields([
          ["name", entry.name],
          ["command", entry.command],
          ["args", entry.args],
          ["env", entry.env]
        ])
      )
    ],
    [
      "hooks",
      (_b = pack.hooks) == null ? void 0 : _b.map(
        (hook2) => fields([
          ["id", hook2.id],
          ["event", hook2.event],
          ["module", hook2.module],
          ["match", hook2.match]
        ])
      )
    ],
    [
      "checks",
      (_c = pack.checks) == null ? void 0 : _c.map(
        (check) => fields([
          ["id", check.id],
          ["script", check.script],
          ["description", check.description]
        ])
      )
    ],
    [
      "facts",
      pack.facts === void 0 ? void 0 : fields([
        ["requires", pack.facts.requires],
        ["reads", pack.facts.reads],
        ["writes", pack.facts.writes]
      ])
    ],
    ["files", sorted(pack.files, asIs)],
    [
      "consent",
      consent === void 0 ? void 0 : fields([
        ["date", consent.date],
        ["scripts", sorted(consent.scripts, asIs)]
      ])
    ]
  ];
}
function renderLockfile(lock) {
  return render(
    fields([
      ["schema", lock.schema],
      ["writtenBy", lock.writtenBy],
      ["agentTable", lock.agentTable],
      ["packs", sorted(lock.packs, lockedPack)],
      [
        "bundles",
        sorted(
          lock.bundles,
          (bundle) => fields([
            ["version", bundle.version],
            ["commit", bundle.commit]
          ])
        )
      ],
      ["forks", sorted(lock.forks, lockedFork)],
      ["adapters", sorted(lock.adapters, asIs)],
      ["notInstalled", sorted(lock.notInstalled, list)]
    ])
  );
}

// src/formats/project-files.ts
import { readFileSync as readFileSync2 } from "node:fs";
import { join as join2 } from "node:path";
var PROJECT_FOLDER = ".agents/project";
var PROJECT_HOOKS_PATH = `${PROJECT_FOLDER}/hooks.json`;
var PROJECT_CHECKS_PATH = `${PROJECT_FOLDER}/checks.json`;
var PROJECT_MCP_PATH = `${PROJECT_FOLDER}/mcp.json`;
var PROJECT_LABEL = "project";
var PROJECT_HOOKS = {
  path: PROJECT_HOOKS_PATH,
  kind: {
    label: "project's hooks file",
    rule: "project-file-field",
    schema: array(hookEntrySchema, {
      hint: "a list of hook entries",
      uniqueBy: "id"
    })
  }
};
var PROJECT_CHECKS = {
  path: PROJECT_CHECKS_PATH,
  kind: {
    label: "project's checks file",
    rule: "project-file-field",
    schema: array(checkEntrySchema, {
      hint: "a list of check entries",
      uniqueBy: "id"
    })
  }
};
var PROJECT_MCP = {
  path: PROJECT_MCP_PATH,
  kind: {
    label: "project's MCP file",
    rule: "project-file-field",
    schema: array(mcpEntrySchema, {
      hint: "a list of MCP entries",
      uniqueBy: "name"
    })
  }
};
function checkProjectFile(file, text2) {
  if (text2 === void 0) return { state: "missing", path: file.path };
  const result = checkText(file.kind, text2);
  if (!result.valid)
    return { state: "invalid", path: file.path, issues: result.issues };
  return {
    state: "valid",
    path: file.path,
    value: result.value,
    issues: result.issues
  };
}
function readProjectFile(root, file) {
  let text2;
  try {
    text2 = readFileSync2(join2(root, file.path), "utf8");
  } catch (error) {
    if (error.code === "ENOENT")
      return { state: "missing", path: file.path };
    throw error;
  }
  return checkProjectFile(file, text2);
}
function projectScript(path2) {
  return `${PROJECT_FOLDER}/${path2}`;
}

// src/runner/glob.ts
import { isAbsolute, relative, sep } from "node:path";
function closingBrace(pattern2, open) {
  let depth = 0;
  for (let i = open; i < pattern2.length; i += 1) {
    if (pattern2[i] === "{") depth += 1;
    else if (pattern2[i] === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function alternatives(text2) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text2.length; i += 1) {
    if (text2[i] === "{") depth += 1;
    else if (text2[i] === "}") depth -= 1;
    else if (text2[i] === "," && depth === 0) {
      parts.push(text2.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text2.slice(start));
  return parts;
}
function source(pattern2, atStart) {
  let out = "";
  let i = 0;
  while (i < pattern2.length) {
    const char = pattern2[i];
    const atName = i === 0 ? atStart : pattern2[i - 1] === "/";
    if (char === "*") {
      let end = i;
      while (pattern2[end] === "*") end += 1;
      const double = end - i > 1 && atName;
      if (double && pattern2[end] === "/") {
        out += "(?:.*/)?";
        i = end + 1;
      } else if (double && end === pattern2.length) {
        out += ".*";
        i = end;
      } else {
        out += "[^/]*";
        i = end;
      }
      continue;
    }
    if (char === "?") {
      out += "[^/]";
      i += 1;
      continue;
    }
    if (char === "{") {
      const close = closingBrace(pattern2, i);
      if (close !== -1) {
        const options = alternatives(pattern2.slice(i + 1, close));
        out += `(?:${options.map((option) => source(option, atName)).join("|")})`;
        i = close + 1;
        continue;
      }
    }
    out += char.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    i += 1;
  }
  return out;
}
function matchesGlob(path2, pattern2) {
  return new RegExp(`^${source(pattern2, true)}$`).test(path2);
}
function repositoryPath(root, file, paths = { isAbsolute, relative, sep }) {
  const inside = paths.relative(root, file);
  if (inside === "" || inside === ".." || inside.startsWith(`..${paths.sep}`) || paths.isAbsolute(inside))
    return void 0;
  return inside.split(paths.sep).join("/");
}

// src/runner/hook-module.ts
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
var HOOK_TIME_LIMIT_MS = 1e4;
var WORKER = `
import("node:worker_threads").then(({ parentPort, workerData }) => {
  const post = (message) => {
    try {
      parentPort.postMessage(message);
    } catch {
      parentPort.postMessage({ kind: "returned", value: undefined });
    }
  };
  return import(workerData.url)
    .then(async (module) => {
      const names = Object.keys(module);
      const run = names.length === 1 ? module[names[0]] : undefined;
      if (typeof run !== "function") return post({ kind: "no-function" });
      post({ kind: "returned", value: await run(workerData.input) });
    })
    .catch((error) =>
      post({
        kind: "threw",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
});
`;
function runHookModule(file, input, limitMs = HOOK_TIME_LIMIT_MS) {
  if (!existsSync(file)) return Promise.resolve({ kind: "missing" });
  return new Promise((resolve6) => {
    let settled = false;
    const worker = new Worker(WORKER, {
      eval: true,
      workerData: { url: pathToFileURL(file).href, input },
      stdout: true,
      stderr: true
    });
    worker.stdout.resume();
    worker.stderr.resume();
    const settle = (run) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve6(run);
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      settle({ kind: "timeout" });
    }, limitMs);
    worker.on("message", (message) => {
      settle(message);
    });
    worker.on("error", (error) => {
      settle({ kind: "threw", message: error.message });
    });
    worker.on("exit", () => {
      settle({ kind: "threw", message: "it ended without returning" });
    });
  });
}
function hasKeys(value2, keys) {
  const own = Object.keys(value2);
  return own.length === keys.length && keys.every((key) => own.includes(key));
}
function isText(value2) {
  return typeof value2 === "string" && value2.trim() !== "";
}
function hookDecision(event, value2) {
  if (typeof value2 !== "object" || value2 === null || Array.isArray(value2))
    return void 0;
  const fields2 = value2;
  if (fields2.decision === "allow" && hasKeys(value2, ["decision"]))
    return { decision: "allow" };
  if (event === "before-shell-command" && fields2.decision === "block" && hasKeys(value2, ["decision", "reason"]) && isText(fields2.reason))
    return { decision: "block", reason: fields2.reason };
  if (event === "after-file-edit" && fields2.decision === "feedback" && hasKeys(value2, ["decision", "message"]) && isText(fields2.message))
    return { decision: "feedback", message: fields2.message };
  return void 0;
}

// src/runner/checks.ts
var CHECK_TIME_LIMIT_MS = 6e4;
function isText2(value2) {
  return typeof value2 === "string" && value2.trim() !== "";
}
function checkFindings(value2) {
  if (!Array.isArray(value2)) return void 0;
  const findings = [];
  for (const item of value2) {
    if (typeof item !== "object" || item === null || Array.isArray(item))
      return void 0;
    const fields2 = item;
    const extra = Object.keys(fields2).filter(
      (key) => key !== "file" && key !== "line" && key !== "message"
    );
    if (extra.length > 0 || !isText2(fields2.file) || !isText2(fields2.message))
      return void 0;
    const line = fields2.line;
    if (line === void 0) {
      findings.push({ file: fields2.file, message: fields2.message });
    } else if (Number.isInteger(line) && line > 0) {
      findings.push({
        file: fields2.file,
        line,
        message: fields2.message
      });
    } else {
      return void 0;
    }
  }
  return findings;
}
function stagedFiles(root, env) {
  const result = spawnSync(
    "git",
    [
      "diff",
      "--cached",
      "--name-only",
      "-z",
      "--diff-filter=d",
      "--relative",
      "--ignore-submodules=all"
    ],
    { cwd: root, env, encoding: "utf8" }
  );
  if (result.error !== void 0 || result.status !== 0) return void 0;
  return result.stdout.split("\0").filter((name) => name !== "");
}
function readFacts(root) {
  let text2;
  try {
    text2 = readFileSync3(join3(root, FACTS_PATH), "utf8");
  } catch (error) {
    const { code, message } = error;
    if (code === "ENOENT") return { kind: "facts", value: {} };
    return { kind: "unreadable", reason: code != null ? code : message };
  }
  try {
    return { kind: "facts", value: JSON.parse(text2) };
  } catch {
    return { kind: "not-json" };
  }
}
function failureMessage(run, limitMs) {
  switch (run.kind) {
    case "missing":
      return "The check's script is missing from the repository, so the check did not run.";
    case "timeout":
      return `The check ran over its ${limitMs / 1e3}-second limit and was stopped.`;
    case "threw":
      return `The check failed: ${run.message}`;
    case "no-function":
      return "The check's script does not export one function, so the check did not run.";
    case "returned":
      return "The check returned something other than a list of findings in the pack format.";
  }
}
function failureOf(run) {
  return run.kind === "returned" ? "invalid-return" : run.kind;
}
async function runChecks(io) {
  var _a, _b;
  const lock = readLockfile(io.root);
  if (lock.state === "missing")
    return {
      kind: "error",
      message: `The repository has no lockfile (${LOCKFILE_PATH}), so no check ran.`
    };
  if (lock.state === "invalid")
    return {
      kind: "error",
      message: `The lockfile (${LOCKFILE_PATH}) is not valid, so no check ran; keelson verify lists what is wrong.`
    };
  let project;
  try {
    project = readProjectFile(io.root, PROJECT_CHECKS);
  } catch {
    project = { state: "invalid", path: PROJECT_CHECKS.path, issues: [] };
  }
  if (project.state === "invalid")
    return {
      kind: "error",
      message: `The project's checks file (${PROJECT_CHECKS.path}) is not valid, so no check ran; keelson verify lists what is wrong.`
    };
  const planned = [];
  for (const [pack, entry] of contentOwners(lock.value)) {
    for (const check of (_a = entry.checks) != null ? _a : [])
      planned.push({
        pack,
        check,
        script: installedCheckScript(pack, check.script)
      });
  }
  for (const check of project.state === "valid" ? project.value : [])
    planned.push({
      pack: PROJECT_LABEL,
      check,
      script: projectScript(check.script)
    });
  if (planned.length === 0)
    return { kind: "report", report: { checks: 0, findings: [] } };
  const facts = readFacts(io.root);
  if (facts.kind === "unreadable")
    return {
      kind: "error",
      message: `The facts file (${FACTS_PATH}) cannot be read (${facts.reason}), so no check ran.`
    };
  if (facts.kind === "not-json")
    return {
      kind: "error",
      message: `The facts file (${FACTS_PATH}) is not valid JSON, so no check ran.`
    };
  let files = null;
  if (io.staged) {
    const staged = stagedFiles(io.root, io.env);
    if (staged === void 0)
      return {
        kind: "error",
        message: "--staged needs a git repository, and git could not list the staged files, so no check ran."
      };
    files = staged;
  }
  const limitMs = (_b = io.limitMs) != null ? _b : CHECK_TIME_LIMIT_MS;
  const input = { root: io.root, files, facts: facts.value };
  const runs = await Promise.all(
    planned.map(
      ({ script }) => runHookModule(join3(io.root, script), input, limitMs)
    )
  );
  const findings = [];
  runs.forEach((run, index) => {
    const { pack, check, script } = planned[index];
    const about = { pack, check: check.id, description: check.description };
    const returned = run.kind === "returned" ? checkFindings(run.value) : void 0;
    if (returned === void 0) {
      findings.push({
        ...about,
        file: script,
        message: failureMessage(run, limitMs),
        failure: failureOf(run)
      });
      return;
    }
    for (const finding of returned) {
      const inside = isAbsolute2(finding.file) ? repositoryPath(io.root, finding.file) : void 0;
      findings.push({ ...about, ...finding, file: inside != null ? inside : finding.file });
    }
  });
  return { kind: "report", report: { checks: planned.length, findings } };
}
function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
function formatChecksReport(report2) {
  if (report2.checks === 0) return "checks: there are no checks.\n";
  const lines = [];
  for (const finding of report2.findings) {
    const where = finding.line === void 0 ? finding.file : `${finding.file}:${finding.line}`;
    lines.push(
      `${where}  ${finding.pack}/${finding.check}`,
      `  ${finding.message}`,
      `  Check: ${finding.description}`
    );
  }
  if (report2.findings.length > 0) lines.push("");
  lines.push(
    `checks: ${plural(report2.checks, "check")} run: ${plural(report2.findings.length, "finding")}.`
  );
  return `${lines.join("\n")}
`;
}
function checksOutput(run, json) {
  if (run.kind === "error")
    return { stdout: "", stderr: `keelson checks: ${run.message}
`, code: 1 };
  const { report: report2 } = run;
  return {
    stdout: json ? `${JSON.stringify(report2, null, 2)}
` : formatChecksReport(report2),
    stderr: "",
    code: report2.findings.length > 0 ? 1 : 0
  };
}

// src/runner/hook.ts
import { join as join5, resolve as resolve3 } from "node:path";

// src/formats/agent-table.json
var agent_table_default = { agents: [{ id: "claude-code", hooks: { path: ".claude/settings.json", format: "json", config: "matcher-groups", timeoutKey: "timeout", rootVariable: "${CLAUDE_PROJECT_DIR}", warningKey: "systemMessage", events: { "before-shell-command": { name: "PreToolUse", cwd: "cwd", matcher: "Bash|PowerShell", command: "tool_input.command", reply: "hook-specific-permission-decision", failure: "blocks", failOpen: { onFailure: "continue" }, defaultTimeout: 600 }, "after-file-edit": { name: "PostToolUse", cwd: "cwd", matcher: "Edit|Write", files: "tool_input.file_path", reply: "hook-specific-additional-context", failure: "allows", defaultTimeout: 600 } } }, skills: { reads: [".claude/skills"] } }, { id: "codex", hooks: { path: ".codex/hooks.json", format: "json", config: "matcher-groups", timeoutKey: "timeout", warningKey: "systemMessage", events: { "before-shell-command": { name: "PreToolUse", cwd: "cwd", matcher: "Bash", command: "tool_input.command", reply: "hook-specific-permission-decision", failure: "allows", defaultTimeout: 600 }, "after-file-edit": { name: "PostToolUse", cwd: "cwd", matcher: "apply_patch", patch: "tool_input.command", reply: "hook-specific-additional-context", failure: "allows", defaultTimeout: 600 } } }, skills: { reads: [".agents/skills"] } }, { id: "cursor", hooks: { path: ".cursor/hooks.json", format: "json", config: "event-list", timeoutKey: "timeout", events: { "before-shell-command": { name: "beforeShellExecution", cwd: "cwd", command: "command", reply: "permission-with-messages", failure: "allows" }, "after-file-edit": { name: "afterFileEdit", files: "file_path", failure: "allows" } } }, skills: { reads: [".agents/skills", ".cursor/skills"] } }, { id: "cursor-terminal-ui", hooks: { path: ".grok/hooks/*.json", format: "json", config: "matcher-groups", timeoutKey: "timeout", events: { "before-shell-command": { name: "PreToolUse", cwd: "cwd", matcher: "Bash", reply: "decision-deny", failure: "allows", defaultTimeout: 5 }, "after-file-edit": { name: "PostToolUse", cwd: "cwd", matcher: "Edit", failure: "allows", defaultTimeout: 600 } } }, skills: { reads: [".grok/skills", ".claude/skills"] } }, { id: "copilot", hooks: { path: ".github/hooks/*.json", format: "json", config: "event-list-per-shell", timeoutKey: "timeoutSec", failOpenSuffix: { bash: " || exit 0", powershell: "; exit 0" }, alwaysJson: true, events: { "before-shell-command": { name: "preToolUse", cwd: "cwd", tools: ["bash", "powershell"], tool: "toolName", command: "toolArgs.command", reply: "top-level-permission-decision", failure: "blocks", defaultTimeout: 30 }, "after-file-edit": { name: "postToolUse", cwd: "cwd", tools: ["edit", "create"], tool: "toolName", reply: "top-level-additional-context", failure: "allows", defaultTimeout: 30 } } }, skills: { reads: [".github/skills", ".claude/skills", ".agents/skills"] } }, { id: "opencode", hooks: { path: ".opencode/plugins", format: "module", config: "plugin-module", events: { "before-shell-command": { name: "execute.before", tools: ["shell"], tool: "tool", reply: "throw-error", failure: "blocks" }, "after-file-edit": { name: "execute.after", tools: ["edit", "write", "patch"], tool: "tool" } } }, skills: { reads: [".claude/skills", ".agents/skills", ".opencode/skills"] } }, { id: "kimi-code", skills: { reads: [".kimi-code/skills", ".agents/skills"] } }, { id: "adal", skills: { reads: [".adal/skills"] } }, { id: "aider-desk", skills: { reads: [".aider-desk/skills"] } }, { id: "amp", skills: { reads: [".agents/skills"] } }, { id: "antigravity-cli", skills: { reads: [".agents/skills"] } }, { id: "antigravity-ide", skills: { reads: [".agents/skills", ".agent/skills"] } }, { id: "augment-code", skills: { reads: [".agents/skills"] } }, { id: "autohand-code", skills: { reads: [".agents/skills"] } }, { id: "bb", skills: { reads: [".bb/skills"] } }, { id: "bob", skills: { reads: [".bob/skills"] } }, { id: "cline", skills: { reads: [".agents/skills"] } }, { id: "code-studio", skills: { reads: [".agents/skills"] } }, { id: "codearts-agent", skills: { reads: [".codeartsdoer/skills"] } }, { id: "codebuddy", skills: { reads: [".codebuddy/skills"] } }, { id: "codemaker", skills: { reads: [".codemaker/skills"] } }, { id: "codewhale", skills: { reads: [".codewhale/skills"] } }, { id: "command-code", skills: { reads: [".agents/skills"] } }, { id: "cortex-code", skills: { reads: [".agents/skills"] } }, { id: "crush", skills: { reads: [".agents/skills"] } }, { id: "deep-agents", skills: { reads: [".agents/skills"] } }, { id: "deepcode", skills: { reads: [".agents/skills"] } }, { id: "deepseek-harness", skills: { reads: [".dsh/skills"] } }, { id: "devin", skills: { reads: [".agents/skills"] } }, { id: "dexto", skills: { reads: [".agents/skills"] } }, { id: "factory-droid", skills: { reads: [".agents/skills", ".factory/skills"] } }, { id: "forgecode", skills: { reads: [".forge/skills"] } }, { id: "fx", skills: { reads: [".agents/skills"] } }, { id: "gajae-code", skills: { reads: [".gjc/skills"] } }, { id: "gemini-android-studio", skills: { reads: [".android-studio/skills"] } }, { id: "gemini-cli", skills: { reads: [".agents/skills", ".gemini/skills"] } }, { id: "gitlab-duo", skills: { reads: [".agents/skills"] } }, { id: "goose", skills: { reads: [".agents/skills"] } }, { id: "hermes-agent", skills: { reads: [".agents/skills"] } }, { id: "inference-sh", skills: { reads: [".inferencesh/skills"] } }, { id: "jazz", skills: { reads: [".jazz/skills"] } }, { id: "jcode", skills: { reads: [".jcode/skills"] } }, { id: "jetbrains-ai-assistant", skills: { reads: [".agents/skills"] } }, { id: "junie", skills: { reads: [".agents/skills", ".junie/skills"] } }, { id: "kilo-code", skills: { reads: [".agents/skills", ".claude/skills"] } }, { id: "kimchi", skills: { reads: [".agents/skills"] } }, { id: "kiro-cli", skills: { reads: [".agents/skills", ".kiro/skills"] } }, { id: "kiro-ide", skills: { reads: [".kiro/skills"] } }, { id: "kode", skills: { reads: [".kode/skills"] } }, { id: "letta-code", skills: { reads: [".agents/skills"] } }, { id: "lingma", skills: { reads: [".lingma/skills"] } }, { id: "loaf", skills: { reads: [".agents/skills"] } }, { id: "maki", skills: { reads: [".maki/skills"] } }, { id: "mcpjam", skills: { reads: [".agents/skills"] } }, { id: "mimo-code", skills: { reads: [".mimocode/skills"] } }, { id: "minimax-code", skills: { reads: [".agents/skills"] } }, { id: "mistral-vibe", skills: { reads: [".agents/skills", ".vibe/skills"] } }, { id: "moxby", skills: { reads: [".moxby/skills"] } }, { id: "muse-code", skills: { reads: [".agents/skills"] } }, { id: "mux", skills: { reads: [".agents/skills"] } }, { id: "neovate", skills: { reads: [".neovate/skills"] } }, { id: "oh-my-pi", skills: { reads: [".omp/skills"] } }, { id: "ona", skills: { reads: [".agents/skills"] } }, { id: "openbitfun", skills: { reads: [".openbitfun/skills"] } }, { id: "openclaw", skills: { reads: [".agents/skills"] } }, { id: "openhands", skills: { reads: [".agents/skills"] } }, { id: "pi", skills: { reads: [".agents/skills", ".pi/skills"] } }, { id: "pochi", skills: { reads: [".agents/skills"] } }, { id: "poolside", skills: { reads: [".poolside/skills"] } }, { id: "posit-assistant", skills: { reads: [".agents/skills"] } }, { id: "qoder", skills: { reads: [".agents/skills"] } }, { id: "qwen-code", skills: { reads: [".agents/skills"] } }, { id: "reasonix", skills: { reads: [".agents/skills"] } }, { id: "replit", skills: { reads: [".agents/skills"] } }, { id: "rovo-dev", skills: { reads: [".agents/skills"] } }, { id: "sarvam-code", skills: { reads: [".agents/skills"] } }, { id: "tabnine-cli", skills: { reads: [".agents/skills"] } }, { id: "terramind", skills: { reads: [".terramind/skills"] } }, { id: "theia-ai", skills: { reads: [".agents/skills"] } }, { id: "tinycloud", skills: { reads: [".tinycloud/skills"] } }, { id: "trae", skills: { reads: [".trae/skills"] } }, { id: "warp", skills: { reads: [".agents/skills"] } }, { id: "windsurf", skills: { reads: [".agents/skills", ".windsurf/skills"] } }, { id: "xum", skills: { reads: [".xum/skills"] } }, { id: "zcode", skills: { reads: [".agents/skills"] } }, { id: "zed", skills: { reads: [".agents/skills"] } }, { id: "zencoder", skills: { reads: [".agents/skills"] } }, { id: "zenflow", skills: { reads: [".agents/skills"] } }, { id: "zoo-code", skills: { reads: [".roo/skills"] } }] };

// src/formats/hook-lines.ts
var HOOK_EVENTS = ["before-shell-command", "after-file-edit"];
function payloadPlace(event, mapping) {
  var _a;
  return event === "before-shell-command" ? mapping.command : (_a = mapping.files) != null ? _a : mapping.patch;
}

// src/runner/hook-payload.ts
function valueAt(value2, path2) {
  let current2 = value2;
  for (const key of path2.split(".")) {
    if (typeof current2 === "string") {
      try {
        current2 = JSON.parse(current2);
      } catch {
        return { ok: false };
      }
    }
    if (typeof current2 !== "object" || current2 === null) return { ok: false };
    if (!Object.hasOwn(current2, key)) return { ok: false };
    current2 = current2[key];
  }
  return { ok: true, value: current2 };
}
function stringAt(value2, path2) {
  const found = valueAt(value2, path2);
  return found.ok && typeof found.value === "string" && found.value !== "" ? found.value : void 0;
}
var PATCH_HEADER = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+?)\s*$/;
function patchPaths(patch) {
  var _a;
  const paths = [];
  for (const line of patch.split(/\r?\n/)) {
    const path2 = (_a = PATCH_HEADER.exec(line)) == null ? void 0 : _a[1];
    if (path2 !== void 0 && !paths.includes(path2)) paths.push(path2);
  }
  return paths;
}
function readHookPayload(event, mapping, text2) {
  const place = payloadPlace(event, mapping);
  if (place === void 0) {
    return {
      kind: "unmapped",
      field: event === "before-shell-command" ? "the command" : "the edited file"
    };
  }
  let payload;
  try {
    payload = JSON.parse(text2);
  } catch {
    payload = void 0;
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return { kind: "mismatch", missing: "a JSON object on standard input" };
  }
  if (mapping.tools !== void 0 && mapping.tool !== void 0) {
    const tool = stringAt(payload, mapping.tool);
    if (tool === void 0) {
      return {
        kind: "mismatch",
        missing: `the tool's name at ${mapping.tool}`
      };
    }
    if (!mapping.tools.includes(tool)) return { kind: "other-tool", tool };
  }
  const value2 = stringAt(payload, place);
  const cwd = mapping.cwd === void 0 ? void 0 : stringAt(payload, mapping.cwd);
  if (event === "before-shell-command") {
    return value2 === void 0 ? { kind: "mismatch", missing: `the command at ${place}` } : { kind: "command", command: value2, cwd };
  }
  if (mapping.files !== void 0) {
    return value2 === void 0 ? { kind: "mismatch", missing: `the file's path at ${place}` } : { kind: "files", paths: [value2], cwd };
  }
  const paths = value2 === void 0 ? [] : patchPaths(value2);
  return paths.length === 0 ? { kind: "mismatch", missing: `patch text naming a file at ${place}` } : { kind: "files", paths, cwd };
}

// src/runner/real-path.ts
import { realpathSync } from "node:fs";
import { dirname, relative as relative2, resolve } from "node:path";
function realPath(path2) {
  const absolute = resolve(path2);
  let existing = absolute;
  for (; ; ) {
    try {
      return resolve(realpathSync(existing), relative2(existing, absolute));
    } catch {
      const parent = dirname(existing);
      if (parent === existing) return absolute;
      existing = parent;
    }
  }
}

// src/runner/hook-reply.ts
function replyBody(shape, name, text2) {
  switch (shape) {
    case "hook-specific-permission-decision":
      return {
        hookSpecificOutput: {
          hookEventName: name,
          permissionDecision: "deny",
          permissionDecisionReason: text2
        }
      };
    case "hook-specific-additional-context":
      return {
        hookSpecificOutput: { hookEventName: name, additionalContext: text2 }
      };
    case "decision-block":
      return { decision: "block", reason: text2 };
    case "decision-deny":
      return { decision: "deny", reason: text2 };
    case "permission-with-messages":
      return { permission: "deny", user_message: text2, agent_message: text2 };
    case "top-level-permission-decision":
      return { permissionDecision: "deny", permissionDecisionReason: text2 };
    case "top-level-additional-context":
      return { additionalContext: text2 };
    case "throw-error":
      return { throw: text2 };
  }
}
function hookReply(hooks, event, answer) {
  let body;
  const errors = [];
  if (answer.decision !== "allow" && answer.text !== void 0) {
    if ((event == null ? void 0 : event.reply) === void 0) errors.push(answer.text);
    else body = replyBody(event.reply, event.name, answer.text);
  }
  if (answer.warnings.length > 0) {
    if ((hooks == null ? void 0 : hooks.warningKey) === void 0) errors.push(...answer.warnings);
    else body = { ...body, [hooks.warningKey]: answer.warnings.join("\n") };
  }
  const stdout = body !== void 0 ? `${JSON.stringify(body)}
` : (hooks == null ? void 0 : hooks.alwaysJson) === true ? "{}\n" : "";
  const stderr = errors.map((line) => `${line}
`).join("");
  return { stdout, stderr };
}

// src/runner/hook-warnings.ts
import {
  mkdirSync,
  readFileSync as readFileSync4,
  renameSync,
  statSync,
  writeFileSync
} from "node:fs";
import { dirname as dirname2, join as join4, resolve as resolve2 } from "node:path";
var HOOK_WARNINGS_FILE = "keelson/hook-warnings.json";
function gitFolder(root) {
  const dotGit = join4(root, ".git");
  try {
    if (statSync(dotGit).isDirectory()) return dotGit;
    const line = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync4(dotGit, "utf8"));
    return (line == null ? void 0 : line[1]) === void 0 ? void 0 : resolve2(root, line[1]);
  } catch {
    return void 0;
  }
}
function hookWarningsPath(root) {
  const git = gitFolder(root);
  return git === void 0 ? void 0 : join4(git, HOOK_WARNINGS_FILE);
}
function isMismatch(value2) {
  if (typeof value2 !== "object" || value2 === null) return false;
  const fields2 = value2;
  return ["agent", "event", "missing", "time"].every(
    (key) => typeof fields2[key] === "string"
  );
}
function readHookWarnings(root) {
  const path2 = hookWarningsPath(root);
  if (path2 === void 0) return { state: "none" };
  let text2;
  try {
    text2 = readFileSync4(path2, "utf8");
  } catch (error) {
    if (error.code === "ENOENT")
      return { state: "none" };
    return { state: "unreadable", path: path2 };
  }
  try {
    const value2 = JSON.parse(text2);
    const list2 = value2.mismatches;
    if (Array.isArray(list2) && list2.every(isMismatch))
      return { state: "found", path: path2, mismatches: list2 };
  } catch {
  }
  return { state: "unreadable", path: path2 };
}
function recordHookMismatch(root, mismatch) {
  try {
    const path2 = hookWarningsPath(root);
    if (path2 === void 0) return false;
    const read = readHookWarnings(root);
    const kept = (read.state === "found" ? read.mismatches : []).filter(
      (entry) => entry.agent !== mismatch.agent || entry.event !== mismatch.event || entry.missing !== mismatch.missing
    );
    const record2 = { mismatches: [...kept, mismatch] };
    mkdirSync(dirname2(path2), { recursive: true });
    const temporary = `${path2}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(record2, null, 2)}
`);
    renameSync(temporary, path2);
    return true;
  } catch {
    return false;
  }
}

// src/runner/hook.ts
function planHooks(root, hooks, event, input, files) {
  const planned = [];
  const realRoot = realPath(root);
  for (const owned of hooks) {
    const { hook: hook2 } = owned;
    if (hook2.event !== event) continue;
    if (event === "after-file-edit" && hook2.match !== void 0) {
      const patterns = hook2.match;
      const matching = files.filter((file) => {
        const path2 = repositoryPath(realRoot, realPath(file));
        return path2 !== void 0 && patterns.some((pattern2) => matchesGlob(path2, pattern2));
      });
      if (matching.length === 0) continue;
      planned.push({ ...owned, input: { ...input, files: matching } });
    } else {
      planned.push({ ...owned, input });
    }
  }
  return planned;
}
function allHooks(root, lock) {
  var _a;
  const hooks = [];
  for (const [pack, entry] of contentOwners(lock)) {
    for (const hook2 of (_a = entry.hooks) != null ? _a : [])
      hooks.push({
        pack,
        hook: hook2,
        module: installedHookModule(pack, hook2.module)
      });
  }
  let state;
  try {
    const read = readProjectFile(root, PROJECT_HOOKS);
    state = read.state;
    if (read.state === "valid") {
      for (const hook2 of read.value)
        hooks.push({
          pack: PROJECT_LABEL,
          hook: hook2,
          module: projectScript(hook2.module)
        });
    }
  } catch {
    state = "invalid";
  }
  const warnings = state === "invalid" ? [
    `keelson: ${PROJECT_HOOKS.path} is not valid, so the project's own hooks did not run; keelson verify lists what is wrong.`
  ] : [];
  return { hooks, warnings };
}
function failure(run, name, agent, limitMs) {
  const about = `keelson: the hook ${name} on ${agent}`;
  switch (run.kind) {
    case "missing":
      return `${about} is missing from the repository, so it allowed.`;
    case "timeout":
      return `${about} ran over its ${limitMs / 1e3}-second limit and was stopped, so it allowed.`;
    case "threw":
      return `${about} failed (${run.message}), so it allowed.`;
    case "no-function":
      return `${about} does not export one function, so it allowed.`;
    case "returned":
      return `${about} returned something other than a decision the pack format allows, so it allowed.`;
  }
}
async function decide(root, agent, event, planned, limitMs) {
  const runs = await Promise.all(
    planned.map(
      ({ module, input }) => runHookModule(join5(root, module), input, limitMs)
    )
  );
  const blocks = [];
  const feedback = [];
  const warnings = [];
  runs.forEach((run, index) => {
    const { pack, hook: hook2 } = planned[index];
    const decision = run.kind === "returned" ? hookDecision(event, run.value) : void 0;
    if (decision === void 0)
      warnings.push(failure(run, `${pack}/${hook2.id}`, agent, limitMs));
    else if (decision.decision === "block") blocks.push(decision.reason);
    else if (decision.decision === "feedback") feedback.push(decision.message);
  });
  if (blocks.length > 0)
    return { decision: "block", text: blocks.join("\n"), warnings };
  if (feedback.length > 0)
    return { decision: "feedback", text: feedback.join("\n"), warnings };
  return { decision: "allow", warnings };
}
function allow(warning) {
  return { decision: "allow", warnings: [warning] };
}
function agentRow(agent, event) {
  var _a;
  const table = agent_table_default;
  const hooks = (_a = table.agents.find((entry) => entry.id === agent)) == null ? void 0 : _a.hooks;
  const mapping = HOOK_EVENTS.find((name) => name === event);
  const row = mapping === void 0 ? void 0 : hooks == null ? void 0 : hooks.events[mapping];
  return { hooks, mapping, row };
}
function allowHook(agent, event, warning) {
  const { hooks, row } = agentRow(agent, event);
  return hookReply(hooks, row, allow(warning));
}
async function runHook(agent, event, io) {
  var _a, _b;
  const { hooks, mapping, row } = agentRow(agent, event);
  const answer = (value2) => hookReply(hooks, row, value2);
  try {
    if (agent === void 0 || event === void 0)
      return answer(
        allow("keelson: hook takes an agent and an event, so it allowed.")
      );
    if (hooks === void 0)
      return answer(
        allow(
          `keelson: this runner has no hooks for the agent ${agent}, so it allowed.`
        )
      );
    if (mapping === void 0 || row === void 0)
      return answer(
        allow(
          `keelson: this runner does not map the event ${event} for ${agent}, so it allowed.`
        )
      );
    const reading = readHookPayload(mapping, row, io.stdin);
    if (reading.kind === "other-tool")
      return answer({ decision: "allow", warnings: [] });
    if (reading.kind === "unmapped")
      return answer(
        allow(
          `keelson: ${agent}'s row does not say where its ${mapping} payload holds ${reading.field}, so no hook ran.`
        )
      );
    if (reading.kind === "mismatch") {
      recordHookMismatch(io.root, {
        agent,
        event: mapping,
        missing: reading.missing,
        time: io.now().toISOString()
      });
      return answer(
        allow(
          `keelson: ${agent} sent a ${mapping} payload without ${reading.missing}, so no hook ran; keelson verify lists it.`
        )
      );
    }
    const lock = readLockfile(io.root);
    if (lock.state !== "valid")
      return answer(
        allow(
          `keelson: the lockfile is ${lock.state === "missing" ? "missing" : "not valid"}, so no hook ran.`
        )
      );
    const cwd = (_a = reading.cwd) != null ? _a : io.cwd;
    const files = reading.kind === "files" ? reading.paths.map((path2) => resolve3(cwd, path2)) : [];
    const input = reading.kind === "command" ? { event: mapping, command: reading.command, cwd } : { event: mapping, files, cwd };
    const { hooks: all, warnings } = allHooks(io.root, lock.value);
    const planned = planHooks(io.root, all, mapping, input, files);
    const decided = await decide(
      io.root,
      agent,
      mapping,
      planned,
      (_b = io.limitMs) != null ? _b : HOOK_TIME_LIMIT_MS
    );
    return answer({
      ...decided,
      warnings: [...warnings, ...decided.warnings]
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return answer(
      allow(`keelson: the runner failed (${message}), so it allowed.`)
    );
  }
}

// src/runner/sync.ts
import { Buffer as Buffer6 } from "node:buffer";
import { readFileSync as readFileSync7 } from "node:fs";
import { join as join9 } from "node:path";

// src/cli/command.ts
var CommandError = class extends Error {
  fix;
  details;
  constructor(message, fix, details = []) {
    super(message);
    this.name = "CommandError";
    this.fix = fix;
    this.details = details;
  }
};

// src/cli/writer.ts
import { Buffer as Buffer2 } from "node:buffer";
import * as fs from "node:fs";
import {
  chmodSync,
  existsSync as existsSync2,
  mkdirSync as mkdirSync2,
  readFileSync as readFileSync5,
  rmdirSync,
  statSync as statSync2,
  unlinkSync,
  writeFileSync as writeFileSync2
} from "node:fs";
import { dirname as dirname3, join as join6, resolve as resolve4 } from "node:path";
function bytesOf(content) {
  return typeof content === "string" ? Buffer2.from(content, "utf8") : Buffer2.from(content);
}
function current(path2) {
  let bytes;
  try {
    bytes = readFileSync5(path2);
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
  return { bytes, mode: statSync2(path2).mode };
}
function checkPaths(changes) {
  const seen = /* @__PURE__ */ new Set();
  for (const { path: path2 } of changes) {
    if (!RELATIVE_PATH.test(path2)) {
      throw new Error(
        `"${path2}" is not a relative path inside the repository.`
      );
    }
    if (seen.has(path2)) {
      throw new Error(`"${path2}" appears more than once in the changes.`);
    }
    seen.add(path2);
  }
}
function makeParents(root, path2, undo) {
  const missing = [];
  for (let dir = dirname3(path2); dir !== root && !existsSync2(dir); ) {
    missing.unshift(dir);
    dir = dirname3(dir);
  }
  for (const dir of missing) {
    mkdirSync2(dir);
    undo.push({ kind: "folder", path: dir });
  }
}
function rollBack(undo, root) {
  const failed = [];
  for (const step of [...undo].reverse()) {
    try {
      if (step.kind === "folder") {
        rmdirSync(step.path);
      } else if (step.kind === "removed-folder") {
        mkdirSync2(step.path);
        chmodSync(step.path, step.mode);
      } else if (step.before === void 0) {
        fs.rmSync(step.path, { force: true });
      } else {
        writeFileSync2(step.path, step.before.bytes);
        chmodSync(step.path, step.before.mode);
      }
    } catch (error) {
      const rel = step.path.slice(root.length + 1).split("\\").join("/");
      failed.push(`  ${rel}: ${error.message}`);
    }
  }
  return failed;
}
function applyChanges(root, changes) {
  checkPaths(changes);
  const base = resolve4(root);
  const undo = [];
  let path2 = "";
  try {
    for (const change of changes) {
      path2 = change.path;
      const target = join6(base, change.path);
      if (change.action === "delete") {
        undo.push({ kind: "file", path: target, before: current(target) });
        unlinkSync(target);
      } else if (change.action === "remove-folder") {
        const { mode } = statSync2(target);
        rmdirSync(target);
        undo.push({ kind: "removed-folder", path: target, mode });
      } else {
        makeParents(base, target, undo);
        undo.push({ kind: "file", path: target, before: current(target) });
        writeFileSync2(target, bytesOf(change.content));
      }
    }
  } catch (error) {
    const failed = rollBack(undo, base);
    const reason = error.message;
    if (failed.length > 0) {
      throw new CommandError(
        `Could not write ${path2} (${reason}), and could not restore every file.`,
        "Restore the listed files with git, then run the command again.",
        failed
      );
    }
    throw new CommandError(
      `Could not write ${path2}: ${reason}.`,
      "Nothing was changed; fix the cause and run the command again."
    );
  }
}
function writeChange(root, path2, content) {
  const before = current(join6(root, path2));
  if (before === void 0) return { action: "create", path: path2, content };
  if (before.bytes.equals(bytesOf(content))) return void 0;
  return { action: "change", path: path2, content };
}

// src/formats/gitattributes.ts
import { Buffer as Buffer4 } from "node:buffer";

// src/hash/content-hash.ts
import { Buffer as Buffer3 } from "node:buffer";
import { createHash } from "node:crypto";
var NUL = 0;
var CR = 13;
var LF = 10;
function isBinary(content) {
  return content.includes(NUL);
}
function normalizeLineEndings(content) {
  if (isBinary(content)) return content;
  let crlf = 0;
  for (let i = 0; i + 1 < content.length; i++) {
    if (content[i] === CR && content[i + 1] === LF) crlf++;
  }
  if (crlf === 0) return content;
  const out = new Uint8Array(content.length - crlf);
  let j = 0;
  for (let i = 0; i < content.length; i++) {
    const byte = content[i];
    if (byte === CR && content[i + 1] === LF) continue;
    out[j++] = byte;
  }
  return out;
}
function hashFiles(files) {
  const entries = files.map((file) => {
    const path2 = file.path.split("\\").join("/");
    const content = typeof file.content === "string" ? Buffer3.from(file.content, "utf8") : file.content;
    return {
      path: path2,
      pathBytes: Buffer3.from(path2, "utf8"),
      content: normalizeLineEndings(content)
    };
  });
  entries.sort((a, b) => Buffer3.compare(a.pathBytes, b.pathBytes));
  const hash2 = createHash("sha256");
  let previous;
  for (const entry of entries) {
    if ((previous == null ? void 0 : previous.equals(entry.pathBytes)) === true) {
      throw new Error(`content hash: duplicate path ${entry.path}`);
    }
    previous = entry.pathBytes;
    hash2.update(entry.pathBytes);
    hash2.update("\0");
    hash2.update(String(entry.content.length));
    hash2.update("\0");
    hash2.update(entry.content);
  }
  return hash2.digest("hex");
}
function hashFile(path2, content) {
  var _a;
  const name = (_a = path2.split(/[\\/]/).at(-1)) != null ? _a : path2;
  return hashFiles([{ path: name, content }]);
}

// src/formats/gitattributes.ts
var GITATTRIBUTES_PATH = ".gitattributes";
var GITATTRIBUTES_KEY = `${GITATTRIBUTES_PATH}#keelson`;
var GITATTRIBUTES_MARKERS = {
  begin: "# keelson:begin \u2014 generated, edit outside this block",
  end: "# keelson:end"
};
var GENERATED_ATTRIBUTES = "linguist-generated=true gitlab-generated=true";
function gitattributesLine(path2, content, generated = false) {
  const line = isBinary(content) ? `${path2} -text` : `${path2} text eol=lf`;
  return generated ? `${line} ${GENERATED_ATTRIBUTES}` : line;
}
function gitattributesBlock(files, generated = /* @__PURE__ */ new Set()) {
  const paths = [...files.keys()].sort(
    (a, b) => Buffer4.compare(Buffer4.from(a, "utf8"), Buffer4.from(b, "utf8"))
  );
  return [
    GITATTRIBUTES_MARKERS.begin,
    ...paths.map(
      (path2) => gitattributesLine(
        path2,
        files.get(path2),
        generated.has(path2)
      )
    ),
    GITATTRIBUTES_MARKERS.end
  ].join("\n");
}

// src/formats/keelson-block.ts
function findBlock(text2, markers) {
  let start;
  let offset = 0;
  for (; ; ) {
    const lf = text2.indexOf("\n", offset);
    const lineEnd = lf === -1 ? text2.length : lf;
    const end = lineEnd > offset && text2[lineEnd - 1] === "\r" ? lineEnd - 1 : lineEnd;
    const line = text2.slice(offset, end);
    if (start === void 0) {
      if (line === markers.begin) start = offset;
    } else if (line === markers.end) {
      return { start, end };
    }
    if (lf === -1) return void 0;
    offset = lf + 1;
  }
}
function replaceBlock(text2, block, markers) {
  if (text2 === void 0 || text2 === "") return `${block}
`;
  const span = findBlock(text2, markers);
  if (span !== void 0)
    return text2.slice(0, span.start) + block + text2.slice(span.end);
  return `${text2}${text2.endsWith("\n") ? "" : "\n"}${block}
`;
}
function hashBlock(path2, text2, markers) {
  const span = findBlock(text2, markers);
  if (span === void 0) return void 0;
  return hashFile(path2, text2.slice(span.start, span.end));
}

// src/formats/skill-copies.ts
var SECOND_SKILLS_FOLDER = /^\.[^/]+\/skills$/;
function skillCopyOf(path2) {
  const match = /^(\.[^/]+\/skills)\/([^/]+)\/(.+)$/.exec(path2);
  if (match === null || match[1] === SKILLS_FOLDER) return void 0;
  const [, folder, skill2, rest] = match;
  return {
    folder,
    skill: skill2,
    rest,
    original: `${SKILLS_FOLDER}/${skill2}/${rest}`
  };
}
function copyPath(folder, original) {
  return `${folder}${original.slice(SKILLS_FOLDER.length)}`;
}

// src/runner/installed-files.ts
import { existsSync as existsSync3, readdirSync, readFileSync as readFileSync6 } from "node:fs";
import { join as join7 } from "node:path";
function filesUnder(root, folder) {
  const absolute = join7(root, folder);
  if (!existsSync3(absolute)) return [];
  const out = [];
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const path2 = `${folder}/${entry.name}`;
    if (entry.isDirectory()) out.push(...filesUnder(root, path2));
    else out.push(path2);
  }
  return out;
}
function skillFolders(files) {
  const folders = /* @__PURE__ */ new Set();
  for (const path2 of Object.keys(files)) {
    const parts = path2.split("/");
    if (path2.startsWith(`${SKILLS_FOLDER}/`) && parts.length > 3)
      folders.add(parts.slice(0, 3).join("/"));
  }
  return folders;
}
function lockedFileDifferences(root, files) {
  const found = [];
  for (const [path2, hash2] of Object.entries(files)) {
    const absolute = join7(root, path2);
    if (!existsSync3(absolute)) found.push({ path: path2, state: "missing" });
    else if (hashFile(path2, readFileSync6(absolute)) !== hash2)
      found.push({ path: path2, state: "edited" });
  }
  return found.sort((a, b) => a.path < b.path ? -1 : 1);
}
function unlistedInSkillFolders(root, files) {
  const added = [];
  for (const folder of skillFolders(files)) {
    for (const path2 of filesUnder(root, folder)) {
      if (!Object.hasOwn(files, path2)) added.push(path2);
    }
  }
  return added.sort();
}
function skillFolderOwners(packs) {
  const owners = /* @__PURE__ */ new Map();
  for (const [name, locked] of Object.entries(packs)) {
    for (const folder of skillFolders(locked.files)) owners.set(folder, name);
  }
  return owners;
}

// src/runner/skill-copy-plan.ts
import { Buffer as Buffer5 } from "node:buffer";
import { existsSync as existsSync4, readdirSync as readdirSync2 } from "node:fs";
import { join as join8 } from "node:path";

// src/runner/agent-ids.ts
var KNOWN_AGENTS_COMMAND = "keelson agents known";
var MOST_CLOSE = 3;
function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current2 = [i];
    for (let j = 1; j <= b.length; j++) {
      const replace = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current2.push(
        Math.min(
          replace,
          previous[j] + 1,
          current2[j - 1] + 1
        )
      );
    }
    previous = current2;
  }
  return previous[b.length];
}
function closestIds(given, ids) {
  const wanted = given.toLowerCase();
  const most = wanted.length > 4 ? 2 : 1;
  return ids.map((id, index) => ({ id, index, distance: editDistance(wanted, id) })).filter(
    ({ id, distance }) => distance <= most || wanted.length >= 3 && id.startsWith(wanted) || wanted.startsWith(`${id}-`)
  ).sort((a, b) => a.distance - b.distance || a.index - b.index).slice(0, MOST_CLOSE).map(({ id }) => id);
}

// src/runner/skill-copy-plan.ts
var SKILL_ROWS = agent_table_default;
var byBytes = (a, b) => Buffer5.compare(Buffer5.from(a, "utf8"), Buffer5.from(b, "utf8"));
function unknownLine(id, known) {
  const close = closestIds(id, known);
  return close.length === 0 ? `unknown agent: ${id}` : `unknown agent: ${id}, closest known: ${close.join(", ")}`;
}
function agentRows(ids, table) {
  const known = table.agents.map((row) => row.id);
  const unknown = ids.filter((id) => !known.includes(id));
  if (unknown.length > 0) {
    throw new CommandError(
      "The keelson file lists agents that keelson's agent table does not know, so keelson cannot write their adapter files.",
      `Correct the agents in the keelson file; ${KNOWN_AGENTS_COMMAND} lists every known id.`,
      unknown.map((id) => unknownLine(id, known))
    );
  }
  return ids.map((id) => table.agents.find((row) => row.id === id));
}
function skillFolders2(rows, table) {
  const folders = [SKILLS_FOLDER];
  for (; ; ) {
    const uncovered = rows.filter(
      (row) => !row.skills.reads.some((folder) => folders.includes(folder))
    );
    if (uncovered.length === 0) return folders;
    const readers = (folder, among) => among.filter((row) => row.skills.reads.includes(folder)).length;
    const candidates = [
      ...new Set(uncovered.flatMap((row) => row.skills.reads))
    ].sort(
      (a, b) => readers(b, uncovered) - readers(a, uncovered) || readers(b, table.agents) - readers(a, table.agents) || byBytes(a, b)
    );
    const chosen = candidates[0];
    if (!SECOND_SKILLS_FOLDER.test(chosen)) {
      throw new Error(
        `The agent table's skills folder ${chosen} is not one folder and skills, which verify needs to find its copies.`
      );
    }
    folders.push(chosen);
  }
}
function refuseNotPlain(second, paths) {
  const notPlain = [...paths].filter((path2) => !PLAIN_PATH.test(path2)).sort(byBytes);
  if (notPlain.length === 0) return;
  throw new CommandError(
    `Skills keelson copies to ${second.join(", ")} hold files whose paths are not plain, so their .gitattributes lines would not be exact.`,
    `Rename each file or folder with ${PLAIN_PATH_HINT}, then run the command again.`,
    notPlain.map((path2) => `not plain: ${path2}`)
  );
}
function refuseForeignFiles(root, folders, previous) {
  const foreign = folders.flatMap((folder) => filesUnder(root, folder)).filter((path2) => !Object.hasOwn(previous, path2)).sort(byBytes);
  if (foreign.length === 0) return;
  throw new CommandError(
    `${folders.join(", ")} must hold only the skill copies keelson writes, and holds files keelson did not write, which it never replaces or deletes.`,
    `Move each skill you want to keep into ${SKILLS_FOLDER}/ and delete these files, then run the command again.`,
    foreign.map((path2) => `not written by keelson: ${path2}`)
  );
}
function emptiedFolders(root, deleted, kept) {
  const keptPaths = [...kept];
  const candidates = /* @__PURE__ */ new Set();
  for (const path2 of deleted) {
    const parts = path2.split("/");
    for (let end = parts.length - 1; end > 0; end--)
      candidates.add(parts.slice(0, end).join("/"));
  }
  const depth = (path2) => path2.split("/").length;
  const ordered = [...candidates].sort(
    (a, b) => depth(b) - depth(a) || byBytes(a, b)
  );
  const removed = /* @__PURE__ */ new Set();
  for (const folder of ordered) {
    const absolute = join8(root, folder);
    if (!existsSync4(absolute)) continue;
    if (keptPaths.some((path2) => path2.startsWith(`${folder}/`))) continue;
    const empty = readdirSync2(absolute, { withFileTypes: true }).every(
      (entry) => {
        const path2 = `${folder}/${entry.name}`;
        return entry.isDirectory() ? removed.has(path2) : deleted.has(path2);
      }
    );
    if (empty) removed.add(folder);
  }
  return ordered.filter((folder) => removed.has(folder));
}
function secondSkillFolders(ids) {
  return skillFolders2(agentRows(ids, SKILL_ROWS), SKILL_ROWS).filter(
    (folder) => folder !== SKILLS_FOLDER
  );
}
function projectSkillFiles(root, packs) {
  const packOwned = skillFolderOwners(packs);
  return filesUnder(root, SKILLS_FOLDER).filter((path2) => path2.split("/").length >= 4).filter((path2) => !packOwned.has(path2.split("/").slice(0, 3).join("/"))).sort(byBytes);
}

// src/runner/sync.ts
var byBytes2 = (a, b) => Buffer6.compare(Buffer6.from(a, "utf8"), Buffer6.from(b, "utf8"));
function readOrUndefined(path2) {
  try {
    return readFileSync7(path2);
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
}
function required(result, missing) {
  if (result.state === "valid") return result.value;
  if (result.state === "missing") {
    throw new CommandError(
      `The repository has no ${result.path}, ${missing}.`,
      `Restore ${result.path} from git, or run keelson sync.`
    );
  }
  throw new CommandError(
    `${result.path} is not valid, ${missing}.`,
    `Correct ${result.path} as each finding says, or run keelson sync.`,
    result.issues.flatMap((issue) => [
      `${result.path}:${issue.line}  ${issue.severity}  ${issue.rule}`,
      `  ${issue.message}`,
      `  Fix: ${issue.fix}`
    ])
  );
}
function syncChanges(root) {
  var _a, _b;
  const lockfile = required(
    readLockfile(root),
    "so the runner cannot tell the project's skills from the packs'"
  );
  const config = required(
    readConfig(root),
    "so the runner cannot tell which agents need skill copies"
  );
  const earlier = (_a = lockfile.adapters) != null ? _a : {};
  const second = secondSkillFolders(config.agents);
  const originals = second.length === 0 ? [] : projectSkillFiles(root, lockfile.packs);
  refuseNotPlain(second, originals);
  const copyFolders = Object.keys(earlier).map((key) => {
    var _a2;
    return (_a2 = skillCopyOf(key)) == null ? void 0 : _a2.folder;
  }).filter((folder) => folder !== void 0);
  refuseForeignFiles(
    root,
    [.../* @__PURE__ */ new Set([...second, ...copyFolders])].sort(byBytes2),
    earlier
  );
  const copies = /* @__PURE__ */ new Map();
  for (const folder of second) {
    for (const path2 of originals)
      copies.set(copyPath(folder, path2), readFileSync7(join9(root, path2)));
  }
  const packOwned = skillFolderOwners(lockfile.packs);
  const projectCopy = (key) => {
    const copy = skillCopyOf(key);
    return copy !== void 0 && !packOwned.has(`${SKILLS_FOLDER}/${copy.skill}`);
  };
  const adapters2 = {};
  for (const [key, hash2] of Object.entries(earlier))
    if (!projectCopy(key)) adapters2[key] = hash2;
  for (const [path2, content] of copies)
    adapters2[path2] = hashFile(path2, content);
  const deletes = Object.keys(earlier).filter((key) => projectCopy(key) && !copies.has(key)).filter((key) => readOrUndefined(join9(root, key)) !== void 0).sort(byBytes2);
  const generated = Object.keys(adapters2).filter(
    (key) => key !== RUNNER_PATH && !key.includes("#")
  );
  const contentOf = (path2) => {
    var _a2, _b2;
    return (_b2 = (_a2 = copies.get(path2)) != null ? _a2 : readOrUndefined(join9(root, path2))) != null ? _b2 : new Uint8Array();
  };
  const owned = /* @__PURE__ */ new Map([
    [RUNNER_PATH, contentOf(RUNNER_PATH)]
  ]);
  for (const locked of Object.values(lockfile.packs))
    for (const path2 of Object.keys(locked.files))
      owned.set(path2, contentOf(path2));
  for (const path2 of generated) owned.set(path2, contentOf(path2));
  const attributes = replaceBlock(
    (_b = readOrUndefined(join9(root, GITATTRIBUTES_PATH))) == null ? void 0 : _b.toString("utf8"),
    gitattributesBlock(owned, new Set(generated)),
    GITATTRIBUTES_MARKERS
  );
  adapters2[GITATTRIBUTES_KEY] = hashBlock(
    GITATTRIBUTES_PATH,
    attributes,
    GITATTRIBUTES_MARKERS
  );
  return [
    ...[...copies].sort(([a], [b]) => byBytes2(a, b)).map(([path2, content]) => writeChange(root, path2, content)),
    ...deletes.map((path2) => ({ action: "delete", path: path2 })),
    ...emptiedFolders(root, new Set(deletes), copies.keys()).map(
      (path2) => ({ action: "remove-folder", path: path2 })
    ),
    writeChange(root, GITATTRIBUTES_PATH, attributes),
    writeChange(root, LOCKFILE_PATH, renderLockfile({ ...lockfile, adapters: adapters2 }))
  ].filter((change) => change !== void 0);
}
function plural2(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
function runSync(root) {
  let changes;
  try {
    changes = syncChanges(root);
    applyChanges(root, changes);
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    const lines2 = [
      `keelson runner: sync: ${error.message}`,
      ...error.details,
      error.fix
    ];
    return { stdout: "", stderr: `${lines2.join("\n")}
`, code: 1 };
  }
  if (changes.length === 0)
    return { stdout: "Nothing to change.\n", stderr: "", code: 0 };
  const count = (action) => changes.filter((change) => change.action === action).length;
  const lines = [
    ...changes.map((change) => `${change.action}  ${change.path}`),
    `sync: ${plural2(count("create"), "file")} created, ${count("change")} changed, ${count("delete")} deleted.`
  ];
  return { stdout: `${lines.join("\n")}
`, stderr: "", code: 0 };
}

// src/runner/verify.ts
import { readFileSync as readFileSync8 } from "node:fs";
import { join as join10, relative as relative3, sep as sep2 } from "node:path";

// src/formats/entry-block.ts
var ENTRY_PATH = "AGENTS.md";
var BLOCK_SUFFIX = "#keelson";
var ENTRY_KEY = `${ENTRY_PATH}${BLOCK_SUFFIX}`;
var MARKDOWN_MARKERS = {
  begin: "<!-- keelson:begin \u2014 generated, edit outside this block -->",
  end: "<!-- keelson:end -->"
};
function blockFileOf(key) {
  if (!key.endsWith(BLOCK_SUFFIX)) return void 0;
  const path2 = key.slice(0, -BLOCK_SUFFIX.length);
  return path2 === "" || path2.includes("#") ? void 0 : path2;
}
function markersOf(path2) {
  return path2 === GITATTRIBUTES_PATH ? GITATTRIBUTES_MARKERS : MARKDOWN_MARKERS;
}
var IMPORT_POINTER = `@${ENTRY_PATH}`;
var SENTENCE_POINTER = `Read ${ENTRY_PATH} at the repository root first: it holds this project's instructions for agents.`;

// src/formats/json-tree.ts
var BOM = "\uFEFF";
function parseJsonTree(text2) {
  const bom = text2.startsWith(BOM);
  const body = bom ? text2.slice(1) : text2;
  parseJson(body);
  let i = 0;
  const skip = () => {
    while (/\s/.test(body.charAt(i))) i++;
  };
  const string2 = () => {
    const start = i;
    i++;
    while (body[i] !== '"') i += body[i] === "\\" ? 2 : 1;
    i++;
    return body.slice(start, i);
  };
  const node = () => {
    skip();
    const ch = body[i];
    if (ch === "{" || ch === "[") {
      i++;
      const members = [];
      const items = [];
      const close = ch === "{" ? "}" : "]";
      skip();
      while (body[i] !== close) {
        if (ch === "{") {
          skip();
          const raw2 = string2();
          skip();
          i++;
          members.push({ key: JSON.parse(raw2), raw: raw2, value: node() });
        } else {
          items.push(node());
        }
        skip();
        if (body[i] === ",") i++;
        skip();
      }
      i++;
      return ch === "{" ? { kind: "object", members } : { kind: "array", items };
    }
    if (ch === '"') return { kind: "leaf", raw: string2() };
    const match = /[^\s,\]}]+/y;
    match.lastIndex = i;
    const raw = match.exec(body)[0];
    i += raw.length;
    return { kind: "leaf", raw };
  };
  return { root: node(), bom };
}
function memberOf(object2, key) {
  var _a;
  return (_a = object2.members.findLast((member) => member.key === key)) == null ? void 0 : _a.value;
}

// src/formats/toml.ts
var TomlError = class extends Error {
  line;
  constructor(message, line) {
    super(message);
    this.name = "TomlError";
    this.line = line;
  }
};
var TomlOther = class {
  raw;
  constructor(raw) {
    this.raw = raw;
  }
};
function setPath(table, path2, value2) {
  let at = table;
  for (const part of path2.slice(0, -1)) {
    const next = at.get(part);
    if (next instanceof Map) {
      at = next;
    } else {
      const made = /* @__PURE__ */ new Map();
      at.set(part, made);
      at = made;
    }
  }
  at.set(path2.at(-1), value2);
}
var ESCAPES = {
  b: "\b",
  t: "	",
  n: "\n",
  f: "\f",
  r: "\r",
  e: "\x1B",
  '"': '"',
  "\\": "\\"
};
function readToml(text2) {
  const bom = text2.startsWith("\uFEFF") ? 1 : 0;
  let i = bom;
  const fail = (message) => {
    throw new TomlError(message, text2.slice(0, i).split("\n").length);
  };
  const spaces = () => {
    while (text2[i] === " " || text2[i] === "	") i++;
  };
  const gaps = () => {
    for (; ; ) {
      spaces();
      if (text2[i] === "#") {
        while (i < text2.length && text2[i] !== "\n") i++;
      } else if (text2[i] === "\n") {
        i++;
      } else if (text2[i] === "\r" && text2[i + 1] === "\n") {
        i += 2;
      } else {
        return;
      }
    }
  };
  const lineEnd = () => {
    spaces();
    if (text2[i] === "#") {
      while (i < text2.length && text2[i] !== "\n") i++;
    }
    if (i >= text2.length) return i;
    if (text2[i] === "\r" && text2[i + 1] === "\n") return i += 2;
    if (text2[i] === "\n") return i += 1;
    return fail(`Expected the end of the line, found '${text2.charAt(i)}'`);
  };
  const basic = (multiline) => {
    let out = "";
    const close = multiline ? '"""' : '"';
    for (; ; ) {
      if (i >= text2.length) fail("Unterminated string");
      if (text2.startsWith(close, i)) {
        if (multiline) {
          while (text2.startsWith('""""', i)) {
            out += '"';
            i++;
          }
        }
        i += close.length;
        return out;
      }
      const ch = text2.charAt(i);
      if (ch === "\n" && !multiline) fail("Unterminated string");
      if (ch !== "\\") {
        out += ch;
        i++;
        continue;
      }
      const esc = text2.charAt(i + 1);
      const simple = ESCAPES[esc];
      if (simple !== void 0) {
        out += simple;
        i += 2;
      } else if (esc === "u" || esc === "U" || esc === "x") {
        const size = { u: 4, U: 8, x: 2 }[esc];
        const hex = text2.slice(i + 2, i + 2 + size);
        if (!new RegExp(`^[0-9A-Fa-f]{${size}}$`).test(hex))
          fail("Invalid escape in string");
        out += String.fromCodePoint(parseInt(hex, 16));
        i += 2 + size;
      } else if (multiline && /^[ \t]*\r?\n/.test(text2.slice(i + 1))) {
        i++;
        while (/[ \t\r\n]/.test(text2.charAt(i))) i++;
      } else {
        fail("Invalid escape in string");
      }
    }
  };
  const literal = (multiline) => {
    const close = multiline ? "'''" : "'";
    let end = text2.indexOf(close, i);
    if (end === -1) fail("Unterminated string");
    if (multiline) while (text2.startsWith("''''", end)) end++;
    const out = text2.slice(i, end);
    if (!multiline && out.includes("\n")) fail("Unterminated string");
    i = end + close.length;
    return out;
  };
  const string2 = () => {
    const quote = text2.charAt(i);
    const multiline = text2.startsWith(quote.repeat(3), i);
    i += multiline ? 3 : 1;
    if (multiline) {
      if (text2.startsWith("\r\n", i)) i += 2;
      else if (text2[i] === "\n") i++;
    }
    return quote === '"' ? basic(multiline) : literal(multiline);
  };
  const keyPath = () => {
    var _a;
    const parts = [];
    for (; ; ) {
      spaces();
      const ch = text2.charAt(i);
      if (ch === '"' || ch === "'") {
        if (text2.startsWith(ch.repeat(3), i))
          fail("A key cannot be multi-line");
        parts.push(string2());
      } else {
        const match = /[A-Za-z0-9_-]+/y;
        match.lastIndex = i;
        const bare = (_a = match.exec(text2)) == null ? void 0 : _a[0];
        if (bare === void 0) fail(`Expected a key, found '${ch}'`);
        parts.push(bare);
        i += bare.length;
      }
      spaces();
      if (text2[i] !== ".") return parts;
      i++;
    }
  };
  const value2 = () => {
    var _a, _b, _c, _d;
    const ch = text2.charAt(i);
    if (ch === '"' || ch === "'") return string2();
    if (ch === "[") {
      i++;
      const items2 = [];
      for (; ; ) {
        gaps();
        if (text2[i] === "]") break;
        items2.push(value2());
        gaps();
        if (text2[i] === ",") i++;
        else if (text2[i] !== "]") fail("Expected ',' or ']' in an array");
      }
      i++;
      return items2;
    }
    if (ch === "{") {
      i++;
      const table2 = /* @__PURE__ */ new Map();
      for (; ; ) {
        gaps();
        if (text2[i] === "}") break;
        const path2 = keyPath();
        if (text2[i] !== "=") fail("Expected '=' after a key");
        i++;
        spaces();
        setPath(table2, path2, value2());
        gaps();
        if (text2[i] === ",") i++;
        else if (text2[i] !== "}")
          fail("Expected ',' or '}' in an inline table");
      }
      i++;
      return table2;
    }
    const token = /[^\s,\]}#]+/y;
    token.lastIndex = i;
    let raw = (_b = (_a = token.exec(text2)) == null ? void 0 : _a[0]) != null ? _b : "";
    if (/^\d{4}-\d\d-\d\d$/.test(raw) && /^ \d\d:/.test(text2.slice(i + 10))) {
      token.lastIndex = i + 11;
      raw += ` ${(_d = (_c = token.exec(text2)) == null ? void 0 : _c[0]) != null ? _d : ""}`;
    }
    if (raw === "") fail("Expected a value");
    i += raw.length;
    if (raw === "true" || raw === "false") return raw === "true";
    return new TomlOther(raw);
  };
  const items = [];
  let table = [];
  while (i < text2.length) {
    gaps();
    if (i >= text2.length) break;
    const itemStart = Math.max(text2.lastIndexOf("\n", i - 1) + 1, bom);
    if (text2[i] === "[") {
      const array2 = text2[i + 1] === "[";
      i += array2 ? 2 : 1;
      const path2 = keyPath();
      if (!text2.startsWith(array2 ? "]]" : "]", i))
        fail("Expected ']' after a table name");
      i += array2 ? 2 : 1;
      const end2 = lineEnd();
      items.push({
        kind: array2 ? "array-table" : "table",
        path: path2,
        table: path2,
        start: itemStart,
        end: end2
      });
      table = path2;
      continue;
    }
    const key = keyPath();
    if (text2[i] !== "=") fail("Expected '=' after a key");
    i++;
    spaces();
    const parsed = value2();
    const end = lineEnd();
    items.push({
      kind: "pair",
      path: [...table, ...key],
      table,
      start: itemStart,
      end,
      value: parsed
    });
  }
  return items;
}
var startsWith = (path2, prefix) => prefix.length <= path2.length && prefix.every((part, at) => path2[at] === part);
function lookupToml(items, path2) {
  let value2;
  const spans = [];
  let table;
  let closed = false;
  const set = (rest, found) => {
    if (rest.length === 0) {
      value2 = found;
      return;
    }
    if (!(value2 instanceof Map)) value2 = /* @__PURE__ */ new Map();
    setPath(value2, rest, found);
  };
  let inArray = false;
  items.forEach((item, index) => {
    if (item.kind === "pair") {
      if (inArray && startsWith(item.table, path2)) return;
      if (startsWith(item.path, path2)) {
        set(item.path.slice(path2.length), item.value);
        if (!startsWith(item.table, path2)) spans.push(item);
      } else if (startsWith(path2, item.path)) {
        closed = true;
        let found = item.value;
        for (const part of path2.slice(item.path.length)) {
          found = found instanceof Map ? found.get(part) : void 0;
        }
        if (found !== void 0) set([], found);
      }
      return;
    }
    inArray = item.kind === "array-table";
    if (startsWith(item.path, path2)) {
      let end = item.end;
      for (const next of items.slice(index + 1)) {
        if (next.kind !== "pair") break;
        end = next.end;
      }
      const span = { start: item.start, end };
      spans.push(span);
      const rest = item.path.slice(path2.length);
      if (item.kind === "array-table") {
        set(rest, new TomlOther("[[]]"));
      } else if (rest.length === 0) {
        if (!(value2 instanceof Map)) value2 = /* @__PURE__ */ new Map();
        table != null ? table : table = span;
      } else {
        let at = value2 instanceof Map ? value2 : void 0;
        for (const part of rest) {
          const next = at == null ? void 0 : at.get(part);
          at = next instanceof Map ? next : void 0;
        }
        if (at === void 0) set(rest, /* @__PURE__ */ new Map());
      }
    } else if (item.kind === "array-table" && startsWith(path2, item.path)) {
      closed = true;
    }
  });
  return { value: value2, spans, table, closed };
}

// src/formats/mcp-entries.ts
var MCP_MARK = "#mcp/";
var unescape = (part) => part.replaceAll("~1", "/").replaceAll("~0", "~");
function mcpPlaceOf(key) {
  const at = key.indexOf(MCP_MARK);
  if (at <= 0) return void 0;
  const parts = key.slice(at + MCP_MARK.length).split("/").map(unescape);
  if (parts.length < 2 || parts.some((part) => part === "")) return void 0;
  return {
    path: key.slice(0, at),
    keys: parts.slice(0, -1),
    name: parts.at(-1)
  };
}
function configFormat(path2) {
  return path2.endsWith(".toml") ? "toml" : "json";
}
function fromJson(node) {
  if (node.kind === "leaf") return JSON.parse(node.raw);
  if (node.kind === "array") return node.items.map(fromJson);
  const map = /* @__PURE__ */ new Map();
  for (const member of node.members)
    map.set(member.key, fromJson(member.value));
  return map;
}
function canonicalText(value2) {
  if (value2 instanceof TomlOther)
    return `{"toml":${JSON.stringify(value2.raw)}}`;
  if (value2 instanceof Map) {
    const keys = [...value2.keys()].sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalText(value2.get(key))}`).join(",")}}`;
  }
  if (Array.isArray(value2))
    return `[${value2.map(canonicalText).join(",")}]`;
  return JSON.stringify(value2);
}
function jsonEntryHash(path2, node) {
  return hashFile(path2, canonicalText(fromJson(node)));
}
function readMcpEntry(place, text2) {
  let value2;
  if (configFormat(place.path) === "toml") {
    let found;
    try {
      found = lookupToml(readToml(text2), [...place.keys, place.name]).value;
    } catch (error) {
      if (!(error instanceof TomlError)) throw error;
      return {
        state: "unreadable",
        message: `${error.message} on line ${error.line}`
      };
    }
    value2 = found;
  } else {
    let node;
    try {
      node = parseJsonTree(text2).root;
    } catch (error) {
      if (!(error instanceof JsonSyntaxError)) throw error;
      return {
        state: "unreadable",
        message: `${error.message} on line ${error.line}`
      };
    }
    for (const key of [...place.keys, place.name]) {
      node = (node == null ? void 0 : node.kind) === "object" ? memberOf(node, key) : void 0;
    }
    value2 = node === void 0 ? void 0 : fromJson(node);
  }
  if (value2 === void 0) return { state: "absent" };
  return { state: "found", hash: hashFile(place.path, canonicalText(value2)) };
}

// src/formats/hook-entries.ts
var HOOK_MARK = "#hooks/";
var HOOKS_KEY = "hooks";
var unescape2 = (part) => part.replaceAll("~1", "/").replaceAll("~0", "~");
function hookPlaceOf(key) {
  const at = key.indexOf(HOOK_MARK);
  if (at <= 0) return void 0;
  const parts = key.slice(at + HOOK_MARK.length).split("/").map(unescape2);
  if (parts.length !== 3 || parts.some((part) => part === "")) return void 0;
  const [name, agent, event] = parts;
  return { path: key.slice(0, at), name, agent, event };
}
function isLine(text2, agent, event) {
  const call = ` hook ${agent} ${event}`;
  const at = text2.indexOf(call);
  if (at === -1 || !text2.slice(0, at).includes(RUNNER_PATH)) return false;
  return !/^[\w-]/.test(text2.slice(at + call.length));
}
function stringOf(node) {
  if ((node == null ? void 0 : node.kind) !== "leaf" || !node.raw.startsWith('"')) return void 0;
  return JSON.parse(node.raw);
}
function holdsLine(node, agent, event) {
  if (node.kind !== "object") return false;
  const texts = ["command", "bash", "powershell"].map(
    (key) => stringOf(memberOf(node, key))
  );
  const handlers = memberOf(node, HOOKS_KEY);
  if ((handlers == null ? void 0 : handlers.kind) === "array") {
    for (const handler of handlers.items) {
      if (handler.kind === "object")
        texts.push(stringOf(memberOf(handler, "command")));
    }
  }
  return texts.some((text2) => text2 !== void 0 && isLine(text2, agent, event));
}
function entryIndex(list2, agent, event) {
  return list2.items.findIndex((item) => holdsLine(item, agent, event));
}
function readHookEntry(place, text2) {
  let root;
  try {
    root = parseJsonTree(text2).root;
  } catch (error) {
    if (!(error instanceof JsonSyntaxError)) throw error;
    return {
      state: "unreadable",
      message: `${error.message} on line ${error.line}`
    };
  }
  const hooks = root.kind === "object" ? memberOf(root, HOOKS_KEY) : void 0;
  const list2 = (hooks == null ? void 0 : hooks.kind) === "object" ? memberOf(hooks, place.name) : void 0;
  if ((list2 == null ? void 0 : list2.kind) !== "array") return { state: "absent" };
  const index = entryIndex(list2, place.agent, place.event);
  if (index === -1) return { state: "absent" };
  return {
    state: "found",
    hash: jsonEntryHash(place.path, list2.items[index])
  };
}

// src/validator/heuristics.ts
var LIMITS = {
  descriptionWarn: 350,
  descriptionError: 1024,
  skillBodyLinesWarn: 500,
  skillBodyTokensWarn: 5e3,
  skillBodyTokensError: 1e4,
  alwaysRuleTokensWarn: 800,
  alwaysRuleTokensError: 2e3,
  fileBytesWarn: 256 * 1024,
  fileBytesError: 1024 * 1024,
  packBytesWarn: 1024 * 1024,
  packBytesError: 5 * 1024 * 1024
};
var STOPWORDS = new Set(
  "a an and any are as at be been but by can do does for from has have how if in into is it its of on or so such than that the their them then there these they this to use used uses using was what when where which while who will with you your skill skills agent agents user users task tasks work works working help helps".split(" ")
);
var SECRET_PATTERNS = [
  { label: "an AWS access key id", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  {
    label: "a GitHub token",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/
  },
  { label: "a GitLab token", pattern: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
  { label: "a Slack token", pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/ },
  { label: "a Stripe live key", pattern: /\b[rs]k_live_[A-Za-z0-9]{16,}\b/ },
  {
    label: "an API secret key",
    pattern: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/
  },
  {
    label: "a private key",
    pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/
  },
  {
    label: "a JSON Web Token",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/
  },
  {
    label: "a secret assigned to a key, token or password",
    pattern: /\b[A-Za-z0-9_]*(?:api[_-]?key|secret|token|passw(?:or)?d)[A-Za-z0-9_]*["']?\s*[:=]\s*["'][^"'\s$<{]{16,}["']/i
  }
];
function secretIn(line) {
  var _a;
  return (_a = SECRET_PATTERNS.find(({ pattern: pattern2 }) => pattern2.test(line))) == null ? void 0 : _a.label;
}

// src/runner/verify.ts
function readOrUndefined2(path2) {
  try {
    return readFileSync8(path2);
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
}
var byKey = (a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
function invalidFile(result, rule) {
  if (result.state !== "invalid") return [];
  return result.issues.filter((issue) => issue.severity === "error").map((issue) => ({
    rule,
    severity: "error",
    file: result.path,
    line: issue.line,
    message: issue.message,
    fix: issue.fix
  }));
}
function packFiles(root, lockfile) {
  const found = [];
  for (const [pack, locked] of Object.entries(lockfile.packs).sort(byKey)) {
    const fix = `Restore it with keelson repair ${pack}, or fork the pack with keelson fork ${pack} to change it.`;
    for (const { path: path2, state } of lockedFileDifferences(root, locked.files)) {
      found.push(
        state === "edited" ? {
          rule: "pack-file-edited",
          severity: "error",
          file: path2,
          pack,
          message: `This file differs from the one ${pack} installed.`,
          fix
        } : {
          rule: "pack-file-missing",
          severity: "error",
          file: path2,
          pack,
          message: `This file of ${pack} is missing.`,
          fix
        }
      );
    }
    const folders = [...skillFolders(locked.files)];
    for (const path2 of unlistedInSkillFolders(root, locked.files)) {
      const folder = folders.find((f) => path2.startsWith(`${f}/`));
      found.push({
        rule: "pack-file-added",
        severity: "error",
        file: path2,
        pack,
        message: `This file was added to ${folder}/, a skill folder of ${pack}, and the lockfile does not list it.`,
        fix: `Move it out of the skill folder, or fork the pack with keelson fork ${pack} to keep it there.`
      });
    }
  }
  return found;
}
var SYNC_FIX = "Write it again with keelson sync.";
function keelsonBlock(root, path2, hash2) {
  const bytes = readOrUndefined2(join10(root, path2));
  const actual = bytes === void 0 ? void 0 : hashBlock(path2, bytes.toString("utf8"), markersOf(path2));
  if (actual === hash2) return [];
  if (actual === void 0) {
    return [
      {
        rule: "block-missing",
        severity: "error",
        file: path2,
        message: bytes === void 0 ? "The file is missing, and with it the keelson block." : "The keelson block is missing: its begin or end marker line is not in the file.",
        fix: SYNC_FIX
      }
    ];
  }
  return [
    {
      rule: "block-edited",
      severity: "error",
      file: path2,
      message: "The keelson block differs from the one keelson wrote.",
      fix: "Write it again with keelson sync, and keep your own lines outside the block."
    }
  ];
}
function mcpEntry(root, place, hash2) {
  const bytes = readOrUndefined2(join10(root, place.path));
  const read = bytes === void 0 ? void 0 : readMcpEntry(place, bytes.toString("utf8"));
  if ((read == null ? void 0 : read.state) === "found" && read.hash === hash2) return [];
  const entry = `keelson's MCP entry ${place.name} under ${place.keys.join(".")}`;
  const missing = (message) => [
    {
      rule: "mcp-entry-missing",
      severity: "error",
      file: place.path,
      message,
      fix: SYNC_FIX
    }
  ];
  if (read === void 0)
    return missing(`The file is missing, and with it ${entry}.`);
  if (read.state === "unreadable") {
    return missing(
      `The file cannot be read as ${configFormat(place.path).toUpperCase()} (${read.message}), so ${entry} cannot be found.`
    );
  }
  if (read.state === "absent")
    return missing(`The file does not hold ${entry}.`);
  return [
    {
      rule: "mcp-entry-edited",
      severity: "error",
      file: place.path,
      message: `The MCP entry ${place.name} under ${place.keys.join(".")} differs from the one keelson wrote.`,
      fix: "Write it again with keelson sync, and give servers of your own other names."
    }
  ];
}
function hookEntry(root, place, hash2) {
  const bytes = readOrUndefined2(join10(root, place.path));
  const read = bytes === void 0 ? void 0 : readHookEntry(place, bytes.toString("utf8"));
  if ((read == null ? void 0 : read.state) === "found" && read.hash === hash2) return [];
  const entry = `keelson's hook entry for ${place.agent} ${place.event} under hooks.${place.name}`;
  const missing = (message) => [
    {
      rule: "hook-entry-missing",
      severity: "error",
      file: place.path,
      message,
      fix: SYNC_FIX
    }
  ];
  if (read === void 0)
    return missing(`The file is missing, and with it ${entry}.`);
  if (read.state === "unreadable") {
    return missing(
      `The file cannot be read as JSON (${read.message}), so ${entry} cannot be found.`
    );
  }
  if (read.state === "absent")
    return missing(`The file does not hold ${entry}.`);
  return [
    {
      rule: "hook-entry-edited",
      severity: "error",
      file: place.path,
      message: `The hook entry for ${place.agent} ${place.event} under hooks.${place.name} differs from the one keelson wrote.`,
      fix: "Write it again with keelson sync, and keep hooks of your own in groups of their own."
    }
  ];
}
function adapters(root, lockfile) {
  var _a;
  const found = [];
  for (const [key, hash2] of Object.entries((_a = lockfile.adapters) != null ? _a : {}).sort(
    byKey
  )) {
    const block = blockFileOf(key);
    const place = mcpPlaceOf(key);
    const hook2 = hookPlaceOf(key);
    if (block !== void 0) {
      found.push(...keelsonBlock(root, block, hash2));
    } else if (place !== void 0) {
      found.push(...mcpEntry(root, place, hash2));
    } else if (hook2 !== void 0) {
      found.push(...hookEntry(root, hook2, hash2));
    } else if (key.includes("#")) {
      found.push({
        rule: "adapter-unknown",
        severity: "error",
        file: LOCKFILE_PATH,
        message: `The adapters entry ${key} is not one this version of verify can check.`,
        fix: "Run keelson sync to write the lockfile and the runner again."
      });
    } else {
      const bytes = readOrUndefined2(join10(root, key));
      if (bytes === void 0) {
        found.push({
          rule: "generated-file-missing",
          severity: "error",
          file: key,
          message: "This file, which keelson generates, is missing.",
          fix: SYNC_FIX
        });
      } else if (hashFile(key, bytes) !== hash2) {
        found.push({
          rule: "generated-file-edited",
          severity: "error",
          file: key,
          message: "This file differs from the one keelson generated.",
          fix: SYNC_FIX
        });
      }
    }
  }
  return found;
}
function neededSecondFolders(ids) {
  try {
    return secondSkillFolders(ids);
  } catch (error) {
    if (error instanceof CommandError) return [];
    throw error;
  }
}
function projectSkillCopies(root, lockfile, agents) {
  var _a, _b;
  const packOwned = skillFolderOwners(lockfile.packs);
  const copies = /* @__PURE__ */ new Map();
  const skills = new Set(
    projectSkillFiles(root, lockfile.packs).map(
      (path2) => path2.split("/")[2]
    )
  );
  for (const folder of neededSecondFolders(agents)) {
    for (const skill2 of skills) copies.set(`${folder}/${skill2}`, /* @__PURE__ */ new Map());
  }
  for (const [key, hash2] of Object.entries((_a = lockfile.adapters) != null ? _a : {})) {
    const copy = skillCopyOf(key);
    if (copy === void 0) continue;
    if (packOwned.has(`${SKILLS_FOLDER}/${copy.skill}`)) continue;
    const folder = `${copy.folder}/${copy.skill}`;
    const files = (_b = copies.get(folder)) != null ? _b : /* @__PURE__ */ new Map();
    files.set(copy.rest, hash2);
    copies.set(folder, files);
  }
  const found = [];
  for (const [folder, files] of copies) {
    const skill2 = folder.slice(folder.lastIndexOf("/") + 1);
    const original = `${SKILLS_FOLDER}/${skill2}`;
    const rests = /* @__PURE__ */ new Set([
      ...files.keys(),
      ...filesUnder(root, original).map(
        (path2) => path2.slice(original.length + 1)
      )
    ]);
    for (const rest of rests) {
      const copied = files.get(rest);
      const bytes = readOrUndefined2(join10(root, original, rest));
      const message = bytes === void 0 ? `This copy's original, ${original}/${rest}, is gone.` : copied === void 0 ? `The original ${original}/${rest} has no copy at this path.` : hashFile(rest, bytes) !== copied ? `This copy differs from its original, ${original}/${rest}.` : void 0;
      if (message === void 0) continue;
      found.push({
        rule: "skill-copy-stale",
        severity: "error",
        file: `${folder}/${rest}`,
        message,
        fix: "Copy the project's skills again with keelson sync, or with node .agents/keelson/runner.mjs sync."
      });
    }
  }
  return found.sort((a, b) => a.file < b.file ? -1 : 1);
}
function sources(lockfile, sourcesByName) {
  var _a;
  const found = [];
  const locked = [
    ...Object.keys(lockfile.packs).map((name) => ({ name, kind: "pack" })),
    ...Object.keys((_a = lockfile.bundles) != null ? _a : {}).map((name) => ({
      name,
      kind: "bundle"
    }))
  ].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const { name, kind } of locked) {
    const source2 = name.slice(0, name.indexOf("/"));
    const location = Object.hasOwn(sourcesByName, source2) ? sourcesByName[source2] : void 0;
    if (location === void 0) {
      found.push({
        rule: "source-not-named",
        severity: "error",
        file: CONFIG_PATH,
        pack: name,
        message: `The ${kind} ${name} comes from the source ${source2}, which the keelson file does not name.`,
        fix: `Add the source ${source2} with keelson source add, naming a released source.`
      });
    } else if (sourceKind(location) === "local") {
      found.push({
        rule: "source-local-folder",
        severity: "error",
        file: LOCKFILE_PATH,
        pack: name,
        message: `The ${kind} ${name} was installed from ${location}, a local folder that exists on one machine only.`,
        fix: `Install ${name} again from a released source before committing.`
      });
    }
  }
  return found;
}
function projectFiles(root) {
  const files = [
    PROJECT_HOOKS,
    PROJECT_CHECKS,
    PROJECT_MCP
  ];
  return files.flatMap((file) => {
    try {
      return invalidFile(readProjectFile(root, file), "project-file-invalid");
    } catch (error) {
      const { code, message } = error;
      return [
        {
          rule: "project-file-invalid",
          severity: "error",
          file: file.path,
          message: `The file cannot be read (${code != null ? code : message}).`,
          fix: `Make ${file.path} readable, or delete it.`
        }
      ];
    }
  });
}
function factsSecrets(root) {
  const bytes = readOrUndefined2(join10(root, FACTS_PATH));
  if (bytes === void 0) return [];
  const found = [];
  bytes.toString("utf8").split(/\r?\n/).forEach((line, index) => {
    const label = secretIn(line);
    if (label === void 0) return;
    found.push({
      rule: "facts-secret",
      severity: "warning",
      file: FACTS_PATH,
      line: index + 1,
      message: `This line looks like it holds ${label}, and the facts file is committed.`,
      fix: "Remove the value and rotate it; pass secrets through environment variables instead."
    });
  });
  return found;
}
function hookWarnings(root) {
  const read = readHookWarnings(root);
  if (read.state === "none") return [];
  const file = relative3(root, read.path).split(sep2).join("/");
  if (read.state === "unreadable") {
    return [
      {
        rule: "hook-warnings-unreadable",
        severity: "warning",
        file,
        message: "The runner's record of hook payload mismatches cannot be read.",
        fix: `Delete ${file}; the runner writes it again at the next mismatch.`
      }
    ];
  }
  return read.mismatches.map((mismatch) => ({
    rule: "hook-payload-mismatch",
    severity: "warning",
    file,
    message: `At ${mismatch.time}, ${mismatch.agent} called the hook for ${mismatch.event} without ${mismatch.missing}, so the runner allowed it without running the hooks.`,
    fix: `Update keelson and run keelson sync, or report the agent's new payload; then delete ${file} to clear this warning.`
  }));
}
function verifyRepository(root) {
  var _a;
  const lockRead = readLockfile(root);
  const configRead = readConfig(root);
  const findings = [];
  if (lockRead.state === "missing") {
    findings.push({
      rule: "lockfile-missing",
      severity: "error",
      file: LOCKFILE_PATH,
      message: "The repository has no lockfile, so there is nothing to verify against.",
      fix: "Restore the lockfile from git, or install packs with keelson add, which writes it."
    });
  }
  findings.push(
    ...invalidFile(lockRead, "lockfile-invalid"),
    ...invalidFile(configRead, "keelson-file-invalid")
  );
  const lockfile = lockRead.state === "valid" ? lockRead.value : void 0;
  if (lockfile !== void 0) {
    findings.push(
      ...packFiles(root, lockfile),
      ...adapters(root, lockfile),
      ...projectSkillCopies(
        root,
        lockfile,
        configRead.state === "valid" ? configRead.value.agents : []
      )
    );
    if (configRead.state !== "invalid") {
      const named = configRead.state === "valid" ? configRead.value.sources : {};
      findings.push(...sources(lockfile, named));
    }
  }
  findings.push(
    ...projectFiles(root),
    ...factsSecrets(root),
    ...hookWarnings(root)
  );
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return {
    packs: Object.keys((_a = lockfile == null ? void 0 : lockfile.packs) != null ? _a : {}).length,
    errors: findings.length - warnings,
    warnings,
    findings
  };
}
function plural3(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
function formatVerifyReport(report2) {
  const lines = [];
  for (const finding of report2.findings) {
    const where = finding.line === void 0 ? finding.file : `${finding.file}:${finding.line}`;
    lines.push(
      `${where}  ${finding.severity}  ${finding.rule}`,
      `  ${finding.message}`,
      `  Fix: ${finding.fix}`
    );
  }
  if (report2.findings.length > 0) lines.push("");
  lines.push(
    `verify: ${plural3(report2.packs, "pack")} checked: ${plural3(report2.errors, "error")}, ${plural3(report2.warnings, "warning")}.`
  );
  return `${lines.join("\n")}
`;
}
function formatVerifyJson(report2) {
  return `${JSON.stringify(report2, null, 2)}
`;
}

// src/runner/program.ts
var RUNNER_NODE_MAJOR = 22;
function belowFloor(nodeVersion) {
  const major = Number(nodeVersion.split(".")[0]);
  return !(major >= RUNNER_NODE_MAJOR);
}
var USAGE = `Usage: node .agents/keelson/runner.mjs <command> [--json]

Commands:
  verify                Check pack-owned and generated files against the lockfile.
  checks [--staged]     Run the installed packs' checks.
  sync                  Copy the project's own skills to the agents' skills folders.
  hook <agent> <event>  Answer an agent's hook call; an agent's hook config runs it.

Options:
  --json     Print the report of verify or checks as data.
  --staged   Check only the files staged for commit.
`;
function runRunner(argv, io) {
  const json = argv.includes("--json");
  const words = argv.filter((arg) => arg !== "--json");
  const command = words[0];
  if ((command === "verify" || command === "checks") && belowFloor(io.nodeVersion)) {
    io.err(
      `keelson runner: ${command} needs Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}.
`
    );
    return io.env.CI !== void 0 ? 1 : 0;
  }
  if (command === void 0) {
    io.err(USAGE);
    return 2;
  }
  if (command === "hook") return hook(words, io);
  if (command === "checks") return checks(words, json, io);
  if (command === "sync") return sync(argv, io);
  if (command !== "verify") {
    io.err(`keelson runner: unknown command "${command}".

${USAGE}`);
    return 2;
  }
  if (words.length > 1) {
    io.err(
      `keelson runner: verify takes no arguments other than --json.

${USAGE}`
    );
    return 2;
  }
  const report2 = verifyRepository(io.root);
  io.out(json ? formatVerifyJson(report2) : formatVerifyReport(report2));
  return report2.errors > 0 ? 1 : 0;
}
function sync(argv, io) {
  if (argv.length > 1) {
    io.err(`keelson runner: sync takes no arguments.

${USAGE}`);
    return 2;
  }
  if (belowFloor(io.nodeVersion)) {
    io.err(
      `keelson runner: sync needs Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}, so it wrote nothing.
`
    );
    return 0;
  }
  const output = runSync(io.root);
  io.out(output.stdout);
  io.err(output.stderr);
  return output.code;
}
async function checks(words, json, io) {
  const rest = words.slice(1);
  if (rest.some((arg) => arg !== "--staged") || rest.length > 1) {
    io.err(
      `keelson runner: checks takes no arguments other than --staged and --json.

${USAGE}`
    );
    return 2;
  }
  const output = checksOutput(
    await runChecks({ root: io.root, staged: rest.length === 1, env: io.env }),
    json
  );
  io.out(output.stdout);
  io.err(output.stderr);
  return output.code;
}
async function hook(words, io) {
  let stdin = "";
  try {
    stdin = await io.stdin();
  } catch {
  }
  const extra = words.length > 3;
  const agent = extra ? void 0 : words[1];
  const event = extra ? void 0 : words[2];
  const output = belowFloor(io.nodeVersion) ? allowHook(
    agent,
    event,
    `keelson: hooks need Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}, so it allowed.`
  ) : await runHook(agent, event, {
    root: io.root,
    cwd: io.cwd,
    stdin,
    now: () => io.now()
  });
  io.out(output.stdout);
  io.err(output.stderr);
  return 0;
}

// src/runner/main.ts
function isProgram(moduleUrl, main, script) {
  if (main !== void 0) return main;
  if (script === void 0) return false;
  try {
    return realpathSync2(script) === realpathSync2(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}
function runnerRoot(moduleUrl) {
  return resolve5(dirname4(fileURLToPath(moduleUrl)), "..", "..");
}
async function readStdin() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer7.concat(chunks).toString("utf8");
}
if (isProgram(import.meta.url, import.meta.main, process.argv[1])) {
  const code = runRunner(process.argv.slice(2), {
    out: (text2) => process.stdout.write(text2),
    err: (text2) => process.stderr.write(text2),
    env: process.env,
    nodeVersion: process.versions.node,
    root: runnerRoot(import.meta.url),
    cwd: process.cwd(),
    stdin: readStdin,
    now: () => /* @__PURE__ */ new Date()
  });
  if (typeof code === "number") process.exitCode = code;
  else void code.then((settled) => process.exitCode = settled);
}
export {
  GITATTRIBUTES_KEY,
  GITATTRIBUTES_MARKERS,
  GITATTRIBUTES_PATH,
  RUNNER_NODE_MAJOR,
  findBlock,
  formatVerifyReport,
  gitattributesBlock,
  hashBlock,
  hashFile,
  hashFiles,
  isBinary,
  isProgram,
  normalizeLineEndings,
  runRunner,
  runnerRoot,
  verifyRepository
};
