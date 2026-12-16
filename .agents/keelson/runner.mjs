// keelson runner. Generated file: do not edit. Needs Node 22 or later and nothing else.

// src/runner/main.ts
import { realpathSync } from "node:fs";
import { dirname as dirname2, resolve as resolve2 } from "node:path";
import { fileURLToPath } from "node:url";

// src/runner/verify.ts
import { readFileSync as readFileSync4 } from "node:fs";
import { join as join4, relative, sep } from "node:path";

// src/formats/gitattributes.ts
import { Buffer as Buffer2 } from "node:buffer";

// src/hash/content-hash.ts
import { Buffer } from "node:buffer";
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
    const content = typeof file.content === "string" ? Buffer.from(file.content, "utf8") : file.content;
    return {
      path: path2,
      pathBytes: Buffer.from(path2, "utf8"),
      content: normalizeLineEndings(content)
    };
  });
  entries.sort((a, b) => Buffer.compare(a.pathBytes, b.pathBytes));
  const hash2 = createHash("sha256");
  let previous;
  for (const entry of entries) {
    if (previous?.equals(entry.pathBytes) === true) {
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
  const name = path2.split(/[\\/]/).at(-1) ?? path2;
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
    (a, b) => Buffer2.compare(Buffer2.from(a, "utf8"), Buffer2.from(b, "utf8"))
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

// src/formats/keelson-files.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
  ctx.issues.push({
    rule: opts.rule ?? ctx.rule,
    severity,
    pointer,
    message,
    fix: opts.fix ?? `Change ${displayPath(pointer)} to ${opts.hint}.`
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
        const forbiddenFix = opts.forbidden?.[key];
        if (forbiddenFix !== void 0) {
          ctx.issues.push({
            rule: opts.rule ?? ctx.rule,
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
          rule: opts.rule ?? ctx.rule,
          severity: opts.unknown,
          pointer: child,
          atKey: true,
          message: `${displayPath(child)} is not a known field (known: ${known}).`,
          fix: opts.unknownFix ?? `Remove \`${key}\` or correct its spelling.`
        });
        if (opts.unknown === "error") ok = false;
      }
      return ok;
    },
    json() {
      const properties = {};
      const required = [];
      for (const [key, field] of Object.entries(opts.fields)) {
        properties[key] = field.schema.json();
        if (field.required === true) required.push(key);
      }
      const schema = {
        type: "object",
        properties,
        additionalProperties: opts.unknown === "warning"
      };
      if (required.length > 0) schema.required = required;
      for (const key of Object.keys(opts.forbidden ?? {})) {
        properties[key] = false;
      }
      return withDescription(schema, opts);
    }
  };
}
function record(valueSchema, opts) {
  return {
    check(value2, pointer, ctx) {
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
            rule: opts.key.rule ?? opts.rule ?? ctx.rule,
            severity: "error",
            pointer: child,
            atKey: true,
            message: `The key ${JSON.stringify(key)} in ${displayPath(pointer)} is not valid; keys must be ${opts.key.hint}.`,
            fix: opts.key.fix ?? `Rename the key to ${opts.key.hint}.`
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
    facts: {
      schema: object({
        hint: "an object with requires and reads",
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
          }
        }
      })
    },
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
    const namespace = name.split("/")[0] ?? "";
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
  for (const [name, entry] of Object.entries(config.bundles ?? {})) {
    check(name, `/bundles/${escape(name)}`, true);
    entry.declined?.forEach((pack, i) => {
      check(pack, `/bundles/${escape(name)}/declined/${i}`, false);
    });
  }
  config.packs?.forEach((pack, i) => {
    check(pack, `/packs/${i}`, false);
  });
  for (const name of Object.keys(config.pinned ?? {})) {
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

// src/formats/document.ts
function locate(parsed, issue) {
  const lines = issue.atKey === true ? parsed.keyLines : parsed.valueLines;
  return lines.get(issue.pointer) ?? parsed.valueLines.get(issue.pointer) ?? 1;
}
function checkValue(kind, value2) {
  if (typeof value2 === "object" && value2 !== null && !Array.isArray(value2)) {
    const schema = value2.schema;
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
  }
  const issues = validate(kind.schema, value2, kind.rule);
  if (kind.semantic !== void 0 && !issues.some((issue) => issue.severity === "error") && typeof value2 === "object" && value2 !== null) {
    issues.push(...kind.semantic(value2));
  }
  return issues;
}
function checkText(kind, text2) {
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
  const issues = parsed.duplicateKeys.map((pointer) => ({
    rule: "json-duplicate-key",
    severity: "error",
    pointer,
    atKey: true,
    line: parsed.keyLines.get(pointer) ?? 1,
    message: `The key ${JSON.stringify(pointer.split("/").at(-1))} appears more than once in the same object.`,
    fix: "Keep one of the duplicate keys."
  }));
  for (const issue of checkValue(kind, parsed.value)) {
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
            version: { required: true, schema: version },
            commit: { required: true, schema: commit },
            hash: { required: true, schema: hash },
            via: { schema: namespaced2 },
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
            files: {
              required: true,
              schema: record(hash, {
                hint: "a map of installed paths to file hashes",
                key: { hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH }
              })
            }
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
            version: { required: true, schema: version },
            commit: { required: true, schema: commit },
            hash: { required: true, schema: hash }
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

// src/formats/keelson-files.ts
var CONFIG_PATH = ".agents/keelson/config.json";
var LOCKFILE_PATH = ".agents/keelson/lock.json";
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

// src/formats/facts.ts
var FACTS_PATH = ".agents/project/facts.json";
var UNKNOWN_FIX = "Use a key from keelson's fixed set; skills cannot require other keys.";
var value = (hint) => string({ hint });
var path = string({ hint: RELATIVE_PATH_HINT, pattern: RELATIVE_PATH });
function group(hint, keys) {
  const fields = {};
  for (const [key, schema] of Object.entries(keys)) fields[key] = { schema };
  return {
    schema: object({
      hint,
      unknown: "warning",
      unknownFix: UNKNOWN_FIX,
      fields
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
function hashBlock(path2, text2, markers) {
  const span = findBlock(text2, markers);
  if (span === void 0) return void 0;
  return hashFile(path2, text2.slice(span.start, span.end));
}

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
  return object2.members.findLast((member) => member.key === key)?.value;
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
        const bare = match.exec(text2)?.[0];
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
    let raw = token.exec(text2)?.[0] ?? "";
    if (/^\d{4}-\d\d-\d\d$/.test(raw) && /^ \d\d:/.test(text2.slice(i + 10))) {
      token.lastIndex = i + 11;
      raw += ` ${token.exec(text2)?.[0] ?? ""}`;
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
        table ??= span;
      } else {
        let at = value2 instanceof Map ? value2 : void 0;
        for (const part of rest) {
          const next = at?.get(part);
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
      node = node?.kind === "object" ? memberOf(node, key) : void 0;
    }
    value2 = node === void 0 ? void 0 : fromJson(node);
  }
  if (value2 === void 0) return { state: "absent" };
  return { state: "found", hash: hashFile(place.path, canonicalText(value2)) };
}

// src/formats/install-paths.ts
var SKILLS_FOLDER = ".agents/skills";

// src/formats/skill-copies.ts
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
  return SECRET_PATTERNS.find(({ pattern: pattern2 }) => pattern2.test(line))?.label;
}

// src/runner/hook-warnings.ts
import {
  mkdirSync,
  readFileSync as readFileSync2,
  renameSync,
  statSync,
  writeFileSync
} from "node:fs";
import { dirname, join as join2, resolve } from "node:path";
var HOOK_WARNINGS_FILE = "keelson/hook-warnings.json";
function gitFolder(root) {
  const dotGit = join2(root, ".git");
  try {
    if (statSync(dotGit).isDirectory()) return dotGit;
    const line = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync2(dotGit, "utf8"));
    return line?.[1] === void 0 ? void 0 : resolve(root, line[1]);
  } catch {
    return void 0;
  }
}
function hookWarningsPath(root) {
  const git = gitFolder(root);
  return git === void 0 ? void 0 : join2(git, HOOK_WARNINGS_FILE);
}
function isMismatch(value2) {
  if (typeof value2 !== "object" || value2 === null) return false;
  const fields = value2;
  return ["agent", "event", "missing", "time"].every(
    (key) => typeof fields[key] === "string"
  );
}
function readHookWarnings(root) {
  const path2 = hookWarningsPath(root);
  if (path2 === void 0) return { state: "none" };
  let text2;
  try {
    text2 = readFileSync2(path2, "utf8");
  } catch (error) {
    if (error.code === "ENOENT")
      return { state: "none" };
    return { state: "unreadable", path: path2 };
  }
  try {
    const value2 = JSON.parse(text2);
    const list = value2.mismatches;
    if (Array.isArray(list) && list.every(isMismatch))
      return { state: "found", path: path2, mismatches: list };
  } catch {
  }
  return { state: "unreadable", path: path2 };
}

// src/runner/installed-files.ts
import { existsSync, readdirSync, readFileSync as readFileSync3 } from "node:fs";
import { join as join3 } from "node:path";
function filesUnder(root, folder) {
  const absolute = join3(root, folder);
  if (!existsSync(absolute)) return [];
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
    const absolute = join3(root, path2);
    if (!existsSync(absolute)) found.push({ path: path2, state: "missing" });
    else if (hashFile(path2, readFileSync3(absolute)) !== hash2)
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

// src/runner/verify.ts
function readOrUndefined(path2) {
  try {
    return readFileSync4(path2);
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
  const bytes = readOrUndefined(join4(root, path2));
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
  const bytes = readOrUndefined(join4(root, place.path));
  const read = bytes === void 0 ? void 0 : readMcpEntry(place, bytes.toString("utf8"));
  if (read?.state === "found" && read.hash === hash2) return [];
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
function adapters(root, lockfile) {
  const found = [];
  for (const [key, hash2] of Object.entries(lockfile.adapters ?? {}).sort(
    byKey
  )) {
    const block = blockFileOf(key);
    const place = mcpPlaceOf(key);
    if (block !== void 0) {
      found.push(...keelsonBlock(root, block, hash2));
    } else if (place !== void 0) {
      found.push(...mcpEntry(root, place, hash2));
    } else if (key.includes("#")) {
      found.push({
        rule: "adapter-unknown",
        severity: "error",
        file: LOCKFILE_PATH,
        message: `The adapters entry ${key} is not one this version of verify can check.`,
        fix: "Run keelson sync to write the lockfile and the runner again."
      });
    } else {
      const bytes = readOrUndefined(join4(root, key));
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
function projectSkillCopies(root, lockfile) {
  const packOwned = skillFolderOwners(lockfile.packs);
  const copies = /* @__PURE__ */ new Map();
  for (const [key, hash2] of Object.entries(lockfile.adapters ?? {})) {
    const copy = skillCopyOf(key);
    if (copy === void 0) continue;
    if (packOwned.has(`${SKILLS_FOLDER}/${copy.skill}`)) continue;
    const folder = `${copy.folder}/${copy.skill}`;
    const files = copies.get(folder) ?? /* @__PURE__ */ new Map();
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
      const bytes = readOrUndefined(join4(root, original, rest));
      const message = bytes === void 0 ? `This copy's original, ${original}/${rest}, is gone.` : copied === void 0 ? `The original ${original}/${rest} has no copy at this path.` : hashFile(rest, bytes) !== copied ? `This copy differs from its original, ${original}/${rest}.` : void 0;
      if (message === void 0) continue;
      found.push({
        rule: "skill-copy-stale",
        severity: "error",
        file: `${folder}/${rest}`,
        message,
        fix: "Copy the project's skills again with keelson sync."
      });
    }
  }
  return found.sort((a, b) => a.file < b.file ? -1 : 1);
}
function sources(lockfile, sourcesByName) {
  const found = [];
  const locked = [
    ...Object.keys(lockfile.packs).map((name) => ({ name, kind: "pack" })),
    ...Object.keys(lockfile.bundles ?? {}).map((name) => ({
      name,
      kind: "bundle"
    }))
  ].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const { name, kind } of locked) {
    const source = name.slice(0, name.indexOf("/"));
    const location = Object.hasOwn(sourcesByName, source) ? sourcesByName[source] : void 0;
    if (location === void 0) {
      found.push({
        rule: "source-not-named",
        severity: "error",
        file: CONFIG_PATH,
        pack: name,
        message: `The ${kind} ${name} comes from the source ${source}, which the keelson file does not name.`,
        fix: `Add the source ${source} with keelson source add, naming a released source.`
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
function factsSecrets(root) {
  const bytes = readOrUndefined(join4(root, FACTS_PATH));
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
  const file = relative(root, read.path).split(sep).join("/");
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
      ...projectSkillCopies(root, lockfile)
    );
    if (configRead.state !== "invalid") {
      const named = configRead.state === "valid" ? configRead.value.sources : {};
      findings.push(...sources(lockfile, named));
    }
  }
  findings.push(...factsSecrets(root), ...hookWarnings(root));
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return {
    packs: Object.keys(lockfile?.packs ?? {}).length,
    errors: findings.length - warnings,
    warnings,
    findings
  };
}
function plural(count, word) {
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
    `verify: ${plural(report2.packs, "pack")} checked: ${plural(report2.errors, "error")}, ${plural(report2.warnings, "warning")}.`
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
var USAGE = `Usage: node .agents/keelson/runner.mjs <command> [--json]

Commands:
  verify   Check pack-owned and generated files against the lockfile.

Options:
  --json   Print verify's report as data.
`;
var LATER = ["checks", "sync", "hook"];
function runRunner(argv, io) {
  const json = argv.includes("--json");
  const words = argv.filter((arg) => arg !== "--json");
  const command = words[0];
  if (command === "verify") {
    const major = Number(io.nodeVersion.split(".")[0]);
    if (!(major >= RUNNER_NODE_MAJOR)) {
      io.err(
        `keelson runner: verify needs Node ${RUNNER_NODE_MAJOR} or later; this is Node ${io.nodeVersion}.
`
      );
      return io.env.CI !== void 0 ? 1 : 0;
    }
  }
  if (command === void 0) {
    io.err(USAGE);
    return 2;
  }
  if (LATER.includes(command)) {
    io.err(
      `keelson runner: ${command} is not in this version of the runner.
`
    );
    return 2;
  }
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

// src/runner/main.ts
function isProgram(moduleUrl, main, script) {
  if (main !== void 0) return main;
  if (script === void 0) return false;
  try {
    return realpathSync(script) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}
function runnerRoot(moduleUrl) {
  return resolve2(dirname2(fileURLToPath(moduleUrl)), "..", "..");
}
if (isProgram(import.meta.url, import.meta.main, process.argv[1])) {
  process.exitCode = runRunner(process.argv.slice(2), {
    out: (text2) => process.stdout.write(text2),
    err: (text2) => process.stderr.write(text2),
    env: process.env,
    nodeVersion: process.versions.node,
    root: runnerRoot(import.meta.url)
  });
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
