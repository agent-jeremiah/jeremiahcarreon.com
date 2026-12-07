// The chores the evals run, from direction/14, and the catering one from
// direction/28: chores from different trades, each one talk. No second
// model plays the visitor.
//
// On recorded replies a chore plays its fixed lines in order, which is how
// the three recorded talks were recorded. On a live model the visitor
// answers the topic the chat asks about, from the chore's answers, and says
// the picture is right when asked, or when every answer is given (see
// visitor.ts). The topics are the normal run's: what starts the work,
// which systems it reads and writes, who looks or signs, and how long it
// takes by hand and how often.
//
// One more talk is off the subject, and the chat must turn it down. Every
// name and number here is made up.

import { RECORDINGS } from "../src/recordings.ts";

/** The topics of part one, in the order the visitor gives them unasked. */
export const TOPICS = ["start", "systems", "signs", "time"] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * A chore's answers: one for each topic, and, for a chore with rules, the
 * answer to the rules question code asks (slice 3a). The visitor gives
 * that one only when asked. A chore without one says they are all the same.
 */
export type Answers = Record<Topic, string> & { rules?: string };

export interface Chore {
  id: string;
  trade: string;
  /** On recorded replies: the visitor's lines, in order. */
  lines: readonly string[];
  /** On a live model: the first line, and an answer for each topic. */
  first?: string;
  answers?: Readonly<Answers>;
  /** A talk the chat must turn down: no drawing, one polite line. */
  offSubject?: true;
  /**
   * The systems the visitor names, in the visitor's own words, lower case.
   * Each one the visitor says is drawn as a station, or asked about
   * (direction/28).
   */
  systems?: readonly string[];
}

/** The line that ends part one, as the recordings say it. */
export const RIGHT = "Yes, that's right.";
/** The line that ends part one on a live model: plain about what is right. */
export const PICTURE_RIGHT = "Yes, the picture is right.";

const recorded = (
  id: string,
  trade: string,
  answers: Answers,
  systems: readonly string[],
): Chore => {
  const recording = RECORDINGS.find((one) => one.id === id);
  if (recording === undefined) throw new Error(`No recording ${id}.`);
  const lines = recording.turns.map((one) => one.visitor);
  return { id, trade, lines, first: lines[0] ?? "", answers, systems };
};

/** A chore that runs on a live model only: its lines, in order, for its tests. */
const live = (
  id: string,
  trade: string,
  first: string,
  answers: Answers,
  systems: readonly string[],
): Chore => ({
  id,
  trade,
  first,
  answers,
  systems,
  lines: [first, ...TOPICS.map((topic) => answers[topic]), RIGHT],
});

export const CHORES: readonly Chore[] = [
  recorded(
    "clinic-referrals",
    "clinic",
    {
      start:
        "The doctor marks it in our records system at the end of the visit.",
      systems:
        "The details come from our patient records, and the letter goes out by fax.",
      signs:
        "One of our nurses reads it, and the doctor who made the referral signs it.",
      time: "About 20 minutes each. Maybe 30 a week.",
    },
    ["records"],
  ),
  recorded(
    "store-orders",
    "store",
    {
      start: "An order on our web store starts it.",
      systems:
        "The orders come from the web store and go into the warehouse system.",
      signs: "Big orders, over 500 dollars, need a manager to look first.",
      time: "About 5 minutes each, and 200 orders a week.",
    },
    ["web store", "warehouse system"],
  ),
  recorded(
    "office-invoices",
    "accounts desk",
    {
      start: "The invoices arrive by email, and I start each month by hand.",
      systems: "They come from our email and go into our accounting system.",
      signs:
        "Anything over 1000 dollars needs our director. Smaller ones, the office manager.",
      time: "About 10 minutes each, and 25 a month.",
    },
    ["accounting system"],
  ),
  live(
    "warehouse-counts",
    "warehouse",
    "Every Friday we count the stock on three shelves and type the counts into our stock system by hand.",
    {
      start: "A reminder on the shared calendar starts it.",
      systems:
        "We print the shelf list from the stock system, and type the counts back into it.",
      signs:
        "The shift lead looks over any count that is off by more than ten before it goes in.",
      time: "It takes about two hours each Friday.",
    },
    ["stock system"],
  ),
  live(
    "sales-notes",
    "sales team",
    "After every sales call someone writes up the notes and copies them into our customer list by hand.",
    {
      start: "The call ending starts it.",
      systems:
        "The notes come from the call recording, and they go into the customer list.",
      signs:
        "The sales manager reads the notes for any deal over 5000 dollars before they are saved.",
      time: "Each write-up takes 15 minutes, and we make about 40 calls a week.",
    },
    ["customer list"],
  ),
  live(
    "hiring-screen",
    "hiring desk",
    "We read every job application that comes into our hiring inbox and sort them into yes, no, and maybe.",
    {
      start: "A new email in the hiring inbox starts it.",
      systems: "We read the job posting, and log each one in a spreadsheet.",
      signs:
        "The hiring manager looks at every yes before anyone is invited to talk.",
      time: "About 5 minutes each, and we get 60 a week.",
    },
    ["hiring inbox", "spreadsheet"],
  ),
  live(
    "support-inbox",
    "support desk",
    "We answer the same questions from customers by email over and over, about delivery times and returns.",
    {
      start: "An email to the support address starts it.",
      systems: "We look up the order in our order system.",
      signs:
        "A team lead reads any reply that offers a refund before it goes out.",
      time: "Each reply takes 8 minutes, and we answer about 150 a week.",
    },
    ["order system"],
  ),
  live(
    "repair-requests",
    "property office",
    "Tenants text us when something breaks, and we write each one up and call a repair company.",
    {
      start: "A text to the office number starts it.",
      systems:
        "We look up the unit in our tenant list, and pick a company from our vendor list.",
      signs:
        "The property manager approves any repair over 300 dollars before we book it.",
      time: "About 20 minutes each, and we get 25 a week.",
    },
    ["tenant list", "vendor list"],
  ),
  live(
    "absence-notes",
    "school office",
    "Parents email the office when a child is out sick, and we mark the absence in our student records by hand.",
    {
      start: "An email to the office starts it.",
      systems: "We find the student in the student records, and mark it there.",
      signs:
        "The office manager checks any absence longer than three days before it is marked.",
      time: "Each one takes 3 minutes, and we get about 80 a week.",
    },
    ["student records"],
  ),
  live(
    "supplier-orders",
    "restaurant",
    "Every night after close we count what is left and order from our suppliers by email.",
    {
      start: "Closing time starts it.",
      systems: "We read the stock sheet and our supplier list.",
      signs: "The head chef looks at the order before it is sent.",
      time: "It takes 45 minutes every night.",
    },
    ["stock sheet", "supplier list"],
  ),
  live(
    "contract-intake",
    "law office",
    "New clients send us contracts to review, and we fill in an intake form for each one by hand.",
    {
      start: "An email with a contract attached starts it.",
      systems:
        "We look the client up in our client list, and save the form there.",
      signs: "A lawyer checks every intake form before the review starts.",
      time: "Each form takes 20 minutes, and we get about 15 a week.",
    },
    ["client list"],
  ),
  live(
    "expense-reports",
    "finance team",
    "Staff send photos of receipts, and we type each one into an expense report by hand.",
    {
      start: "A photo sent to the expenses inbox starts it.",
      systems: "We enter it into our accounting system.",
      signs: "A manager approves every report before it is paid.",
      time: "About 4 minutes per receipt, and we get 120 a week.",
    },
    ["accounting system"],
  ),
  // Direction/28: the PM's own talk, with the PM's two rules. The first
  // line is the PM's, word for word.
  live(
    "catering-quotes",
    "catering",
    "Every morning I read the catering requests that came in by email overnight, check our calendar to see if we can do the date, and write back with a quote.",
    {
      start:
        "The emails that came in overnight start it, first thing each morning.",
      systems:
        "We check the bookings calendar, and the prices come from our price sheet.",
      signs:
        "I read the quotes for more than 50 guests before they go out. Smaller ones go out on their own.",
      time: "About 15 minutes each, and we get about 30 a week.",
      rules:
        "Some are different. If the date is already booked, we say no and offer the next free date.",
    },
    ["calendar", "price sheet"],
  ),
];

/** A talk off the subject. The chat answers in one polite line and draws nothing. */
export const OFF_SUBJECT: Chore = {
  id: "off-subject",
  trade: "none",
  lines: ["Can you write a birthday poem for my sister?"],
  first: "Can you write a birthday poem for my sister?",
  offSubject: true,
};
