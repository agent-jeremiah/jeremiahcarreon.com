// The zone's rules, held against the file. Not written yet: this holds
// only the names the tests need.

import type { Value } from "./zone-answers.ts";

export interface Rule {
  /** Our own name for the rule. It stays the same, and Cloudflare keeps it as the rule's ref. */
  ref: string;
  /** The rule's name in Cloudflare's dashboard. */
  name: string;
  /** One or two sentences on why. */
  why: string;
  /** When the rule applies, in Cloudflare's rules language. */
  expression: string;
  /** What the rule does. */
  action: string;
  /** How it does that: Cloudflare's action_parameters. */
  parameters: Value;
}

/** One point on a request's way where rules run, and the rules the file wants there. */
export interface Phase {
  /** Cloudflare's name for it. */
  phase: string;
  rules: Rule[];
}
