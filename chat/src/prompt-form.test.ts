import { describe, expect, test } from "vitest";
import * as scene from "../../mcp/src/generated/scene.js";
import {
  fakeDriver,
  makeDeps,
  runChat,
  talk,
} from "../test-fixtures/helpers.ts";
import { CONFIG, type ChatConfig } from "./config.ts";
import { SECOND_EXAMPLE, SHORT_SCHEMA } from "./prompt-form.ts";

// Direction/27: two experiments with the prompt, both measured. The script's
// schema was more than half of it, and the jobs' kits more than a quarter.
//
// A. The prompt lists the shared kit only, with one line for each job's
//    kit, and the model reads a job's kit with get_kit when it picks it.
// B. A plain description of the script with two worked examples, in place
//    of the full schema. The server's check still holds the full rules.
//
// Each is a setting, so the evals can run the prompt as it is, A, and A
// and B, on the same code. Direction/29 adopts A and B together as the
// default. The prompt as it is stays as a setting, for the evals.
// Serious: these decide what the model is told.

type Kit = { kit: string; title: string; objects: { object: string }[] };
const KITS = scene.KITS as Kit[];
const SHARED = KITS.find((one) => one.kit === "shared");
const JOBS = KITS.filter((one) => one.kit !== "shared");

/** The system prompt and tool names the model is sent, for a config. */
async function sent(prompt?: ChatConfig["prompt"]) {
  const driver = fakeDriver([]);
  const config: ChatConfig = {
    ...CONFIG,
    ...(prompt === undefined ? {} : { prompt }),
  };
  const { deps } = makeDeps({ driver, config });
  await runChat(
    { talk: talk("We fax referrals by hand."), script: null },
    deps,
  );
  const call = driver.sent[0];
  return {
    system: (call?.system ?? []).map((one) => one.text).join("\n\n"),
    tools: (call?.tools ?? []).map((one) => one.name),
  };
}

describe("the default, from direction/29", () => {
  test("is the short prompt: the shared kit only, get_kit, and the short schema", async () => {
    expect(CONFIG.prompt).toEqual({ kits: "shared", schema: "short" });
    const { system, tools } = await sent();
    expect(system).toContain(SHORT_SCHEMA);
    expect(system).toContain(JSON.stringify(SHARED, null, 2));
    expect(tools).toContain("get_kit");
  });
});

describe("the prompt as it was, kept as a setting", () => {
  test("the full schema, every kit, one example, and no get_kit", async () => {
    const { system, tools } = await sent({ kits: "all", schema: "full" });
    expect(system).toContain(JSON.stringify(scene.SCRIPT_SCHEMA, null, 2));
    expect(system).toContain(JSON.stringify(scene.KITS, null, 2));
    expect(tools).not.toContain("get_kit");
  });
});

describe("A: the shared kit only, and get_kit", () => {
  test("lists the shared kit whole, and each job's kit by name and title only", async () => {
    const { system } = await sent({ kits: "shared", schema: "full" });
    expect(system).toContain(JSON.stringify(SHARED, null, 2));
    for (const job of JOBS) {
      expect(system).toContain(`- ${job.kit}: ${job.title}`);
      expect(system).not.toContain(JSON.stringify(job, null, 2));
    }
    expect(system).toMatch(/get_kit/);
  });

  test("hands the model get_kit, before reply, which stays last", async () => {
    const { tools } = await sent({ kits: "shared", schema: "full" });
    expect(tools).toContain("get_kit");
    expect(tools.at(-1)).toBe("reply");
  });
});

describe("B: a short form of the schema", () => {
  test("is far shorter than the schema", () => {
    expect(SHORT_SCHEMA.length).toBeLessThan(
      JSON.stringify(scene.SCRIPT_SCHEMA).length / 4,
    );
  });

  test("names every field a script may have, and every field of a beat", () => {
    // Read from the schema's own properties: its $defs were copies, and
    // direction/29 removes them.
    type Items = { items: { properties: Record<string, unknown> } };
    const schema = scene.SCRIPT_SCHEMA as {
      properties: Record<string, unknown> & {
        cast: Items;
        beats: Items;
        troubles: Items;
        rules: Items;
      };
    };
    const fields = [
      ...Object.keys(schema.properties),
      ...Object.keys(schema.properties.cast.items.properties),
      ...Object.keys(schema.properties.beats.items.properties),
      ...Object.keys(schema.properties.troubles.items.properties),
      ...Object.keys(schema.properties.rules.items.properties),
    ];
    for (const field of new Set(fields)) {
      expect(SHORT_SCHEMA, field).toMatch(new RegExp(`\\b${field}\\b`));
    }
  });

  test("its second worked example is a job's own script, and both pass the check", () => {
    expect(SECOND_EXAMPLE).toEqual(scene.visitorScript("sales-call-analysis"));
    for (const example of [scene.EXAMPLE_SCRIPT, SECOND_EXAMPLE]) {
      expect(scene.checkScript(example)).toEqual({ ok: true });
    }
  });

  test("takes the schema's place, with both examples, and the kits stay", async () => {
    const { system } = await sent({ kits: "all", schema: "short" });
    expect(system).toContain(SHORT_SCHEMA);
    expect(system).not.toContain('"$defs"');
    expect(system).toContain(JSON.stringify(scene.EXAMPLE_SCRIPT, null, 2));
    expect(system).toContain(JSON.stringify(SECOND_EXAMPLE, null, 2));
    expect(system).toContain(JSON.stringify(scene.KITS, null, 2));
  });

  test("A and B together are less than half the size of the prompt as it is", async () => {
    const whole = await sent({ kits: "all", schema: "full" });
    const both = await sent({ kits: "shared", schema: "short" });
    expect(both.system.length).toBeLessThan(whole.system.length / 2);
  });
});
