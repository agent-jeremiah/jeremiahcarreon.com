// The wiring for a job drawn from the kit. Each job lives in its own
// folder, src/jobs/<id>/. This page loads that job's job.ts, and no other
// job's, then compiles its script, the same one src/kit/KitScene.astro
// drew, and the player plays it like any job. The home page draws no job
// from the kit, so it loads none.

import { compileJob, type KitJob } from "../kit/script";
import { startStage } from "./stage-player";

const FOLDERS = import.meta.glob<KitJob>("../jobs/*/job.ts", {
  import: "default",
});

for (const root of document.querySelectorAll<HTMLElement>(
  "[data-stage-job][data-kit-scene]",
)) {
  const path = `../jobs/${root.dataset.stageJob ?? ""}/job.ts`;
  if (!Object.hasOwn(FOLDERS, path)) continue;
  void FOLDERS[path]().then((job) => {
    const script = job.script;
    startStage(
      root,
      compileJob(job),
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
  });
}
