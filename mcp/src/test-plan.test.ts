import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { buildItems } from "../../site/src/data/build-items.ts";
import type { Bundle } from "./bundle-types.ts";
import { handle, VERSIONS } from "./server.ts";

// get_test_plan: the tests to write first, before any code, for one job.
// The normal run, and one test for each of the four troubles the site
// shows: the other system is down, the same request is sent twice, the
// wrong person tries it, and a field is missing. Each test is named,
// says what it sets up, and says what must be true. The agent on the
// other end writes them in its own stack.
//
// about_this_server: what an agent is talking to. The commit it was
// built from, when, the protocol versions, the tools, and the code.
//
// And the rules the server must never break, held for every tool.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const IDS = buildItems.map((item) => item.id);
const FIRST_PERSON = /\b(I|I'm|I've|I'd)\b|\b(my|me|mine|we|our)\b/i;
const BUILT: Bundle = {
  samples: [],
  scenes: ["prior-authorization"],
  build: {
    commit: "0123456789abcdef0123456789abcdef01234567",
    builtAt: "2026-12-06T07:00:00Z",
  },
};

let id = 0;
async function rpc(
  method: string,
  params: unknown,
  bundle: Bundle = BUILT,
): Promise<Record<string, unknown>> {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
    bundle,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

async function call(name: string, args: unknown = {}, bundle?: Bundle) {
  const body = await rpc("tools/call", { name, arguments: args }, bundle);
  expect(body.error).toBeUndefined();
  const result = body.result as {
    isError?: boolean;
    content: { text: string }[];
  };
  return {
    isError: result.isError === true,
    text: result.content.map((one) => one.text).join("\n"),
  };
}

const TESTS = [
  "The normal run",
  "Down: the other system gives no answer",
  "Sent twice",
  "The wrong person",
  "A field is missing",
];

describe("get_test_plan", () => {
  test.each(IDS)(
    "%s: five named tests, in order, each with what it sets up and what must be true",
    async (job) => {
      const { isError, text } = await call("get_test_plan", { blueprint: job });
      expect(isError).toBe(false);
      let at = -1;
      for (const [index, name] of TESTS.entries()) {
        const heading = `## Test ${String(index + 1)}. ${name}`;
        const found = text.indexOf(heading);
        expect(found, `${job}: ${heading}`).toBeGreaterThan(at);
        at = found;
      }
      const sets = text.match(/^Set up: /gm) ?? [];
      const musts = text.match(/^Must be true:/gm) ?? [];
      expect(sets).toHaveLength(5);
      expect(musts).toHaveLength(5);
      expect(text).toMatch(/before any code/i);
      expect(text).not.toMatch(FIRST_PERSON);
    },
  );

  test("the troubles hold the rules: a timeout and an alert, one result for two sends, refused before the system is asked, and a person when a field is missing", async () => {
    const { text } = await call("get_test_plan", {
      blueprint: "prior-authorization",
    });
    /** One test's text: from its heading to the next test's heading. */
    const part = (name: string) => {
      const start = text.indexOf(name);
      expect(start, name).toBeGreaterThan(-1);
      const next = text.indexOf("## Test", start + 1);
      return text.slice(start, next === -1 ? undefined : next);
    };
    expect(part("Down:")).toMatch(/timeout/i);
    expect(part("Down:")).toMatch(/alert/i);
    expect(part("Down:")).toMatch(
      /never the patient|not the person's data|no patient data/i,
    );
    expect(part("Sent twice")).toMatch(/Idempotency-Key|idempotency key/);
    expect(part("Sent twice")).toMatch(/one letter/i);
    expect(part("The wrong person")).toMatch(/before the EHR is asked/);
    expect(part("The wrong person")).toMatch(/before any model/i);
    expect(part("A field is missing")).toMatch(/needs review/i);
    expect(part("A field is missing")).toMatch(/no letter is drafted/i);
  });

  test("a job with no AI in it says nothing about a model", async () => {
    const { text } = await call("get_test_plan", {
      blueprint: "inventory-sync",
    });
    expect(text).not.toMatch(/model/i);
  });

  test("the eight jobs he has not described say their details wait on him", async () => {
    for (const job of IDS.filter((one) => one !== "prior-authorization")) {
      const { text } = await call("get_test_plan", { blueprint: job });
      expect(text, job).toMatch(/Waits on Jeremiah/);
    }
  });

  test("the job not in production is never said to be", async () => {
    const { text } = await call("get_test_plan", {
      blueprint: "data-warehouse-chat-bot",
    });
    expect(text).not.toMatch(/production|shipped/i);
  });

  test.each([
    ["a job it does not have", { blueprint: "AKIA0123456789ABCDEF" }],
    ["no job", {}],
    ["more than it asks for", { blueprint: "rest-apis", stack: "php" }],
  ])("refuses %s, and says nothing back", async (_, args) => {
    const { isError, text } = await call("get_test_plan", args);
    expect(isError).toBe(true);
    expect(text).toMatch(/list_blueprints/);
    expect(text).not.toContain("AKIA");
  });
});

describe("about_this_server", () => {
  test("names the commit, the build time, the versions, every tool, and where the code is", async () => {
    const { isError, text } = await call("about_this_server");
    expect(isError).toBe(false);
    expect(text).toContain("0123456789abcdef0123456789abcdef01234567");
    expect(text).toContain("2026-12-06T07:00:00Z");
    for (const version of VERSIONS) expect(text).toContain(version);
    const list = await rpc("tools/list", {});
    const names = (list.result as { tools: { name: string }[] }).tools.map(
      (tool) => tool.name,
    );
    for (const name of names) expect(text).toContain(name);
    expect(text).toContain(
      "https://github.com/jeremiahcarreon/jeremiahcarreon.com/tree/0123456789abcdef0123456789abcdef01234567/mcp",
    );
    expect(text).not.toMatch(FIRST_PERSON);
  });

  test("says so plainly when the build did not record a commit", async () => {
    const { text } = await call(
      "about_this_server",
      {},
      {
        samples: [],
        scenes: [],
      },
    );
    expect(text).toMatch(/commit: not recorded/i);
    expect(text).toContain(
      "https://github.com/jeremiahcarreon/jeremiahcarreon.com/tree/main/mcp",
    );
  });

  test("takes no arguments", async () => {
    const { isError } = await call("about_this_server", { x: 1 });
    expect(isError).toBe(true);
  });
});

describe("what the server must never do", () => {
  test("logs nothing: no console call in the Worker's code", () => {
    const dir = new URL(".", import.meta.url);
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );
    expect(files.length).toBeGreaterThan(3);
    for (const name of files) {
      const source = readFileSync(new URL(name, dir), "utf8");
      expect(source, name).not.toMatch(/\bconsole\./);
    }
  });

  test("runs on the free plan: no paid limits or usage model in its settings", () => {
    const text = readFileSync(
      new URL("../wrangler.jsonc", import.meta.url),
      "utf8",
    );
    expect(text).not.toMatch(
      /"limits"|"usage_model"|"tail_consumers"|"logpush"/,
    );
  });

  test("every tool, for every job, speaks about him and never as him", async () => {
    const calls: [string, Record<string, unknown>][] = [
      ["list_blueprints", {}],
      ["get_checklist", {}],
      ["get_sample_files", {}],
      ["about_this_server", {}],
      ...IDS.flatMap((job): [string, Record<string, unknown>][] => [
        ["get_blueprint", { blueprint: job }],
        ["get_test_plan", { blueprint: job }],
      ]),
    ];
    for (const [name, args] of calls) {
      const { isError, text } = await call(name, args);
      expect(isError, name).toBe(false);
      expect(text, `${name} ${JSON.stringify(args)}`).not.toMatch(FIRST_PERSON);
    }
  });
});
