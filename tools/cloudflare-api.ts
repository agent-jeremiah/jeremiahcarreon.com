// One call to Cloudflare's API for one zone.
//
// The token goes out with every call. So a call can only go to
// Cloudflare's API host, over https, for the one zone, and a redirect is
// never followed. The token is in one header and nowhere else.

import type { Answer, Call } from "./zone.ts";

const API = "https://api.cloudflare.com/client/v4/zones";

// A zone's ID, and the paths this tool asks for under it.
const ZONE_ID = /^[0-9a-f]{32}$/;
const PATH = /^(\/[a-z0-9_]+)*$/;

// Fifteen seconds for one whole answer.
const TIME_LIMIT = 15_000;

const NO_ANSWER: Answer = { status: 0, body: undefined };

/**
 * A way to call Cloudflare's API for this zone, with this token. An
 * answer comes back as its status and its JSON. With no answer, or with a
 * zone ID or a path that is not in shape, the status is 0.
 */
export function cloudflareApi(
  token: string,
  zoneId: string,
  fetchIt: typeof fetch = fetch,
): Call {
  return async (method, path, body) => {
    if (!ZONE_ID.test(zoneId) || !PATH.test(path)) return NO_ANSWER;

    let response: Response;
    try {
      response = await fetchIt(`${API}/${zoneId}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        // A redirect could carry the token to another host.
        redirect: "manual",
        signal: AbortSignal.timeout(TIME_LIMIT),
      });
    } catch {
      return NO_ANSWER;
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      json = undefined;
    }
    return { status: response.status, body: json };
  };
}
