// The recorded talks the Worker plays, one import for each file in
// chat/recorded/. A Worker has no file system, so each file is a static
// JSON import, which wrangler and Vite both bundle. A test holds this list
// equal to the folder, and each recording's first line equal to a chip.
//
// Add a recording like this, and put it in the list:
//
//   import clinicReferrals from "../recorded/clinic-referrals.json" with { type: "json" };

import clinicReferrals from "../recorded/clinic-referrals.json" with { type: "json" };
import officeInvoices from "../recorded/office-invoices.json" with { type: "json" };
import storeOrders from "../recorded/store-orders.json" with { type: "json" };
import { parseRecording, type Recording } from "./drivers/recorded.ts";

const FILES: readonly unknown[] = [
  clinicReferrals,
  officeInvoices,
  storeOrders,
];

/** Every recorded talk, checked as it loads. */
export const RECORDINGS: readonly Recording[] = FILES.map((file) =>
  parseRecording(file),
);
