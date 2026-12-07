// A script on the shared kit whose troubles use every shared verb that
// shows a system's trouble: wait, alert, retry, retry again, stamp, and
// work. Each plays at the records cabinet, and again at the agent, which
// is not a system. Its compiled scene was frozen in
// system-verbs.before.json before the verbs learned to act at any system.
// Sample data only.

import type { Script } from "../script";

export const script = {
  cast: [
    { id: "desk", object: "front-desk", label: "Help desk" },
    { id: "records", object: "cabinet", label: "Order records" },
    { id: "agent", object: "robot", label: "The agent" },
    { id: "reply", object: "writing-desk", label: "The reply" },
    { id: "out", object: "way-out", label: "Mail, fax, or email" },
  ],
  values: ["Sam Sample", "Order A", "Arrived broken"],
  beats: [
    {
      id: "ask",
      title: "A customer asks",
      caption: "A customer asks for a refund.",
      verb: "press",
      at: "desk",
    },
    {
      id: "find",
      title: "Find the order",
      caption: "The request goes to the order records.",
      verb: "deliver",
      at: "records",
    },
    {
      id: "order",
      title: "The order comes back",
      caption: "The order comes back.",
      verb: "produce",
      at: "agent",
      from: "records",
      form: "record",
    },
    {
      id: "pick",
      title: "Pick the facts",
      caption: "The agent picks what the reply needs.",
      verb: "pick",
      at: "agent",
    },
    {
      id: "draft",
      title: "Draft the reply",
      caption: "It drafts the reply.",
      verb: "fill",
      at: "reply",
      from: "agent",
    },
    {
      id: "send",
      title: "Send it",
      caption: "The reply goes out by mail.",
      verb: "send",
      at: "out",
      way: "mail",
    },
  ],
  troubles: [
    {
      id: "records-slow",
      label: "The records are slow",
      from: "find",
      goOn: "order",
      beats: [
        { caption: "No answer.", verb: "wait", at: "records" },
        { caption: "An alert goes out.", verb: "alert", at: "records" },
        { caption: "It tries again.", verb: "retry", at: "records" },
      ],
    },
    {
      id: "records-down",
      label: "The records are down",
      from: "find",
      beats: [
        { caption: "No answer.", verb: "wait", at: "records" },
        { caption: "An alert goes out.", verb: "alert", at: "records" },
        {
          caption: "Still no answer.",
          verb: "retry",
          again: true,
          at: "records",
        },
        {
          caption: "A person is told.",
          verb: "alert",
          again: true,
          at: "records",
        },
      ],
    },
    {
      id: "asked-twice",
      label: "Asked twice",
      from: "find",
      beats: [
        {
          caption: "The same request comes twice.",
          verb: "stamp",
          at: "records",
        },
        { caption: "The records work.", verb: "work", at: "records" },
      ],
    },
    {
      id: "not-a-system",
      label: "At the agent",
      from: "pick",
      beats: [
        { caption: "No answer.", verb: "wait", at: "agent" },
        {
          caption: "The same request comes twice.",
          verb: "stamp",
          at: "agent",
        },
        { caption: "It tries again.", verb: "retry", at: "agent" },
        {
          caption: "Still no answer.",
          verb: "retry",
          again: true,
          at: "agent",
        },
        { caption: "The agent works.", verb: "work", at: "agent" },
      ],
    },
  ],
} as const satisfies Script;
