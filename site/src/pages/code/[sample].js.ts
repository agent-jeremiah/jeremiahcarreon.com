// Each sample, as a small script file of this site's: /code/<sample>.js.
// The code view imports it when it opens, so the page loads no code until
// a visitor asks for it. A script of this site's is all the security
// policy allows, and all this needs.

import type { APIRoute, GetStaticPaths } from "astro";
import { join } from "node:path";
import { loadSample, sampleIds, SAMPLES } from "../../lib/code-build";

export const getStaticPaths = (() =>
  sampleIds().map((id) => ({
    params: { sample: id },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const id = params.sample ?? "";
  const sample = await loadSample(join(SAMPLES, id), id);
  return new Response(`export default ${JSON.stringify(sample)};\n`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8" },
  });
};
