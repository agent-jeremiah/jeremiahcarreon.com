// Sales call analysis, as a script: who is on stage, and what happens. A
// suggested scene from the storyboard in direction/02. He has not
// described this job yet. The shared kit and verbs are in src/kit/. Its
// own objects and verbs are in this folder. src/kit/KitScene.astro draws
// it, with this folder's drawings.
//
// Sample data only. No real call, recording, person, or product. The
// marks on the clipboard are a count the visitor can see.

import type { Script } from "../../kit/script";
import type { SalesBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "sales-call-analysis";

export const script = {
  job: "call",
  notice: "Scripted demo with sample data. Not a real call.",
  end: "Done. This is a demo, so no real call was heard.",
  lightEachBeat: true,
  // The tag on the card when the agent could not hear all of the call.
  words: { unsure: "Low confidence" },
  cast: [
    { id: "call", object: "call-desk", label: "The call" },
    { id: "agent", object: "robot-desk", label: "The agent" },
    { id: "board", object: "team-board", label: "Team board" },
  ],
  beats: [
    {
      id: "ends",
      title: "The call ends",
      caption: "A sales call ends.",
      verb: "produce",
      at: "call",
      form: "cassette",
      tape: ["Call ended. Recording saved."],
    },
    {
      id: "transcript",
      title: "Make the transcript",
      caption: "The recording becomes a transcript.",
      verb: "convert",
      at: "agent",
      from: "call",
      form: "transcript",
      tape: ["Transcript ready."],
    },
    {
      id: "checklist",
      title: "Check the call",
      caption: "The agent checks it against the checklist.",
      verb: "check",
      at: "agent",
      tape: ["Checklist done."],
    },
    {
      id: "notes",
      title: "Write it up",
      caption: "It writes a summary and coaching notes.",
      verb: "write",
      at: "agent",
      form: "card",
      tape: ["Summary and notes written."],
    },
    {
      id: "file",
      title: "File it",
      caption: "It files them where the team works.",
      verb: "deliver",
      at: "board",
      from: "agent",
      tape: ["Filed to the team board."],
    },
  ],
  troubles: [
    {
      id: "bad-audio",
      label: "Bad audio",
      from: "transcript",
      beats: [
        {
          caption: "The audio is bad, so the transcript has gaps.",
          verb: "convert",
          at: "agent",
          from: "call",
          form: "transcript",
          missing: 1,
          tape: ["Audio has gaps."],
        },
        {
          caption: "It marks the card low confidence.",
          verb: "write",
          at: "agent",
          form: "card",
          tape: ["Marked low confidence."],
        },
        {
          caption: "When it can't hear, it says so, and a person listens.",
          verb: "ask",
          at: "agent",
          tape: ["Sent to a person to listen."],
        },
      ],
    },
  ],
} as const satisfies Script<SalesBeat>;
