// The resume, read once when the site is built. Its one source is the
// data file at the top of the repo. data/README.md says what that file is.

import source from "../../../data/resume.json?raw";
import { parseResume } from "../lib/resume";

/** The data file's text, exactly as it is on disk. */
export const resumeSource = source;

/** The same file, read for the page and the plain text. */
export const resume = parseResume(source);
