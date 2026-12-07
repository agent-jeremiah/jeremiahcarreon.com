// What scene.vite.config.ts builds into scene.js, beside this file: the
// site's scene format, from site/src/lib/scene-schema.ts. The build writes
// the code. This file is written by hand and kept in the repo, so the type
// check can read the server before anything is built. A test in
// src/scenes.test.ts checks that the built file gives exactly these names.

/** What a station is to the work, from each kit object in the site's kit data. */
export type Role = "start" | "system" | "agent" | "person" | "out" | "other";

/** A kit as a visitor's agent reads it. */
export interface KitLines {
  kit: string;
  title: string;
  objects: { object: string; name: string; role: Role; line: string }[];
  kinds: { kind: string; line: string; forms: string[] }[];
  verbs: { verb: string; line: string }[];
}

export type Checked =
  { ok: true } | { ok: false; problems: string[]; refused?: boolean };

export declare const PLAYER_URL: string;
export declare const MAX_SCRIPT_BYTES: number;
export declare const SHARED: string;
export declare const KITS: KitLines[];
export declare const SCRIPT_SCHEMA: Record<string, unknown>;
export declare const EXAMPLE_SCRIPT: Record<string, unknown>;
export declare function checkScript(
  script: unknown,
  options?: { forLink?: boolean },
): Checked;
export declare function visitorScript(job: string): Record<string, unknown>;
export declare function encodeScript(script: unknown): string;
export declare function decodeScript(
  carried: string,
): Record<string, unknown> | null;
export declare function playerLink(script: unknown): string;
export declare function holdsRefusedWords(value: unknown): boolean;
