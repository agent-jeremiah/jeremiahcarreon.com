import { describe, expect, test } from "vitest";
import { buildItems } from "../../site/src/data/build-items.ts";
import { profile } from "../../site/src/data/profile.ts";
import { readBundle } from "../bundle-samples.ts";
import type { Bundle } from "./bundle-types.ts";
import { handle } from "./server.ts";

// Blueprints: each job on the site, in five parts. Watch is the scene on
// the site. Read is the code. Build walks an agent through building it.
// Deploy is the infrastructure as code. Operate is monitoring and alerts.
// The checklists are his principles from the summary on the site, and
// his approved service defaults. Every step that is a guess about his
// views says "Waits on Jeremiah".
//
// These tests send real HTTP requests to the Worker's handler, with a
// bundle read from a small fixture, or with no samples at all.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const FIXTURE: Bundle = readBundle(
  new URL("../fixtures/repo", import.meta.url).pathname,
);
const EMPTY: Bundle = { samples: [], scenes: [] };
const PARTS = ["watch", "read", "build", "deploy", "operate"];
const FIRST_PERSON = /\b(I|I'm|I've|I'd)\b|\b(my|me|mine|we|our)\b/i;
const IDS = buildItems.map((item) => item.id);

let id = 0;
async function rpc(
  method: string,
  params: unknown,
  bundle: Bundle = FIXTURE,
): Promise<Record<string, unknown>> {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
    bundle,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

interface Called {
  isError: boolean;
  text: string;
  parts: string[];
}

async function call(
  name: string,
  args: unknown = {},
  bundle: Bundle = FIXTURE,
): Promise<Called> {
  const body = await rpc("tools/call", { name, arguments: args }, bundle);
  expect(body.error).toBeUndefined();
  const result = body.result as {
    isError?: boolean;
    content: { type: string; text: string }[];
  };
  for (const one of result.content) expect(one.type).toBe("text");
  const parts = result.content.map((one) => one.text);
  return { isError: result.isError === true, text: parts.join("\n"), parts };
}

describe("the tools", () => {
  test("lists fifteen tools, each with a closed schema and no place for a secret", async () => {
    const body = await rpc("tools/list", {});
    const tools = (body.result as { tools: Record<string, unknown>[] }).tools;
    expect(tools.map((tool) => tool.name)).toEqual([
      "build_prior_authorization",
      "list_blueprints",
      "get_blueprint",
      "get_checklist",
      "get_test_plan",
      "plan_a_workflow",
      "get_sample_files",
      "get_scene_format",
      "get_kit",
      "check_scene",
      "change_scene",
      "next_question",
      "answer_question",
      "answer_rest",
      "about_this_server",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema, String(tool.name)).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
      expect(JSON.stringify(tool.inputSchema)).not.toMatch(
        /key"|token|secret|password|patient_id/i,
      );
    }
  });

  test("get_blueprint takes only the site's jobs and the five parts", async () => {
    const body = await rpc("tools/list", {});
    const tools = (body.result as { tools: Record<string, unknown>[] }).tools;
    const schema = tools.find((tool) => tool.name === "get_blueprint")
      ?.inputSchema as {
      properties: Record<string, { enum?: string[] }>;
      required: string[];
    };
    expect(schema.properties.blueprint?.enum).toEqual(IDS);
    expect(schema.properties.part?.enum).toEqual(PARTS);
    expect(schema.required).toEqual(["blueprint"]);
  });
});

describe("list_blueprints", () => {
  test("lists the site's nine jobs, in its order, with its titles", async () => {
    const { isError, text } = await call("list_blueprints");
    expect(isError).toBe(false);
    let at = -1;
    for (const item of buildItems) {
      const found = text.indexOf(`${item.id}: ${item.title}`);
      expect(found, item.id).toBeGreaterThan(at);
      at = found;
    }
    expect(buildItems).toHaveLength(9);
  });

  test("marks In production exactly where the site does, and nowhere else", async () => {
    const { text } = await call("list_blueprints");
    const lines = text.split("\n");
    for (const item of buildItems) {
      const line = lines.find((one) => one.includes(`${item.id}:`)) ?? "";
      if (item.production) expect(line, item.id).toMatch(/In production/);
      else expect(line, item.id).not.toMatch(/production|shipped/i);
    }
    expect(text.match(/In production/g)).toHaveLength(
      buildItems.filter((item) => item.production).length,
    );
  });

  test("names the five parts, and says which are ready for each job", async () => {
    const { text } = await call("list_blueprints");
    for (const part of ["Watch", "Read", "Build", "Deploy", "Operate"]) {
      expect(text).toContain(part);
    }
    expect(text).toMatch(/get_blueprint/);
  });
});

describe("get_blueprint", () => {
  test.each(IDS)(
    "%s: every part answers, names itself, and never speaks as him",
    async (job) => {
      for (const part of PARTS) {
        const { isError, text } = await call("get_blueprint", {
          blueprint: job,
          part,
        });
        expect(isError, `${job} ${part}`).toBe(false);
        expect(text.toLowerCase(), `${job} ${part}`).toContain(part);
        expect(text, `${job} ${part}`).not.toMatch(FIRST_PERSON);
      }
    },
  );

  test("with no part, it gives all five in order", async () => {
    const { text } = await call("get_blueprint", { blueprint: "rest-apis" });
    let at = -1;
    for (const part of ["Watch", "Read", "Build", "Deploy", "Operate"]) {
      const found = text.indexOf(`## ${part}`);
      expect(found, part).toBeGreaterThan(at);
      at = found;
    }
  });

  test("Watch: a drawn scene plays at its address, and says it is scripted", async () => {
    const { text } = await call("get_blueprint", {
      blueprint: "prior-authorization",
      part: "watch",
    });
    expect(text).toContain("https://jeremiahcarreon.com/");
    expect(text).toMatch(/scripted/i);
    expect(text).toMatch(/sample data/i);
  });

  test("Watch: a scene not drawn yet says it is coming, and a drawn one plays", async () => {
    const coming = await call("get_blueprint", {
      blueprint: "sql-reporting",
      part: "watch",
    });
    expect(coming.text).toContain(
      "https://jeremiahcarreon.com/job/sql-reporting",
    );
    expect(coming.text).toMatch(/coming/i);
    const drawn = await call(
      "get_blueprint",
      { blueprint: "sql-reporting", part: "watch" },
      { samples: [], scenes: ["sql-reporting"] },
    );
    expect(drawn.text).not.toMatch(/coming/i);
    expect(drawn.text).toMatch(/scripted/i);
  });

  test("Read: names the tested sample for the job, and says when there is none yet", async () => {
    const withSample = await call("get_blueprint", {
      blueprint: "prior-authorization",
      part: "read",
    });
    expect(withSample.text).toContain("tiny-php");
    expect(withSample.text).toContain("get_sample_files");
    const without = await call(
      "get_blueprint",
      { blueprint: "prior-authorization", part: "read" },
      EMPTY,
    );
    expect(without.text).toMatch(/coming/i);
    expect(without.text).not.toContain("tiny-php");
  });

  test("Build: prior authorization hands over to its guided build", async () => {
    const { text } = await call("get_blueprint", {
      blueprint: "prior-authorization",
      part: "build",
    });
    expect(text).toMatch(/build_prior_authorization/);
    expect(text).toMatch(/step 1/);
  });

  test("Build: every other job's steps are marked as a suggestion that waits on him", async () => {
    for (const job of IDS.filter((one) => one !== "prior-authorization")) {
      const { text } = await call("get_blueprint", {
        blueprint: job,
        part: "build",
      });
      expect(text, job).toMatch(/Waits on Jeremiah/);
      expect(text, job).toMatch(/suggestion/i);
      // Keys stay off the chat in every build.
      expect(text, job).toMatch(/\.env/);
      expect(text, job).toMatch(/not into this chat/i);
    }
  });

  test("Deploy: hands out the sample's infrastructure files and not its app code, with his approved cloud defaults", async () => {
    const { text } = await call("get_blueprint", {
      blueprint: "prior-authorization",
      part: "deploy",
    });
    expect(text).toContain("compose.yaml");
    expect(text).toContain("infra/aws/main.tf");
    expect(text).not.toContain("app/Letter.php");
    expect(text).toMatch(/OIDC/);
    expect(text).toMatch(/teardown/i);
    const without = await call(
      "get_blueprint",
      { blueprint: "prior-authorization", part: "deploy" },
      EMPTY,
    );
    expect(without.text).toMatch(/coming/i);
    expect(without.text).toMatch(/OIDC/);
  });

  test("Operate: health checks, logs with a request ID, and alerts", async () => {
    const { text } = await call("get_blueprint", {
      blueprint: "inventory-sync",
      part: "operate",
    });
    expect(text).toContain("/healthz");
    expect(text).toContain("/readyz");
    expect(text).toMatch(/request ID/);
    expect(text).toMatch(/alert/i);
  });

  test("the job not in production is never said to be in production", async () => {
    const { text } = await call("get_blueprint", {
      blueprint: "data-warehouse-chat-bot",
    });
    expect(text).not.toMatch(/production|shipped/i);
  });

  test.each([
    ["a job it does not have", { blueprint: "sk-live-0123456789abcdef" }],
    ["a part it does not have", { blueprint: "rest-apis", part: "sell" }],
    ["no job", {}],
    ["more than it asks for", { blueprint: "rest-apis", extra: 1 }],
  ])("refuses %s, and says nothing back", async (_, args) => {
    const { isError, text } = await call("get_blueprint", args);
    expect(isError).toBe(true);
    expect(text).toMatch(/list_blueprints/);
    expect(text).not.toContain("sk-live");
    expect(text).not.toContain("sell");
  });
});

describe("get_checklist", () => {
  const SUMMARY = [
    ["idempotent-integrations", "Idempotent integrations"],
    ["ledgers", "Ledgers that never rewrite history"],
    [
      "platform-permissions",
      "Permissions enforced by the platform rather than the prompt",
    ],
    [
      "ai-autonomy",
      "AI that earns autonomy through measurement and human review",
    ],
  ] as const;

  test("with none named, lists every checklist", async () => {
    const { isError, text } = await call("get_checklist");
    expect(isError).toBe(false);
    for (const id of [
      ...SUMMARY.map(([one]) => one),
      "service-defaults",
      "deploy-defaults",
      "operate",
    ]) {
      expect(text).toContain(id);
    }
  });

  test.each(SUMMARY)(
    "%s is titled in his own words, from the summary on the site",
    async (checklist, title) => {
      expect(profile.summary.toLowerCase()).toContain(title.toLowerCase());
      const { text } = await call("get_checklist", { checklist });
      expect(text).toContain(title);
      expect(text).toMatch(/summary on jeremiahcarreon\.com/i);
    },
  );

  test("every item names where it comes from, and every guess waits on him", async () => {
    const { text: list } = await call("get_checklist");
    const ids = [...list.matchAll(/^- ([a-z-]+):/gm)].map((m) => m[1] ?? "");
    expect(ids.length).toBeGreaterThanOrEqual(7);
    for (const checklist of ids) {
      const { isError, text } = await call("get_checklist", { checklist });
      expect(isError, checklist).toBe(false);
      expect(text, checklist).not.toMatch(FIRST_PERSON);
      const items = text.split("\n").filter((line) => line.startsWith("- [ ]"));
      expect(items.length, checklist).toBeGreaterThanOrEqual(3);
      for (const item of items) {
        expect(item, checklist).toMatch(
          /\((approved default \d+|approved default, left out [A-H]|his summary|his top skills|Suggestion\. Waits on Jeremiah)\)$/,
        );
      }
    }
  });

  test("the approved defaults are quoted by number and need no mark", async () => {
    const { text } = await call("get_checklist", {
      checklist: "service-defaults",
    });
    expect(text).toMatch(/Idempotency-Key.*\(approved default 13\)/);
    expect(text).not.toMatch(/Waits on Jeremiah\)$/m);
  });

  test("refuses a checklist it does not have, and says nothing back", async () => {
    const { isError, text } = await call("get_checklist", {
      checklist: "password123",
    });
    expect(isError).toBe(true);
    expect(text).not.toContain("password123");
  });
});

describe("get_sample_files", () => {
  const sample = FIXTURE.samples[0];

  test("with no samples bundled yet, it says they fill in when the samples land", async () => {
    const { isError, text } = await call("get_sample_files", {}, EMPTY);
    expect(isError).toBe(false);
    expect(text).toMatch(/no samples/i);
    expect(text).toMatch(/fill in/i);
  });

  test("with none named, lists the samples, their job, and their stack", async () => {
    const { text } = await call("get_sample_files");
    expect(text).toContain("tiny-php");
    expect(text).toContain("prior-authorization");
    expect(text).toContain("PHP");
  });

  test("with a sample named, lists its files with size and SHA-256, split into Build and Deploy", async () => {
    const { text } = await call("get_sample_files", { sample: "tiny-php" });
    for (const file of sample?.files ?? []) {
      expect(text).toContain(file.path);
      expect(text).toContain(file.sha256);
    }
    expect(text.indexOf("app/Letter.php")).toBeLessThan(text.indexOf("Deploy"));
    expect(text.indexOf("infra/aws/main.tf")).toBeGreaterThan(
      text.indexOf("Deploy"),
    );
    expect(text).not.toContain("notes.txt");
  });

  test("hands out a file exactly as the build read it", async () => {
    for (const file of sample?.files ?? []) {
      const { isError, parts } = await call("get_sample_files", {
        sample: "tiny-php",
        path: file.path,
      });
      expect(isError).toBe(false);
      expect(parts).toHaveLength(2);
      expect(parts[0]).toContain(file.sha256);
      expect(parts[1]).toBe(file.text);
    }
  });

  test("with all, hands out every file, each exactly", async () => {
    const { parts } = await call("get_sample_files", {
      sample: "tiny-php",
      all: true,
    });
    const texts = sample?.files.map((file) => file.text) ?? [];
    expect(texts.length).toBeGreaterThan(0);
    for (const text of texts) expect(parts).toContain(text);
  });

  test.each([
    [
      "a file the sample does not list",
      { sample: "tiny-php", path: "notes.txt" },
    ],
    ["a path that climbs out", { sample: "tiny-php", path: "../../x" }],
    ["a sample it does not have", { sample: "ghp_0123456789abcdef" }],
    ["more than it asks for", { sample: "tiny-php", extra: true }],
    ["a path with no sample", { path: "app/Letter.php" }],
  ])("refuses %s, and says nothing back", async (_, args) => {
    const { isError, text } = await call("get_sample_files", args);
    expect(isError).toBe(true);
    expect(text).not.toContain("notes.txt");
    expect(text).not.toContain("ghp_");
    expect(text).not.toContain("../");
  });
});

describe("the prompts", () => {
  test("lists the guided build and a walk through one blueprint", async () => {
    const body = await rpc("prompts/list", {});
    const prompts = (
      body.result as {
        prompts: { name: string; arguments?: { name: string }[] }[];
      }
    ).prompts;
    expect(prompts.map((one) => one.name)).toEqual([
      "build-prior-authorization",
      "walk-a-blueprint",
    ]);
    expect(prompts[1]?.arguments?.map((one) => one.name)).toEqual([
      "blueprint",
    ]);
  });

  test("walk-a-blueprint names the job and the five parts", async () => {
    const body = await rpc("prompts/get", {
      name: "walk-a-blueprint",
      arguments: { blueprint: "inventory-sync" },
    });
    const text = (body.result as { messages: { content: { text: string } }[] })
      .messages[0]?.content.text;
    expect(text).toContain("inventory-sync");
    expect(text).toMatch(/get_blueprint/);
  });

  test("walk-a-blueprint refuses a job it does not have", async () => {
    const body = await rpc("prompts/get", {
      name: "walk-a-blueprint",
      arguments: { blueprint: "nope" },
    });
    expect(body.error).toMatchObject({ code: -32602 });
  });
});

describe("the handshake", () => {
  test("tells the agent about blueprints, and to keep keys off the chat", async () => {
    const body = await rpc("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "t", version: "1" },
    });
    const { instructions } = body.result as { instructions: unknown };
    expect(typeof instructions).toBe("string");
    expect(instructions).toMatch(/list_blueprints/);
    expect(instructions).toMatch(/never paste a key or patient data/i);
    expect(instructions).not.toMatch(FIRST_PERSON);
  });
});
