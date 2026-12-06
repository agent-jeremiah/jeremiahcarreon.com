// Picks the model's driver from the config. Slice 1 has recorded only.

import type { ChatConfig } from "../config.ts";
import type { Driver } from "./driver.ts";
import { recordedDriver, type Recording } from "./recorded.ts";

export type { Driver } from "./driver.ts";

/** What a driver may need from the Worker's env. */
export interface DriverEnv {
  /** The recorded talks, bundled at build time. */
  recordings: readonly Recording[];
  // Slice 2 adds the API key here. It is a secret, set by hand at
  // Cloudflare, and never in the repo, in wrangler.jsonc, or on this VM.
}

/** The driver for this config. live comes in slice 2, and throws until then. */
export function driverFor(
  config: Pick<ChatConfig, "mode">,
  env: DriverEnv,
): Driver {
  if (config.mode === "recorded") return recordedDriver(env.recordings);
  throw new Error("The live driver comes in slice 2. Use recorded.");
}
