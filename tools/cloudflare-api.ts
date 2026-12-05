// One call to Cloudflare's API for one zone.
//
// Not written yet. The tests in cloudflare-api.test.ts say what it must do.

import type { Call } from "./zone.ts";

/** A way to call Cloudflare's API for this zone, with this token. Not written yet. */
export function cloudflareApi(
  token: string,
  zoneId: string,
  fetchIt: typeof fetch = fetch,
): Call {
  return () =>
    Promise.resolve({
      status: 99,
      body: `Not written yet (${String(token.length)}, ${zoneId}, ${typeof fetchIt}).`,
    });
}
