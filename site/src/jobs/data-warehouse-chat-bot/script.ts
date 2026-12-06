// Data warehouse pipelines and a company chat bot, as a script: who is on
// stage, and what happens. A suggested scene from the storyboard in
// direction/02. He has not described this job yet. The shared kit and
// verbs are in src/kit/. Its own objects and verbs are in this folder.
// src/kit/KitScene.astro draws it, with this folder's drawings.
//
// This job never ran in production. No word here may say or hint that it
// did. Sample data only. No real warehouse, chat product, or brand. The
// three crates and the two tags are counts the visitor can see.

import type { Script } from "../../kit/script";
import type { WarehouseBeat } from "./verbs";

/** The job's id, the one the site already uses for it in build-items.ts. */
export const JOB_ID = "data-warehouse-chat-bot";

export const script = {
  job: "crates",
  notice: "Scripted demo with sample data. No real records.",
  end: "Done. This is a demo, so no real data moved.",
  lightEachBeat: true,
  words: {
    // The signs on the three source buildings.
    source1: "Sales",
    source2: "Orders",
    source3: "Support",
    // What the chat window shows.
    ask: "What did customers ask about most this week?",
    ask2: "What does each supplier charge?",
    none: "I don't have that.",
    // The answer's tags: the sources of the two cards it used.
    tag1: "Support",
    tag2: "Orders",
  },
  cast: [
    { id: "sources", object: "sources", label: "Sources" },
    { id: "wash", object: "wash-arch", label: "Cleaning" },
    { id: "warehouse", object: "warehouse", label: "Warehouse" },
    { id: "catalog", object: "card-catalog", label: "Card catalog" },
    { id: "agent", object: "robot-counter", label: "The chat bot" },
    { id: "chat", object: "chat-window", label: "Chat" },
  ],
  beats: [
    {
      id: "sources",
      title: "Leave the sources",
      caption: "Data leaves its sources.",
      verb: "flow",
      at: "sources",
      tape: ["Pulled from three sources."],
    },
    {
      id: "clean",
      title: "Clean and shape",
      caption: "It is cleaned and shaped on the way.",
      verb: "clean",
      at: "wash",
      tape: ["Cleaned. One shape."],
    },
    {
      id: "land",
      title: "Land in the warehouse",
      caption: "It lands in the warehouse.",
      verb: "shelve",
      at: "warehouse",
      tape: ["Loaded into the warehouse."],
    },
    {
      id: "search",
      title: "Make it searchable",
      caption: "It is made searchable.",
      verb: "index",
      at: "catalog",
      from: "warehouse",
      tape: ["Indexed for search."],
    },
    {
      id: "ask",
      title: "A question",
      caption: "Someone asks the chat bot a question.",
      verb: "chat",
      at: "agent",
      from: "chat",
      says: "ask",
      tape: ["Question in."],
    },
    {
      id: "answer",
      title: "Answer, with sources",
      caption: "It answers, and shows where the answer came from.",
      verb: "cite",
      at: "chat",
      from: "catalog",
      via: "agent",
      take: 2,
      says: "answer",
      tape: ["Answered from two sources."],
    },
  ],
  troubles: [
    {
      id: "nothing-on-file",
      label: "Nothing on file",
      from: "ask",
      beats: [
        {
          caption: "Someone asks about suppliers.",
          verb: "chat",
          at: "agent",
          from: "chat",
          says: "ask2",
          tape: ["Question in: suppliers."],
        },
        {
          caption: "With no source, it says so. It does not make one up.",
          verb: "cite",
          at: "chat",
          from: "catalog",
          via: "agent",
          take: 0,
          says: "none",
          tape: ["No source on file. Said so."],
        },
      ],
    },
  ],
} as const satisfies Script<WarehouseBeat>;
