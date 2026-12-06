// What the blueprints page reads at build time: the drawn scenes and the
// samples. The rules that turn them into marks are in blueprints.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { profile } from "../data/profile";
import { FOLDERS } from "../kit/folders";
import { drawnScenes, sampleInfo, type Inputs } from "./blueprints";
import { SAMPLES, sampleIds } from "./code-build";

// A scene is drawn when its file is in site/src/jobs, as the MCP server
// counts it, or when its job folder there is switched on. The folders come
// from src/kit/folders.ts, the same list the cabinet reads.
const sceneFiles = Object.keys(import.meta.glob("../jobs/*.ts"));

export function blueprintInputs(): Inputs {
  const scenes = drawnScenes(sceneFiles, FOLDERS);
  const samples = sampleIds().map((name) => ({
    name,
    raw: JSON.parse(
      readFileSync(join(SAMPLES, name, "site.json"), "utf8"),
    ) as unknown,
  }));
  return {
    scenes,
    samples: samples.map(({ name, raw }) => sampleInfo(name, raw)),
    // The guided build lives in the MCP server (pull request 70). It joins
    // here, with a link to where it starts, once that server is live.
    guided: {},
    repo: profile.repo,
  };
}
