// Holds the zone's mail forwarding at Cloudflare against the file. Not
// written yet: this reads nothing and finds nothing.

import type { Answer, Call } from "./zone-answers.ts";

export interface Mail {
  /** The site's one public address, such as me@example.com. */
  address: string;
  why: string;
}

/** The mail section of the file, or nothing when it is not in shape. */
export function readMail(section: unknown, zone: string): Mail | undefined {
  return section === zone ? undefined : undefined;
}

export interface MailInput {
  mail: Mail;
  mode: "report" | "apply";
  /** Where the mail goes: a secret of the job. */
  mailTo: string | undefined;
  read: (path: string) => Promise<Answer>;
  call: Call;
  say: (line: string) => void;
}

export interface MailFound {
  differing: number;
  extra: number;
  unread: boolean;
  changed: number;
}

export function checkMail(input: MailInput): Promise<MailFound> {
  return Promise.resolve({
    differing: input.mode === "apply" ? 0 : 0,
    extra: 0,
    unread: false,
    changed: 0,
  });
}
