// The agents' config files keelson edits but does not own: the JSON tree
// that keeps every key and value (C48), the minimal TOML reader (C40), and
// the MCP entry keys and hashes verify reads them with.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JsonSyntaxError } from "../src/formats/json.ts";
import {
  jsonNode,
  memberOf,
  parseJsonTree,
  removeMember,
  renderJsonTree,
  setMember,
  type JsonObject,
} from "../src/formats/json-tree.ts";
import {
  configFormat,
  mcpKey,
  mcpPlaceOf,
  readMcpEntry,
  type McpPlace,
} from "../src/formats/mcp-entries.ts";
import {
  lookupToml,
  readToml,
  TomlError,
  TomlOther,
  tomlKey,
  tomlString,
} from "../src/formats/toml.ts";
import { hashFile } from "../src/hash/content-hash.ts";

describe("a JSON config file as a tree", () => {
  it("keeps every key in its order and every value as written", () => {
    const text =
      '{"10": 1.50, "b": "\\u0041", "a": [true, null, 12345678901234567890], "e": {}, "f": []}';
    const tree = parseJsonTree(text);
    assert.equal(
      renderJsonTree(tree),
      [
        "{",
        '  "10": 1.50,',
        '  "b": "\\u0041",',
        '  "a": [',
        "    true,",
        "    null,",
        "    12345678901234567890",
        "  ],",
        '  "e": {},',
        '  "f": []',
        "}",
        "",
      ].join("\n"),
    );
  });

  it("writes what JSON.stringify writes with two spaces, for a file in that layout", () => {
    const value = { mcpServers: { a: { command: "node", args: ["x"] } } };
    const text = `${JSON.stringify(value, null, 2)}\n`;
    assert.equal(renderJsonTree(parseJsonTree(text)), text);
    assert.equal(renderJsonTree({ root: jsonNode(value), bom: false }), text);
  });

  it("keeps a byte order mark", () => {
    const tree = parseJsonTree('﻿{"a": 1}');
    assert.equal(tree.bom, true);
    assert.equal(renderJsonTree(tree), '﻿{\n  "a": 1\n}\n');
  });

  it("reads only plain JSON: a comment or a trailing comma is an error", () => {
    for (const text of ['{"a": 1,}', '{\n  // note\n  "a": 1\n}', ""]) {
      assert.throws(() => parseJsonTree(text), JsonSyntaxError);
    }
  });

  it("finds the last member of a name, and sets and removes every one", () => {
    const tree = parseJsonTree('{"a": 1, "b": 2, "a": 3}');
    const root = tree.root as JsonObject;
    assert.deepEqual(memberOf(root, "a"), { kind: "leaf", raw: "3" });
    assert.equal(memberOf(root, "c"), undefined);
    setMember(root, "a", jsonNode("x"));
    setMember(root, "c", jsonNode(["y"]));
    assert.equal(
      renderJsonTree(tree),
      '{\n  "a": "x",\n  "b": 2,\n  "c": [\n    "y"\n  ]\n}\n',
    );
    setMember(root, "a", jsonNode("z"));
    removeMember(root, "c");
    removeMember(root, "b");
    assert.equal(renderJsonTree(tree), '{\n  "a": "z"\n}\n');
  });
});

describe("the minimal TOML reader", () => {
  const document = [
    "# settings",
    'model = "example"',
    "",
    "[profiles.fast] # a comment",
    "effort = 1",
    "",
    "# the next table",
    "[mcp_servers.own]",
    'command = """',
    "node",
    '"""',
    "args = [",
    "  'a', # first",
    '  "b\\tc",',
    "]",
    "env = { HOME = '/x', a.b = true }",
    "",
    '[mcp_servers."quoted name"]',
    "when = 1979-05-27 07:32:00Z",
    "",
  ].join("\n");

  it("reads where each table and pair sits, and decodes strings, arrays and inline tables", () => {
    const items = readToml(document);
    assert.deepEqual(
      items.map((item) => [
        item.kind,
        item.path.join("."),
        document.slice(item.start, item.end).split("\n")[0],
      ]),
      [
        ["pair", "model", 'model = "example"'],
        ["table", "profiles.fast", "[profiles.fast] # a comment"],
        ["pair", "profiles.fast.effort", "effort = 1"],
        ["table", "mcp_servers.own", "[mcp_servers.own]"],
        ["pair", "mcp_servers.own.command", 'command = """'],
        ["pair", "mcp_servers.own.args", "args = ["],
        ["pair", "mcp_servers.own.env", "env = { HOME = '/x', a.b = true }"],
        ["table", "mcp_servers.quoted name", '[mcp_servers."quoted name"]'],
        ["pair", "mcp_servers.quoted name.when", "when = 1979-05-27 07:32:00Z"],
      ],
    );
    const own = lookupToml(items, ["mcp_servers", "own"]);
    assert.deepEqual(
      own.value,
      new Map<string, unknown>([
        ["command", "node\n"],
        ["args", ["a", "b\tc"]],
        [
          "env",
          new Map<string, unknown>([
            ["HOME", "/x"],
            ["a", new Map([["b", true]])],
          ]),
        ],
      ]),
    );
    assert.equal(
      document.slice(own.table?.start, own.table?.end),
      document.slice(
        document.indexOf("[mcp_servers.own]"),
        document.indexOf('\n\n[mcp_servers."quoted') + 1,
      ),
    );
    const quoted = lookupToml(items, ["mcp_servers", "quoted name"]);
    assert.deepEqual(
      quoted.value,
      new Map([["when", new TomlOther("1979-05-27 07:32:00Z")]]),
    );
  });

  it("decodes the escapes and forms of TOML strings", () => {
    const items = readToml(
      [
        'a = "\\u00e9\\U0001F600\\x41\\e\\\\"',
        'b = """\\',
        '    joined"""',
        "c = '''",
        "raw \\n'''",
        "d = '''x'''''",
        'e = """x"""""',
        "f = false",
        "g = [",
        "  'x',",
        "]",
        "h = { a.b = 'y', a.c = 'z' }",
      ].join("\r\n"),
    );
    assert.deepEqual(
      items.map((item) => item.value),
      [
        "é😀A\u001b\\",
        "joined",
        "raw \\n",
        "x''",
        'x""',
        false,
        ["x"],
        new Map([
          [
            "a",
            new Map([
              ["b", "y"],
              ["c", "z"],
            ]),
          ],
        ]),
      ],
    );
  });

  it("finds every piece of a path: subtables, dotted pairs and inline definitions", () => {
    const text = [
      "mcp_servers.a.command = 'x'",
      "[mcp_servers]",
      "b = { command = 'y' }",
      "[mcp_servers.a.env]",
      "K = 'v'",
      "[[mcp_servers.c.list]]",
      "n = 1",
      "",
    ].join("\n");
    const items = readToml(text);
    const a = lookupToml(items, ["mcp_servers", "a"]);
    assert.deepEqual(
      a.value,
      new Map<string, unknown>([
        ["command", "x"],
        ["env", new Map([["K", "v"]])],
      ]),
    );
    assert.equal(a.table, undefined);
    assert.equal(a.spans.length, 2);
    assert.equal(a.closed, false);
    const b = lookupToml(items, ["mcp_servers", "b"]);
    assert.deepEqual(b.value, new Map([["command", "y"]]));
    const c = lookupToml(items, ["mcp_servers", "c"]);
    assert.deepEqual(c.value, new Map([["list", new TomlOther("[[]]")]]));
    assert.equal(lookupToml(items, ["mcp_servers", "d"]).value, undefined);
  });

  it("says when a parent of the path is a value or an array of tables", () => {
    for (const text of [
      "mcp_servers = { a = { command = 'x' } }\n",
      "[[mcp_servers]]\nname = 'x'\n",
      "[mcp_servers]\na = 'x'\n",
    ]) {
      const found = lookupToml(readToml(text), ["mcp_servers", "a", "env"]);
      assert.equal(found.closed, true, text);
    }
    const inline = lookupToml(
      readToml("mcp_servers = { a = { command = 'x' } }\n"),
      ["mcp_servers", "a"],
    );
    assert.deepEqual(inline.value, new Map([["command", "x"]]));
  });

  it("stops with the line where the text is not TOML as it reads it", () => {
    for (const [text, line] of [
      ['a = "open', 1],
      ["\n[table", 2],
      ["a = 1 b", 1],
      ["= 1", 1],
      ["a 1", 1],
      ["a = [1 2]", 1],
      ["a = {b = 1 c = 2}", 1],
      ["a = {b 1}", 1],
      ['a = "\\q"', 1],
      ['a = "\\u12"', 1],
      ["a = 'x\ny'", 1],
      ["a = '''x", 1],
      ['"""k""" = 1', 1],
      ["a =", 1],
      ['a = "x\ny"', 1],
    ] as const) {
      assert.throws(
        () => readToml(text),
        (error: unknown) => error instanceof TomlError && error.line === line,
        text,
      );
    }
  });

  it("writes keys bare when it can and strings with TOML's escapes", () => {
    assert.equal(tomlKey("mcp_servers"), "mcp_servers");
    assert.equal(tomlKey("a.b"), '"a.b"');
    assert.equal(tomlString('say "hi"\u007f'), '"say \\"hi\\"\\u007F"');
    assert.deepEqual(
      readToml(`a = ${tomlString('say "hi"\u007f\n')}`)[0]?.value,
      'say "hi"\u007f\n',
    );
  });
});

describe("MCP entry keys and hashes", () => {
  const place: McpPlace = {
    path: ".mcp.json",
    keys: ["mcpServers"],
    name: "example-server",
  };

  it("names the file, the keys and the server, and reads them back", () => {
    assert.equal(mcpKey(place), ".mcp.json#mcp/mcpServers/example-server");
    const odd = { path: "a.json", keys: ["x/y", "~"], name: "z" };
    assert.equal(mcpKey(odd), "a.json#mcp/x~1y/~0/z");
    assert.deepEqual(mcpPlaceOf(mcpKey(odd)), odd);
    for (const key of [
      "AGENTS.md#keelson",
      "#mcp/a/b",
      "a.json#mcp/name",
      "a.json#mcp/a//b",
      ".mcp.json",
    ]) {
      assert.equal(mcpPlaceOf(key), undefined, key);
    }
  });

  it("reads TOML from a .toml file and JSON from any other", () => {
    assert.equal(configFormat(".codex/config.toml"), "toml");
    assert.equal(configFormat("opencode.jsonc"), "json");
  });

  it("hashes the entry's canonical form: JSON without spaces, keys sorted", () => {
    const canonical = '{"args":["x"],"command":"node","env":{"K":"${K}"}}';
    const expected = hashFile(".mcp.json", canonical);
    const json = JSON.stringify({
      mcpServers: {
        "example-server": { command: "node", env: { K: "${K}" }, args: ["x"] },
      },
    });
    assert.deepEqual(readMcpEntry(place, json), {
      state: "found",
      hash: expected,
    });
    const toml = [
      "[mcp_servers.example-server]",
      'command = "node"',
      'args = ["x"]',
      'env = { K = "${K}" }',
      "",
    ].join("\n");
    const tomlPlace = {
      ...place,
      path: "a/.mcp.json.toml",
      keys: ["mcp_servers"],
    };
    assert.deepEqual(readMcpEntry(tomlPlace, toml), {
      state: "found",
      hash: hashFile(".mcp.json.toml", canonical),
    });
    const other = readMcpEntry(
      tomlPlace,
      "[mcp_servers.example-server]\ntimeout = 20\nflag = true\n",
    );
    assert.deepEqual(other, {
      state: "found",
      hash: hashFile(".mcp.json.toml", '{"flag":true,"timeout":{"toml":"20"}}'),
    });
  });

  it("tells an absent entry from a file it cannot read", () => {
    for (const json of ["{}", '{"mcpServers": []}', '{"mcpServers": {}}']) {
      assert.deepEqual(readMcpEntry(place, json), { state: "absent" });
    }
    assert.equal(readMcpEntry(place, "{,}").state, "unreadable");
    const toml = { ...place, path: "config.toml" };
    assert.deepEqual(readMcpEntry(toml, "a = 1\n"), { state: "absent" });
    assert.deepEqual(readMcpEntry(toml, "a = \n"), {
      state: "unreadable",
      message: "Expected a value on line 1",
    });
  });
});
