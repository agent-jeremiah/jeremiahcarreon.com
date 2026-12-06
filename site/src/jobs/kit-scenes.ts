// The jobs whose scenes are drawn from the kit by src/kit/KitScene.astro,
// by their ids. Prior authorization keeps its own drawing for now, so it
// is not here. Each job's page plays its scene when its switch is on.

import type { Script } from "../kit/script";
import { JOB_ID as EBAY, script as ebay } from "./ebay-store-agent.script";
import {
  JOB_ID as INVENTORY,
  script as inventory,
} from "./inventory-sync.script";

export const KIT_SCENES: Record<string, Script> = {
  [EBAY]: ebay,
  [INVENTORY]: inventory,
};

/** Each job's switch, in src/switches.ts. */
export const KIT_SWITCHES: Record<string, string> = {
  [EBAY]: "ebayStoreScene",
  [INVENTORY]: "inventorySyncScene",
};
