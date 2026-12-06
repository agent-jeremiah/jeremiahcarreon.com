// SQL reporting, as a script: who is on stage, and what happens. A
// suggested scene from the storyboard in direction/02. He has not
// described this job yet. The shared kit and verbs are in src/kit/. Its
// own objects and verbs are in this folder. src/kit/KitScene.astro draws
// it, with this folder's drawings.
//
// This job has no AI in it, so it has no robot. Sample data only. No real
// database, store, or channel, and no number anywhere. The channels are
// A, B, and C.

import type { Script } from "../../kit/script";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "sql-reporting";

export const script = {
  job: "report",
  notice: "Scripted demo with sample data. Not a real database.",
  end: "Done. This is a demo, so no report was sent.",
  lightEachBeat: true,
  words: {
    // The bubble, the query card's three lines, and the chart's channels.
    question: "Which channel sold the most last month?",
    sql1: "SELECT channel, SUM(total)",
    sql2: "FROM last_month",
    sql3: "GROUP BY channel",
    channel1: "A",
    channel2: "B",
    channel3: "C",
    // The database's drawers, and the tab that is its index.
    drawer1: "orders",
    drawer2: "channels",
    drawer3: "items",
    drawer4: "people",
    drawer5: "returns",
    index: "index",
  },
  cast: [
    { id: "person", object: "asker", label: "A person" },
    { id: "database", object: "database", label: "The database" },
    { id: "easel", object: "easel", label: "The chart" },
    { id: "calendar", object: "calendar", label: "The schedule" },
  ],
  beats: [
    {
      id: "ask",
      title: "Ask a question",
      caption: "Someone asks a question.",
      verb: "produce",
      at: "person",
      form: "question",
      tape: ["Question asked."],
    },
    {
      id: "query",
      title: "Make the query",
      caption: "The question becomes a query.",
      verb: "fold",
      at: "person",
      form: "query",
      tape: ["Query written."],
    },
    {
      id: "answer",
      title: "The database answers",
      caption: "The database answers.",
      verb: "answer",
      at: "database",
      form: "table",
      tape: ["Query run. Rows back."],
    },
    {
      id: "chart",
      title: "Make the chart",
      caption: "The table becomes a chart.",
      verb: "fill",
      at: "easel",
      from: "database",
      tape: ["Chart drawn."],
    },
    {
      id: "report",
      title: "Send the report",
      caption: "The report goes out on a schedule.",
      verb: "send",
      at: "calendar",
      from: "easel",
      form: "envelope",
      tape: ["Report sent on schedule."],
    },
  ],
  troubles: [
    {
      id: "slow-query",
      label: "A slow query",
      from: "answer",
      beats: [
        {
          caption: "The query runs slow.",
          verb: "wait",
          at: "database",
          tape: ["Query slow."],
        },
        {
          caption: "A tab is added to one drawer.",
          verb: "add",
          at: "database",
          tape: ["Index added."],
        },
        {
          caption: "A slow report gets an index, and not a bigger server.",
          verb: "answer",
          at: "database",
          form: "table",
          tape: ["Query run again. Rows back at once."],
        },
      ],
    },
  ],
} as const satisfies Script;
