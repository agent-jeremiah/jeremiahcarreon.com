// The server behind the one local command, from direction/14: the site,
// the MCP server, and the chat on one machine, with Node only.
//
// It serves the built site the way Cloudflare does, from the same files
// and the same _headers: a page built as create.html is at /create, and
// /create/ and /create.html are sent on there. An address with no file
// gets 404.html with the status 404. It hands /api/chat to the chat and
// /mcp to the MCP server, each a plain fetch handler, and streams their
// answers back as they come.
//
// The caller decides where it listens. The command listens on 127.0.0.1
// only, so nothing outside this machine can reach it.

import { createReadStream, existsSync, statSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { Readable } from "node:stream";

/** A Worker's fetch handler, as the chat and the MCP server have. */
export type Handler = (request: Request) => Promise<Response>;

/** One block of _headers: a path pattern and the headers it adds. */
export interface HeaderRule {
  pattern: string;
  headers: Record<string, string>;
}

export interface LocalOptions {
  /** The built site's folder. */
  root: string;
  rules: readonly HeaderRule[];
  chat: Handler;
  mcp: Handler;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".sig": "application/octet-stream",
};

/** The rules in a _headers file. Lines with # are comments. */
export function headerRules(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), headers: {} });
      continue;
    }
    const at = line.indexOf(":");
    const rule = rules.at(-1);
    if (at < 0 || rule === undefined) continue;
    rule.headers[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return rules;
}

/** Whether a rule's pattern covers a path. A * covers the rest. */
const covers = (pattern: string, path: string) =>
  pattern.endsWith("*")
    ? path.startsWith(pattern.slice(0, -1))
    : pattern === path;

/** The headers the rules give one path. */
function headersFor(rules: readonly HeaderRule[], path: string) {
  return Object.assign(
    {},
    ...rules
      .filter((rule) => covers(rule.pattern, path))
      .map((rule) => rule.headers),
  ) as Record<string, string>;
}

/** A file inside the site, or null. Nothing outside the site is ever read. */
function fileIn(root: string, path: string): string | null {
  const full = normalize(join(root, path));
  if (
    full !== root &&
    !full.startsWith(root.endsWith(sep) ? root : root + sep)
  ) {
    return null;
  }
  return existsSync(full) && statSync(full).isFile() ? full : null;
}

/** Sends a file, with its type and the site's headers. */
function sendFile(
  response: ServerResponse,
  file: string,
  status: number,
  headers: Record<string, string>,
  head: boolean,
) {
  response.writeHead(status, {
    ...headers,
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "content-length": String(statSync(file).size),
  });
  if (head) {
    response.end();
    return;
  }
  createReadStream(file).pipe(response);
}

/** Answers from the built site. */
function serveSite(
  options: LocalOptions,
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
) {
  const headers = headersFor(options.rules, path);
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { ...headers, allow: "GET, HEAD" });
    response.end();
    return;
  }
  const head = request.method === "HEAD";
  // Sent on, as Cloudflare's drop-trailing-slash does.
  const bare =
    path.length > 1 && path.endsWith("/")
      ? path.slice(0, -1)
      : path.endsWith(".html") && path !== "/index.html"
        ? path.slice(0, -".html".length)
        : null;
  if (bare !== null && fileIn(options.root, `${bare}.html`) !== null) {
    response.writeHead(307, { ...headers, location: bare });
    response.end();
    return;
  }
  const file =
    path === "/"
      ? fileIn(options.root, "index.html")
      : (fileIn(options.root, `${path}.html`) ?? fileIn(options.root, path));
  if (file !== null) {
    sendFile(response, file, 200, headers, head);
    return;
  }
  const missing = fileIn(options.root, "404.html");
  if (missing === null) {
    response.writeHead(404, headers);
    response.end();
    return;
  }
  sendFile(response, missing, 404, headers, head);
}

/** Hands a request to a fetch handler, and streams its answer back. */
async function serveHandler(
  handler: Handler,
  request: IncomingMessage,
  response: ServerResponse,
  base: string,
) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const body = Buffer.concat(chunks);
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === "string") headers.set(name, value);
  }
  // The caller's address, as Cloudflare gives it to a Worker. The chat
  // counts by a hash of it and never keeps it.
  headers.set("cf-connecting-ip", request.socket.remoteAddress ?? "");
  const method = request.method ?? "GET";
  const answer = await handler(
    new Request(new URL(request.url ?? "/", base), {
      method,
      headers,
      ...(method === "GET" || method === "HEAD" ? {} : { body }),
    }),
  );
  response.writeHead(answer.status, Object.fromEntries(answer.headers));
  if (answer.body === null) {
    response.end();
    return;
  }
  Readable.fromWeb(
    answer.body as import("node:stream/web").ReadableStream,
  ).pipe(response);
}

/** The server. The caller says where it listens. */
export function createLocalServer(options: LocalOptions): Server {
  return createServer((request, response) => {
    const base = `http://${request.headers.host ?? "127.0.0.1"}`;
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url ?? "/", base).pathname);
    } catch {
      path = "/\0";
    }
    const handler =
      path === "/api/chat"
        ? options.chat
        : path === "/mcp"
          ? options.mcp
          : null;
    if (handler === null) {
      serveSite(options, request, response, path);
      return;
    }
    serveHandler(handler, request, response, base).catch(() => {
      // No detail goes back, and nothing of the request is logged.
      if (!response.headersSent) {
        response.writeHead(500, {
          "content-type": "text/plain; charset=utf-8",
        });
      }
      response.end("Something went wrong on this machine's server.");
    });
  });
}
