// The jobs whose scenes are drawn from the kit by src/kit/KitScene.astro,
// by their ids. Prior authorization keeps its own drawing for now, so it
// is not here. Each job's page plays its scene when its switch is on.

import type { Script } from "../kit/script";
import {
  JOB_ID as WAREHOUSE,
  script as warehouse,
} from "./data-warehouse-chat-bot.script";
import { JOB_ID as EBAY, script as ebay } from "./ebay-store-agent.script";

export const KIT_SCENES: Record<string, Script> = {
  [EBAY]: ebay,
  [WAREHOUSE]: warehouse,
};

/** Each job's switch, in src/switches.ts. */
export const KIT_SWITCHES: Record<string, string> = {
  [EBAY]: "ebayStoreScene",
  [WAREHOUSE]: "dataWarehouseScene",
};
