// Reads a folder of recordings, each <id>.json, in Node, for the tests.
// The Worker can't read a folder: it takes src/recordings.ts, which imports
// each file in chat/recorded/, and a test holds the two lists equal.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseRecording, type Recording } from "../src/drivers/recorded.ts";

/** Every recording in a folder, checked, in the order of their names. */
export function readRecordings(folder: string): Recording[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const recording = parseRecording(
        JSON.parse(readFileSync(join(folder, name), "utf8")),
        name,
      );
      if (`${recording.id}.json` !== name) {
        throw new Error(`${name}: its id is not its file's name`);
      }
      return recording;
    });
}
