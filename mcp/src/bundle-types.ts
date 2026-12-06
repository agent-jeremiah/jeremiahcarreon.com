// What the build reads from the repo for the Worker to hand out.
// bundle-samples.ts makes it. The Worker only reads it.

export interface SampleFile {
  /** The path inside the sample's folder, as site.json lists it. */
  path: string;
  bytes: number;
  sha256: string;
  text: string;
}

export interface Sample {
  /** The sample's folder name, under samples/. */
  name: string;
  title: string;
  /** The site's job this sample builds, or null. */
  job: string | null;
  /** The stack in plain words, such as "Laravel on PHP", or null. */
  stack: string | null;
  files: SampleFile[];
}

export interface Bundle {
  samples: Sample[];
  /** The jobs whose scene is drawn on the site. */
  scenes: string[];
  /** When and from what the Worker was built. Only the build script sets it. */
  build?: { commit: string | null; builtAt: string };
}
