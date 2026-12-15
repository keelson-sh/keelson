// keelson-echo: a dependency-free MCP server over stdio, for keelson's
// real-session checklist (docs/spec/adapters.md, "Real-session checklist").
// `npm run session-fixture` copies it into the fixture repository as a
// project file, and the sample pack's MCP entry starts it with
// `node mcp/keelson-echo.mjs`, so nothing needs installing (ADR 0029).
//
// It reads one JSON-RPC message per line on stdin and answers on stdout.
// Its one tool, `keelson_echo`, returns the `text` it is given, prefixed
// with the value of the KEELSON_ECHO_PREFIX environment variable when that
// is set, which shows whether the agent passed the variable through.

import { createInterface } from "node:readline";

const SERVER = { name: "keelson-echo", version: "1.0.0" };
const PROTOCOL_VERSION = "2025-06-18";

const TOOL = {
  name: "keelson_echo",
  description:
    "Returns the text it is given, prefixed with the value of KEELSON_ECHO_PREFIX when that variable is set.",
  inputSchema: {
    type: "object",
    properties: {
      text: { type: "string", description: "The text to return." },
    },
    required: ["text"],
  },
};

function send(message) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
}

function call(id, params) {
  if (params?.name !== TOOL.name) {
    send({
      id,
      error: { code: -32602, message: `Unknown tool: ${params?.name}` },
    });
    return;
  }
  const text = params.arguments?.text;
  if (typeof text !== "string") {
    send({
      id,
      result: {
        content: [{ type: "text", text: "The text argument is missing." }],
        isError: true,
      },
    });
    return;
  }
  const prefix = process.env.KEELSON_ECHO_PREFIX ?? "";
  send({ id, result: { content: [{ type: "text", text: prefix + text }] } });
}

function handle(message) {
  const { id, method, params } = message;
  // A notification, such as notifications/initialized, gets no answer.
  if (id === undefined) return;
  switch (method) {
    case "initialize":
      send({
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER,
        },
      });
      return;
    case "ping":
      send({ id, result: {} });
      return;
    case "tools/list":
      send({ id, result: { tools: [TOOL] } });
      return;
    case "tools/call":
      call(id, params);
      return;
    default:
      send({
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
  }
}

process.stderr.write("keelson-echo: started\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  if (line.trim() === "") return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    send({ id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  handle(message);
});
