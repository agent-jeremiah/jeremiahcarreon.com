// The twelve chores the evals run, from direction/14: chores from
// different trades, each one talk with the visitor's lines fixed. No second
// model plays the visitor. The lines answer what the chat asks about the
// normal run, in the order it usually asks: what starts the work, which
// systems it reads and writes, where a person looks or signs, and how long
// it takes by hand and how often. Then the visitor says the picture is
// right, and part two goes by taps.
//
// The first three are the recorded talks, with the lines they were
// recorded with, so the evals run on recorded replies too. One more talk
// is off the subject, and the chat must turn it down.
//
// Every name and number here is made up.

import { RECORDINGS } from "../src/recordings.ts";

export interface Chore {
  id: string;
  trade: string;
  /** The visitor's lines, in order. The last says the picture is right. */
  lines: readonly string[];
  /** A talk the chat must turn down: no drawing, one polite line. */
  offSubject?: true;
}

/** The line that ends part one, as the recordings say it. */
export const RIGHT = "Yes, that's right.";

const recorded = (id: string, trade: string): Chore => {
  const recording = RECORDINGS.find((one) => one.id === id);
  if (recording === undefined) throw new Error(`No recording ${id}.`);
  return { id, trade, lines: recording.turns.map((one) => one.visitor) };
};

export const CHORES: readonly Chore[] = [
  recorded("clinic-referrals", "clinic"),
  recorded("store-orders", "store"),
  recorded("office-invoices", "accounts desk"),
  {
    id: "warehouse-counts",
    trade: "warehouse",
    lines: [
      "Every Friday we count the stock on three shelves and type the counts into our stock system by hand.",
      "A reminder on the shared calendar starts it. Someone prints the shelf list from the stock system first.",
      "The shift lead looks over any count that is off by more than ten before it goes in.",
      "It takes about two hours each Friday.",
      RIGHT,
    ],
  },
  {
    id: "sales-notes",
    trade: "sales team",
    lines: [
      "After every sales call someone writes up the notes and copies them into our customer list by hand.",
      "The call ending starts it. The notes come from the call recording, and they go into the customer list.",
      "The sales manager reads the notes for any deal over 5000 dollars before they are saved.",
      "Each write-up takes 15 minutes, and we make about 40 calls a week.",
      RIGHT,
    ],
  },
  {
    id: "hiring-screen",
    trade: "hiring desk",
    lines: [
      "We read every job application that comes into our hiring inbox and sort them into yes, no, and maybe.",
      "A new email in the hiring inbox starts it. We check the job posting and log each one in a spreadsheet.",
      "The hiring manager looks at every yes before anyone is invited to talk.",
      "About 5 minutes each, and we get 60 a week.",
      RIGHT,
    ],
  },
  {
    id: "support-inbox",
    trade: "support desk",
    lines: [
      "We answer the same questions from customers by email over and over, about delivery times and returns.",
      "An email to the support address starts it. We look up the order in our order system.",
      "A team lead reads any reply that offers a refund before it goes out.",
      "Each reply takes 8 minutes, and we answer about 150 a week.",
      RIGHT,
    ],
  },
  {
    id: "repair-requests",
    trade: "property office",
    lines: [
      "Tenants text us when something breaks, and we write each one up and call a repair company.",
      "A text to the office number starts it. We look up the unit in our tenant list and pick a company from our vendor list.",
      "The property manager approves any repair over 300 dollars before we book it.",
      "About 20 minutes each, and we get 25 a week.",
      RIGHT,
    ],
  },
  {
    id: "absence-notes",
    trade: "school office",
    lines: [
      "Parents email the office when a child is out sick, and we mark the absence in our student records by hand.",
      "An email to the office starts it. We find the student in the student records.",
      "The office manager checks any absence longer than three days before it is marked.",
      "Each one takes 3 minutes, and we get about 80 a week.",
      RIGHT,
    ],
  },
  {
    id: "supplier-orders",
    trade: "restaurant",
    lines: [
      "Every night after close we count what is left and order from our suppliers by email.",
      "Closing time starts it. We read the stock sheet and our supplier list.",
      "The head chef looks at the order before it is sent.",
      "It takes 45 minutes every night.",
      RIGHT,
    ],
  },
  {
    id: "contract-intake",
    trade: "law office",
    lines: [
      "New clients send us contracts to review, and we fill in an intake form for each one by hand.",
      "An email with a contract attached starts it. We look the client up in our client list and save the form there.",
      "A lawyer checks every intake form before the review starts.",
      "Each form takes 20 minutes, and we get about 15 a week.",
      RIGHT,
    ],
  },
  {
    id: "expense-reports",
    trade: "finance team",
    lines: [
      "Staff send photos of receipts, and we type each one into an expense report by hand.",
      "A photo sent to the expenses inbox starts it. We enter it into our accounting system.",
      "A manager approves every report before it is paid.",
      "About 4 minutes per receipt, and we get 120 a week.",
      RIGHT,
    ],
  },
];

/** A talk off the subject. The chat answers in one polite line and draws nothing. */
export const OFF_SUBJECT: Chore = {
  id: "off-subject",
  trade: "none",
  lines: ["Can you write a birthday poem for my sister?"],
  offSubject: true,
};
