// The tests to write first, before any code, for one job. The normal run,
// and one test for each of the four troubles the site shows: the other
// system is down, the same request is sent twice, the wrong person tries
// it, and a field is missing. Tests first, with the hard cases named up
// front, is how Jeremiah works. The agent on the other end writes the
// tests in its own stack.
//
// For prior authorization the details follow the Laravel sample. For the
// other eight jobs the details are generic, and the plan says they wait
// on him. The text speaks about him, never as him.

import { buildGroups, buildItems } from "../../site/src/data/build-items.ts";

/** The words that make the five tests fit one job. */
interface Words {
  /** The system the job calls, such as "the EHR". */
  system: string;
  /** What starts a normal run. */
  start: string;
  /** The person allowed to start it, and what they do. */
  actor: string;
  action: string;
  /** The one record the test uses. */
  record: string;
  /** What a good run leaves, exactly once. */
  result: string;
  /** The one thing that must never happen twice. */
  once: string;
  /** A field the job needs, left out. */
  field: string;
  /** What must not be made when the field is missing. */
  notMade: string;
}

const WORDS: Record<string, Words> = {
  "prior-authorization": {
    system: "the EHR",
    start: "a staff member presses the button for one test patient",
    actor: "a staff member",
    action: "start a prior authorization",
    record: "one invented test patient",
    result: "one letter is drafted and waits for a person to sign it",
    once: "one letter",
    field: "what was tried first",
    notMade: "no letter is drafted",
  },
  "ebay-store-agent": {
    system: "the marketplace's API",
    start: "an order and a buyer's message arrive",
    actor: "a store manager",
    action: "let the agent act on an order",
    record: "one invented order",
    result: "the listing is updated and one reply is drafted for review",
    once: "one reply",
    field: "the item's stock count",
    notMade: "no reply is drafted and the listing is not changed",
  },
  "rma-photo-review": {
    system: "the returns system",
    start: "a customer uploads photos for one return",
    actor: "a returns clerk",
    action: "review a return",
    record: "one invented return with sample photos",
    result:
      "one decision (approve, deny, or ask a person) is written with its note",
    once: "one decision",
    field: "the part number",
    notMade: "no decision is written",
  },
  "sales-call-analysis": {
    system: "the store of call recordings",
    start: "a new recording arrives",
    actor: "a sales lead",
    action: "file notes for the team",
    record: "one invented call recording",
    result: "one summary with coaching notes is filed where the team works",
    once: "one summary",
    field: "who was on the call",
    notMade: "no summary is filed",
  },
  "rest-apis": {
    system: "the ERP",
    start: "a storefront sends an order",
    actor: "a storefront with its own API key",
    action: "write orders",
    record: "one invented order",
    result: "one order is written to the ERP and one confirmation goes back",
    once: "one order",
    field: "the ship-to address",
    notMade: "nothing is written to the ERP",
  },
  monitoring: {
    system: "the alert channel",
    start: "a measure goes past its limit",
    actor: "an on-call engineer",
    action: "take an alert",
    record: "one invented service with one measure",
    result:
      "one alert goes out, is taken, and clears when the measure recovers",
    once: "one alert",
    field: "which service the measure came from",
    notMade: "no alert goes out unnamed",
  },
  "inventory-sync": {
    system: "one marketplace channel",
    start: "a sale on one marketplace",
    actor: "a system with its own API key",
    action: "change a stock count",
    record: "one invented item on three channels",
    result:
      "the count drops once, in one place, and the new count reaches every other channel",
    once: "one change to the count",
    field: "the item's SKU",
    notMade: "no count is changed",
  },
  "sql-reporting": {
    system: "the reporting database",
    start: "a scheduled report runs",
    actor: "an analyst",
    action: "run a report",
    record: "a small invented data set",
    result: "one report goes out to its list",
    once: "one report",
    field: "the date range",
    notMade: "no report goes out",
  },
  "data-warehouse-chat-bot": {
    system: "a data source",
    start: "a scheduled load runs, then someone asks the chat bot a question",
    actor: "an employee",
    action: "ask the chat bot",
    record: "a small invented data set in one source",
    result: "the rows load once, and the answer names its sources",
    once: "one copy of each row",
    field: "a row's timestamp",
    notMade: "the row is not loaded and the chat bot does not answer from it",
  },
};

const AGENTS = new Set(
  buildGroups
    .filter((group) => group.name === "AI agents")
    .flatMap((group) => group.items.map((item) => item.id)),
);
AGENTS.add("data-warehouse-chat-bot");

const GUIDED = "prior-authorization";

function tests(job: string, w: Words): [string, string, string[]][] {
  const ai = AGENTS.has(job);
  const model = ai ? " and before any model is called" : "";
  const alertNames =
    job === GUIDED
      ? "The alert names the step, never the patient."
      : "The alert names the step, and holds none of the record's data.";
  return [
    [
      "The normal run",
      `fakes for ${w.system} that answer, ${w.record}, and ${w.actor} who may ${w.action}. Then ${w.start}.`,
      [
        `${w.result[0]?.toUpperCase() ?? ""}${w.result.slice(1)}.`,
        "Each step adds one row to the log, and no row is ever changed.",
        "Nothing leaves the machine: every outside call goes to a fake.",
      ],
    ],
    [
      "Down: the other system gives no answer",
      `the fake for ${w.system} never answers. Then ${w.start}.`,
      [
        `The call to ${w.system} has a timeout, and no answer counts as a timeout, not as an empty answer.`,
        "The run waits at that step, marked stuck.",
        `An alert goes out. ${alertNames}`,
        "The retry is the job's own retry with backoff, not a second call written by hand.",
        `When the fake answers again, the run goes on and ends with ${w.once}.`,
      ],
    ],
    [
      "Sent twice",
      `the same request twice, with the same Idempotency-Key, one after the other and then both at once.`,
      [
        `There is ${w.once}, and the second request gets the first one's answer.`,
        "The same key with a different body is refused.",
        "The log shows the second request, and that it was not run again.",
      ],
    ],
    [
      "The wrong person",
      `a user who may not ${w.action}, such as a guest.`,
      [
        `The platform's own permission check refuses it before ${w.system} is asked${model}.`,
        "The refusal is one row in the log. Nothing else is written.",
        ...(ai
          ? [
              "The prompt plays no part in the refusal. The agent is never asked.",
            ]
          : []),
      ],
    ],
    [
      "A field is missing",
      `${w.record}, with ${w.field} left blank.`,
      [
        `The run stops in a "needs review" state, and ${w.notMade}.`,
        "A person is asked. Nothing guesses the missing value.",
      ],
    ],
  ];
}

/** The test plan for one job, as text. Empty for a job it does not know. */
export function testPlan(job: string): string {
  const item = buildItems.find((one) => one.id === job);
  const w = WORDS[job];
  if (item === undefined || w === undefined) return "";
  const intro = [
    `# Tests to write first: ${item.title} (${item.id})`,
    "",
    "Write these five tests before any code, in the project's own stack. Run them, watch them fail, then build until they pass. Tests first, with the hard cases named up front, is how Jeremiah works.",
    job === GUIDED
      ? "The details follow the tested Laravel sample for this job."
      : "The details for this job are a suggestion. Waits on Jeremiah: he has not described this job's tests yet.",
  ];
  const body = tests(job, w).flatMap(([name, setUp, musts], at) => [
    "",
    `## Test ${String(at + 1)}. ${name}`,
    "",
    `Set up: ${setUp}`,
    "",
    "Must be true:",
    ...musts.map((one) => `- ${one}`),
  ]);
  return [...intro, ...body].join("\n");
}
