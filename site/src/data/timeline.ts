// The timeline, read once when the site is built: every entry in the
// posts collection that is not a draft, and a marker for the start of
// each job in the resume file. The resume stays the one source for those.

import { getCollection } from "astro:content";
import {
  eventsFrom,
  markersFromJobs,
  type Entry,
  type TimelineEvent,
} from "../lib/timeline";
import { resume } from "./resume";

/** Every event, oldest first. */
export async function timeline(): Promise<TimelineEvent[]> {
  // CI lints before it builds, and the build writes the collection's
  // types. So the entries are read through unknown, as the shape the
  // schema in lib/post-schema.ts gives them.
  const entries = (await getCollection("posts")) as unknown as Entry[];
  return eventsFrom(entries, markersFromJobs(resume.jobs));
}
