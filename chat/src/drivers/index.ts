// Picks the model's driver from the config: recorded, or live (slice 2).

import type { ChatConfig } from "../config.ts";
import type { Driver } from "./driver.ts";
import { liveDriver, NO_KEY } from "./live.ts";
import { recordedDriver, type Recording } from "./recorded.ts";

export type { Driver } from "./driver.ts";

/** What a driver may need from the Worker's env. */
export interface DriverEnv {
  /** The recorded talks, bundled at build time. */
  recordings: readonly Recording[];
  /**
   * The API key, for live mode. A secret: set by hand at Cloudflare, or in
   * the environment of the one command. Never in the repo or wrangler.jsonc.
   */
  apiKey?: string | undefined;
  /** The fetch the live driver calls with. The platform's own if left out. */
  fetch?: typeof fetch;
}

/** The driver for this config. live with no key throws, and says what is missing. */
export function driverFor(
  config: Pick<ChatConfig, "mode">,
  env: DriverEnv,
): Driver {
  if (config.mode === "recorded") return recordedDriver(env.recordings);
  if (env.apiKey === undefined || env.apiKey === "") throw new Error(NO_KEY);
  return liveDriver({
    apiKey: env.apiKey,
    ...(env.fetch === undefined ? {} : { fetch: env.fetch }),
  });
}
