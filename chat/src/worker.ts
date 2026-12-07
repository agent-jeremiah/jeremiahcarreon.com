// The chat's own Worker, on the site's origin by route, apart from the
// site. A fault here can't take the site down. It only wires its env to
// handleChat, in handle.ts, which holds all it does.

import type { DurableObjectNamespace, Fetcher } from "./cloudflare.ts";
import { configFrom, type ChatConfig } from "./config.ts";
import type { Counter } from "./counter.ts";
import { durableCounter } from "./durable.ts";
import { driverFor, type Driver } from "./drivers/index.ts";
import { handleChat } from "./handle.ts";
import type { Transport } from "./mcp-client.ts";
import { recordNowhere } from "./record.ts";
import { RECORDINGS } from "./recordings.ts";

export { ChatCounter } from "./durable.ts";
export { handleChat } from "./handle.ts";

export interface Env {
  /** The service binding to the MCP server's Worker. */
  MCP: Fetcher;
  /** The ChatCounter Durable Object. */
  COUNTER: DurableObjectNamespace<Counter>;
  /** recorded or live. recorded unless set otherwise. */
  CHAT_MODE?: string;
  /** The model in live mode. Sonnet 5.5 when it is not set. */
  CHAT_MODEL?: string;
  /** The API key, for live mode. A secret, set by hand at Cloudflare. */
  ANTHROPIC_API_KEY?: string;
}

const PATH = "/api/chat";

/** A driver that can't answer: live mode with no key. */
const unavailable = (): Driver => ({
  mode: "live",
  call: () => Promise.reject(new Error("Live mode has no key.")),
});

// Made once per instance, so the client, the system prompt, and the tools
// are made once too, and every turn sends them byte for byte the same.
const made = new WeakMap<
  object,
  { config: ChatConfig; driver: Driver; transport: Transport }
>();

function partsFor(env: Env) {
  let parts = made.get(env);
  if (parts === undefined) {
    const config = configFrom(env);
    let driver: Driver;
    try {
      driver = driverFor(config, {
        recordings: RECORDINGS,
        apiKey: env.ANTHROPIC_API_KEY,
      });
    } catch {
      driver = unavailable();
    }
    const binding = env.MCP;
    parts = {
      config,
      driver,
      transport: (request) => binding.fetch(request),
    };
    made.set(env, parts);
  }
  return parts;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== PATH) {
      return Promise.resolve(
        new Response("The chat answers at /api/chat.", {
          status: 404,
          headers: { "cache-control": "no-store" },
        }),
      );
    }
    const { config, driver, transport } = partsFor(env);
    return handleChat(request, {
      transport,
      counter: durableCounter(env.COUNTER),
      driver,
      recorder: recordNowhere,
      config,
      clock: () => Date.now(),
    });
  },
};
