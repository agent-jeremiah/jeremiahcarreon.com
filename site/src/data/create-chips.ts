// The three example chores under the chat box on /create, from three
// trades. Each is what a manager might type, in plain words, with no real
// company or product in it. They are the agent's suggestions, from
// direction/14, and he has not seen them yet.
//
// In recorded mode, each chip starts one recorded talk. The first visitor
// line of each recording in chat/recorded/ is the chip's words exactly, and
// a test in chat/ holds that.

export interface Chip {
  /** The recording it starts, in chat/recorded/<id>.json. */
  id: string;
  trade: string;
  /** What the chip says, and what it sends. */
  text: string;
}

export const CHIPS: readonly Chip[] = [
  {
    id: "clinic-referrals",
    trade: "clinic",
    text: "Our front desk faxes referral letters to specialists by hand. It eats most of the morning.",
  },
  {
    id: "store-orders",
    trade: "store",
    text: "When an order comes in on our web store, someone types it again into the warehouse system.",
  },
  {
    id: "office-invoices",
    trade: "accounts desk",
    text: "Every month I copy supplier invoices from email into our accounting system, then chase people to approve them.",
  },
];
