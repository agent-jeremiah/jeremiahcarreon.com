// The chat's MCP client. It speaks JSON-RPC over HTTP to the MCP server,
// the same protocol any visitor's agent speaks, with no side door into the
// server's code. It sends one message per POST and reads one JSON answer.
//
// The transport is any fetch-like function. On Cloudflare it is the
// service binding to the MCP Worker. In the local bundle it is plain HTTP
// to 127.0.0.1. In the tests it is the real server's own handler.
//
// One client lives as long as its Worker instance. It shakes hands once,
// and keeps the tool list and the scene format, so each turn asks for
// neither again.

import { CHAT_CLIENT } from "../../mcp/src/record.ts";

export type Transport = (request: Request) => Promise<Response>;

/** The chat package's version. A test holds it equal to package.json's. */
export const CHAT_VERSION = "1.0.0";

/** The protocol versions the client speaks, newest first. */
export const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];

/** A tool, as tools/list gives it. */
export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

/** A tool's answer: whether it went well, and its text parts. */
export interface ToolAnswer {
  ok: boolean;
  parts: string[];
}

/** The server did not answer as the protocol says. It holds no detail. */
export class McpError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export class McpClient {
  readonly #transport: Transport;
  readonly #endpoint: string;
  #id = 0;
  #version: string | null = null;
  #ready: Promise<void> | null = null;
  #tools: Promise<McpTool[]> | null = null;
  #format: Promise<string[]> | null = null;

  constructor(transport: Transport, endpoint: string) {
    this.#transport = transport;
    this.#endpoint = endpoint;
  }

  async #post(message: Record<string, unknown>): Promise<Response> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      // The server keeps no session, so each call says who sent it.
      "user-agent": `${CHAT_CLIENT}/${CHAT_VERSION}`,
    };
    if (this.#version !== null) headers["mcp-protocol-version"] = this.#version;
    return this.#transport(
      new Request(this.#endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", ...message }),
      }),
    );
  }

  async #request(
    method: string,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    this.#id += 1;
    const id = this.#id;
    const response = await this.#post({ id, method, params });
    if (!response.ok) {
      throw new McpError(
        `The server answered ${method} with ${String(response.status)}.`,
      );
    }
    const body: unknown = await response.json();
    if (!isRecord(body) || body.jsonrpc !== "2.0" || body.id !== id) {
      throw new McpError(`The server's answer to ${method} is not JSON-RPC.`);
    }
    if (body.error !== undefined || !isRecord(body.result)) {
      throw new McpError(`The server gave an error for ${method}.`);
    }
    return body.result;
  }

  async #handshake(): Promise<void> {
    const result = await this.#request("initialize", {
      protocolVersion: PROTOCOLS[0],
      capabilities: {},
      clientInfo: { name: CHAT_CLIENT, version: CHAT_VERSION },
    });
    const version = result.protocolVersion;
    if (typeof version !== "string" || !PROTOCOLS.includes(version)) {
      throw new McpError("The server speaks no version this client knows.");
    }
    this.#version = version;
    const response = await this.#post({ method: "notifications/initialized" });
    if (!response.ok) {
      throw new McpError("The server did not take the initialized notice.");
    }
  }

  /** Shakes hands once. If it fails, the next call tries again. */
  ready(): Promise<void> {
    this.#ready ??= this.#handshake().catch((error: unknown) => {
      this.#ready = null;
      this.#version = null;
      throw error;
    });
    return this.#ready;
  }

  async #listTools(): Promise<McpTool[]> {
    await this.ready();
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    // A server may give its list in pages. This one gives one.
    for (let page = 0; page < 10; page += 1) {
      const result = await this.#request(
        "tools/list",
        cursor === undefined ? {} : { cursor },
      );
      if (!Array.isArray(result.tools)) {
        throw new McpError("The server's tool list is not a list.");
      }
      for (const tool of result.tools as unknown[]) {
        if (
          isRecord(tool) &&
          typeof tool.name === "string" &&
          isRecord(tool.inputSchema)
        ) {
          tools.push(tool as unknown as McpTool);
        }
      }
      if (typeof result.nextCursor !== "string") return tools;
      cursor = result.nextCursor;
    }
    return tools;
  }

  /** The server's tools, asked for once. */
  tools(): Promise<McpTool[]> {
    this.#tools ??= this.#listTools().catch((error: unknown) => {
      this.#tools = null;
      throw error;
    });
    return this.#tools;
  }

  async #readFormat(): Promise<string[]> {
    const answer = await this.call("get_scene_format", {});
    if (!answer.ok || answer.parts.length !== 4) {
      throw new McpError("The server's scene format is not in four parts.");
    }
    return answer.parts;
  }

  /** The scene format's four parts, asked for once. */
  sceneFormat(): Promise<string[]> {
    this.#format ??= this.#readFormat().catch((error: unknown) => {
      this.#format = null;
      throw error;
    });
    return this.#format;
  }

  /** Calls one tool. A tool that says no is an answer. A broken call throws. */
  async call(name: string, args: Record<string, unknown>): Promise<ToolAnswer> {
    await this.ready();
    const result = await this.#request("tools/call", {
      name,
      arguments: args,
    });
    if (!Array.isArray(result.content)) {
      throw new McpError("The server's tool answer has no content.");
    }
    const parts = (result.content as unknown[]).flatMap((part) =>
      isRecord(part) && part.type === "text" && typeof part.text === "string"
        ? [part.text]
        : [],
    );
    return { ok: result.isError !== true, parts };
  }
}
