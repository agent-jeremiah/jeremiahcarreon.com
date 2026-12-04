export interface Project {
  name: string;
  roles: string[];
  summary: string | undefined;
  highlights: string[];
}

export interface Job {
  name: string;
  location: string | undefined;
  position: string;
  start: string;
  end: string | undefined;
  highlights: string[];
  projects: Project[];
}

export interface Resume {
  name: string;
  label: string;
  email: string;
  url: string;
  summary: string;
  /** Where I am, as the resume prints it: "City, CA", or the region alone. */
  location: string;
  availability: string | undefined;
  profiles: { network: string; username: string; url: string }[];
  skills: { name: string; keywords: string[]; note: string | undefined }[];
  jobs: Job[];
}

/** Reads the resume data file. Not written yet. */
export function parseResume(text: string): Resume {
  throw new Error(`Not written yet (${String(text.length)} characters).`);
}

/** "2025-03" as "Mar 2025". Not written yet. */
export function monthOf(date: string): string {
  return `Not written yet: ${date}`;
}

/** A job's dates, as "Mar 2025 to present". Not written yet. */
export function rangeOf(job: {
  start: string;
  end: string | undefined;
}): string {
  return `Not written yet: ${job.start}`;
}
