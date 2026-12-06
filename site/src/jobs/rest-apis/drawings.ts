// The REST APIs job's drawings, for the build only: the browser never
// loads this file. src/kit/KitScene.astro draws each of its own objects
// with these, and the job as a parcel. Its look is in job.css.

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
  "cart-store": drawing("CartStore"),
  "api-gate": drawing("ApiGate"),
  "erp-cabinet": drawing("ErpCabinet"),
  antenna: drawing("Antenna"),
  "warehouse-building": drawing("Warehouse"),
  office: drawing("Office"),
};

/** The job itself, in its kind's forms: the order, drawn as a parcel. */
export const job = drawing("ParcelJob");
