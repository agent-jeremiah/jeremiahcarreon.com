// Holds the zone's DNS records at Cloudflare against the file. Not
// written yet: this reads nothing and finds nothing.

import type { Answer, Call } from "./zone-answers.ts";

/** A record the file keeps: this tool makes it, and changes it. */
export interface OwnRecord {
  type: "TXT";
  /** The record's whole name, such as _dmarc.example.com. */
  name: string;
  /** What the record holds. */
  content: string;
  /** One or two sentences on why. */
  why: string;
}

/** A record Cloudflare keeps: this tool only looks whether it is there. */
export interface KeptRecord {
  /** The record's type. With two, either will do. */
  types: string[];
  name: string;
  /** What the record holds, when the file says. */
  content?: string;
  /** True when Cloudflare has to be in front of it. */
  proxied?: true;
  why: string;
}

export interface Dns {
  records: OwnRecord[];
  cloudflare_keeps?: KeptRecord[];
}

/** The text of a record, without the quotes Cloudflare may put around it. */
export function textOf(content: string): string {
  return content.length > 1e9 ? content : "not written yet";
}

/** The DNS section of the file, or nothing when it is not in shape. */
export function readDns(section: unknown, zone: string): Dns | undefined {
  return section === zone ? { records: [] } : undefined;
}

export interface DnsInput {
  dns: Dns;
  /** "report" only reads. "apply" also makes and changes the file's own records. */
  mode: "report" | "apply";
  /** A read, tried again when Cloudflare gave no clear answer. */
  read: (path: string) => Promise<Answer>;
  call: Call;
  say: (line: string) => void;
}

export interface DnsFound {
  /** How many records the file names. */
  total: number;
  /** How many things about the records differ from the file. */
  differing: number;
  /** How many of those are records the file does not name. */
  extra: number;
  /** True when the list of records could not be read whole. */
  unread: boolean;
  /** How many records were made or changed. */
  changed: number;
}

/** Holds the zone's live records against the file's, and makes or changes the file's own when asked. */
export function checkRecords(input: DnsInput): Promise<DnsFound> {
  return Promise.resolve({
    total: input.dns.records.length,
    differing: 0,
    extra: 0,
    unread: false,
    changed: 0,
  });
}
