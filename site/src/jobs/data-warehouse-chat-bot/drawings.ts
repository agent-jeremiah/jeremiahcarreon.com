// The data warehouse job's drawings, for the build only: the browser
// never loads this file. src/kit/KitScene.astro draws each of its own
// objects with these, and the job as crates of data. Its look is in
// job.css.

import type { AstroComponentFactory } from "astro/runtime/server/index.js";
import "./job.css";

// The drawings in this folder, by file. Found this way, they keep their
// type for the linter, which can't read an .astro file.
const files = import.meta.glob<AstroComponentFactory>("./*.astro", {
  eager: true,
  import: "default",
});
const drawing = (name: string): AstroComponentFactory => {
  const path = `./${name}.astro`;
  if (!Object.hasOwn(files, path)) throw new Error(`No drawing ${name}.`);
  return files[path];
};

/** Its own objects' drawings, by their names in its kit. */
export const objects = {
  sources: drawing("Sources"),
  "wash-arch": drawing("WashArch"),
  warehouse: drawing("Warehouse"),
  "card-catalog": drawing("CardCatalog"),
  "chat-window": drawing("ChatWindow"),
};

/** The job itself, in its kind's forms: crates of data, then a question. */
export const job = drawing("CrateJob");
