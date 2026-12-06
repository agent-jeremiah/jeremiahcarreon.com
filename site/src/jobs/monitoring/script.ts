// Monitoring and observability, as a script: who is on stage, and what
// happens. A suggested scene from the storyboard in direction/02. He has
// not described this job yet. Its own objects and verbs are in this
// folder, and src/kit/KitScene.astro draws it.
//
// This job has no robot, since there is no AI in it. It has no "Break it",
// since the job is the trouble. The beacon is the big one here: this
// folder's drawings.ts gives it, and its job kind starts its amber light.
//
// Sample data only. No real service, tool, or reading. The dials and the
// graph show shapes, not numbers.

import type { Script } from "../../kit/script";
import type { MonitoringBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "monitoring";

export const script = {
  job: "pulse",
  notice: "Scripted demo with sample data. Not a real system.",
  end: "Done. This is a demo, so nothing was down.",
  // The alert's two lines, the same on each device.
  alert: ["Service B: too slow.", "Over its limit."],
  // What the phone shows once it is taken, and the line in the log.
  words: { taken: "On it", cause: "Out of connections" },
  cast: [
    { id: "services", object: "service-rack", label: "Services" },
    { id: "wall", object: "dashboard-wall", label: "Dashboard" },
    { id: "phone", object: "on-call-phone", label: "On call" },
  ],
  beats: [
    {
      id: "report",
      title: "Every service reports",
      caption: "Every service reports how it is doing.",
      verb: "report",
      at: "wall",
      from: "services",
      wire: 2,
      form: "pulse",
      tape: ["Heartbeats in."],
    },
    {
      id: "limit",
      title: "One goes past its limit",
      caption: "One goes past its limit.",
      verb: "exceed",
      at: "wall",
      from: "services",
      wire: 2,
      form: "alarm",
      tape: ["Service B over its limit."],
    },
    {
      id: "alert",
      title: "The alert goes out",
      caption: "The alert goes out on Slack, email, and text.",
      verb: "alert",
      at: "wall",
      tape: ["Alert sent: Slack, email, text."],
    },
    {
      id: "taken",
      title: "Someone takes it",
      caption: "Someone takes it.",
      verb: "take",
      at: "phone",
      form: "pulse",
      tape: ["Taken by the person on call."],
    },
    {
      id: "logs",
      title: "The cause is in the logs",
      caption: "The cause is in the logs.",
      verb: "find",
      at: "wall",
      from: "phone",
      tape: ["Cause found in the logs."],
    },
    {
      id: "clear",
      title: "It clears",
      caption: "It clears.",
      verb: "clear",
      at: "wall",
      from: "services",
      wire: 2,
      tape: ["Cleared."],
    },
  ],
} as const satisfies Script<MonitoringBeat>;
