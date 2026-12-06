// Builds src/generated/scene.js, the scene format the Worker imports, from
// the site's own code: the schema and its checker, the stage's engine, and
// every job folder. The site finds the job folders with import.meta.glob,
// which only a build like this one can read, so the server gets one plain
// file with nothing left to find. Decision record 50.
//
// src/generated/scene.d.ts says what the file gives, so the type check
// reads it without reading the site's code.

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  logLevel: "warn",
  publicDir: false,
  build: {
    lib: {
      entry: here("../site/src/lib/scene-schema.ts"),
      formats: ["es"],
      fileName: () => "scene.js",
    },
    outDir: here("./src/generated"),
    // The folder holds the samples' bundle and this file's declaration.
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    target: "es2024",
  },
});
