import { describe, expect, test } from "vitest";
import { FOLDERS } from "../kit/folders";
import { blueprintInputs } from "./blueprints-build";

// What the page reads at build time. Watch counts every drawn job: prior
// authorization's own scene, and every job folder whose switch is on. No
// list of jobs is written down anywhere, so a new job folder joins the
// page by itself.

describe("the blueprints page's inputs", () => {
  test("count prior authorization and every job folder that is switched on as drawn", () => {
    const on = FOLDERS.filter((job) => job.on).map((job) => job.id);
    expect(on.length).toBeGreaterThan(0);
    expect(blueprintInputs().scenes).toEqual(["prior-authorization", ...on]);
  });

  test("count no job folder that is switched off", () => {
    const off = FOLDERS.filter((job) => !job.on).map((job) => job.id);
    for (const id of off) expect(blueprintInputs().scenes).not.toContain(id);
  });

  test("name only jobs, never a test or a script file", () => {
    for (const id of blueprintInputs().scenes) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
    }
  });
});
