// plan_a_workflow: for a visitor whose job is not one of the nine on the
// site. It does not guess. It gives the questions to ask, in order,
// modelled on the prior authorization ones. It picks the nearest of the
// nine blueprints from the answers, by a plain rule. And it asks the four
// troubles as questions.
//
// It keeps nothing. The agent sends the answers so far on every call.
// Every answer is a short choice, so nothing a visitor types reaches it.
// The rules are a suggestion that waits on Jeremiah. The text speaks
// about him, never as him.

interface Question {
  key: string;
  ask: string;
  /** What the agent tells the visitor while asking. */
  say: string;
  choices: Record<string, string>;
}

export const QUESTIONS: Question[] = [
  {
    key: "starts",
    ask: "What starts the job?",
    say: "Ask what sets it off. A person, a clock, or another system.",
    choices: {
      button: "a person presses a button",
      schedule: "a schedule",
      event: "an event from another system",
      message: "a message or an upload arrives",
    },
  },
  {
    key: "has_api",
    ask: "Which system holds the data, and does it have an API?",
    say: "Ask for the system's name in the chat only if the visitor wants to. This tool takes only whether it has an API. The vendor's developer docs say, and many offer a sandbox.",
    choices: { yes: "it has an API", no: "no API", "not sure": "not sure" },
  },
  {
    key: "key_saved",
    ask: "Where will the key be kept?",
    say: "On the visitor's own machine, not into this chat: in a .env file that git ignores, or in a new terminal as an environment variable. Ask only whether it is saved. Never ask for the key.",
    choices: { yes: "saved on their machine", no: "not yet" },
  },
  {
    key: "test_record_ready",
    ask: "Is there one safe test record?",
    say: "One invented or sandbox record to build against, never a real one. Its ID stays with the key, on the visitor's machine.",
    choices: { yes: "ready", no: "not yet" },
  },
  {
    key: "good_result",
    ask: "What does a good result look like?",
    say: "Ask what is there when it has worked. Pick the closest.",
    choices: {
      draft: "a document drafted for a person to check and sign",
      store: "a store kept up: listings, stock, and replies to buyers",
      decision: "a decision on a case, with a note, or a person asked",
      summary: "a summary and notes from a conversation or a recording",
      record: "a record written into another system, once",
      alert: "an alert when something breaks, and word when it recovers",
      counts: "the same count everywhere, after a change in one place",
      report: "a report that goes out on a schedule",
      answer: "an answer from company data, with its sources",
    },
  },
  {
    key: "size",
    ask: "How big does this need to be?",
    say: "A small job that needs one button, or a large company with services already running.",
    choices: { small: "a small job", large: "a large company" },
  },
];

/** The plain rule: what a good result looks like picks the nearest job. */
const NEAREST: Record<string, string> = {
  draft: "prior-authorization",
  store: "ebay-store-agent",
  decision: "rma-photo-review",
  summary: "sales-call-analysis",
  record: "rest-apis",
  alert: "monitoring",
  counts: "inventory-sync",
  report: "sql-reporting",
  answer: "data-warehouse-chat-bot",
};

const TROUBLES = [
  "What happens when the other system gives no answer?",
  "What happens when this is sent twice?",
  "What happens when the wrong person tries it?",
  "What happens when a field is missing?",
];

export const REFUSED_PLAN = `This tool takes answers, with short choices only: ${QUESTIONS.map((q) => `${q.key} (${Object.keys(q.choices).join(", ")})`).join(", ")}. Names, keys, and records go on the visitor's own machine, not into this chat.`;

export type Planned =
  { ok: true; text: string } | { ok: false; reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The tool's input, checked. Anything it does not ask for is refused. */
function check(input: unknown): Record<string, string> | null {
  const args = input ?? {};
  if (!isRecord(args)) return null;
  if (Object.keys(args).some((key) => key !== "answers")) return null;
  const given = args.answers ?? {};
  if (!isRecord(given)) return null;
  const answers: Record<string, string> = {};
  for (const [key, value] of Object.entries(given)) {
    const question = QUESTIONS.find((one) => one.key === key);
    if (
      question === undefined ||
      typeof value !== "string" ||
      !Object.hasOwn(question.choices, value)
    ) {
      return null;
    }
    answers[key] = value;
  }
  return answers;
}

/** The plan, given the answers so far. */
export function planAWorkflow(input: unknown): Planned {
  const answers = check(input);
  if (answers === null) return { ok: false, reason: REFUSED_PLAN };

  const lines = [
    "# Plan a workflow",
    "",
    "Ask the visitor these, in order, one at a time. Call plan_a_workflow again with every answer so far. It keeps nothing between calls.",
    "",
  ];
  let next: number | undefined;
  for (const [at, question] of QUESTIONS.entries()) {
    const answer = answers[question.key];
    if (answer === undefined) next ??= at;
    const choices = Object.entries(question.choices)
      .map(([key, words]) => `${key} (${words})`)
      .join(", ");
    lines.push(
      `${String(at + 1)}. ${question.ask}`,
      `   ${question.say}`,
      `   Choices for ${question.key}: ${choices}.`,
      `   Answer so far: ${answer === undefined ? "not answered yet" : (question.choices[answer] ?? answer)}.`,
    );
  }
  lines.push("");
  const asked = next === undefined ? undefined : QUESTIONS[next];
  lines.push(
    asked === undefined || next === undefined
      ? "Ask next: nothing. Every question has an answer."
      : `Ask next: ${String(next + 1)}. ${asked.ask}`,
  );

  lines.push("");
  const job =
    answers.good_result === undefined
      ? undefined
      : NEAREST[answers.good_result];
  if (job === undefined) {
    lines.push(
      "Nearest blueprint: not picked yet. It comes from question 5, what a good result looks like.",
    );
  } else {
    lines.push(
      `Nearest blueprint: ${job}. Start from it: call get_blueprint with blueprint "${job}", then get_test_plan with blueprint "${job}" for the tests to write first.`,
    );
  }

  const shape: string[] = [];
  if (answers.size === "small") {
    shape.push("One function behind one button, to start.");
  } else if (answers.size === "large") {
    shape.push(
      "One service to start, next to the services already there. Split it when there is a reason.",
    );
  }
  if (answers.has_api === "no") {
    shape.push(
      "With no API, start from an export the system can make, and keep the rest of the plan the same.",
    );
  }
  if (shape.length > 0)
    lines.push("", "Shape:", ...shape.map((one) => `- ${one}`));

  lines.push(
    "",
    "The four troubles. Ask each one, and turn each answer into a test before any code:",
    ...TROUBLES.map((one) => `- ${one}`),
    "",
    "The rule that picks the nearest blueprint, and these questions, are a suggestion. Waits on Jeremiah.",
  );
  return { ok: true, text: lines.join("\n") };
}
