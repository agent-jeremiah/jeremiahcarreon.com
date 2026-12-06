// The wiring for a job drawn from the kit. It compiles the job's script,
// the same one src/kit/KitScene.astro drew, and the player plays
// it like any job.

import { KIT_SCENES } from "../jobs/kit-scenes";
import { compile } from "../kit/script";
import { startStage } from "./stage-player";

for (const root of document.querySelectorAll<HTMLElement>(
  "[data-stage-job][data-kit-scene]",
)) {
  const script = KIT_SCENES[root.dataset.stageJob ?? ""];
  if (script === undefined) continue;
  startStage(
    root,
    compile(script),
    script.beats.map((beat) => ({
      id: beat.id,
      title: beat.title,
      caption: beat.caption,
    })),
    {
      ...(script.end === undefined ? {} : { end: script.end }),
      ...(script.ways === undefined ? {} : { sendTape: script.ways }),
    },
  );
}
