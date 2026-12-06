import { describe, expect, test } from "vitest";
import { buildItems } from "../../site/src/data/build-items.ts";
import { handle } from "./server.ts";

// plan_a_workflow: for a visitor whose job is not one of the nine. It
// does not guess. It gives the questions to ask, in order, modelled on
// the prior authorization ones. It picks the nearest of the nine
// blueprints from the answers, by plain rules. It asks the four troubles
// as questions. It keeps nothing: the agent sends the answers back each
// time.

const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const FIRST_PERSON = /\b(I|I'm|I've|I'd)\b|\b(my|me|mine|we|our)\b/i;

let id = 0;
async function plan(args: unknown) {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name: "plan_a_workflow", arguments: args },
      }),
    }),
  );
  const body = (await response.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  return {
    isError: body.result.isError === true,
    text: body.result.content.map((one) => one.text).join("\n"),
  };
}

const QUESTIONS = [
  "What starts the job?",
  "Which system holds the data, and does it have an API?",
  "Where will the key be kept?",
  "Is there one safe test record?",
  "What does a good result look like?",
  "How big does this need to be?",
];

const NEAREST: [string, string][] = [
  ["draft", "prior-authorization"],
  ["store", "ebay-store-agent"],
  ["decision", "rma-photo-review"],
  ["summary", "sales-call-analysis"],
  ["record", "rest-apis"],
  ["alert", "monitoring"],
  ["counts", "inventory-sync"],
  ["report", "sql-reporting"],
  ["answer", "data-warehouse-chat-bot"],
];

describe("plan_a_workflow", () => {
  test("is listed as a tool with a closed schema", async () => {
    const response = await handle(
      new Request(URL_, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    const { result } = (await response.json()) as {
      result: { tools: { name: string; inputSchema: unknown }[] };
    };
    const tool = result.tools.find((one) => one.name === "plan_a_workflow");
    expect(tool?.inputSchema).toMatchObject({
      type: "object",
      additionalProperties: false,
    });
    expect(JSON.stringify(tool?.inputSchema)).not.toMatch(
      /key"|token|secret|password|patient_id/i,
    );
  });

  test("asks six questions, in order, modelled on the prior authorization ones", async () => {
    const { isError, text } = await plan({});
    expect(isError).toBe(false);
    let at = -1;
    for (const [index, question] of QUESTIONS.entries()) {
      const found = text.indexOf(`${String(index + 1)}. ${question}`);
      expect(found, question).toBeGreaterThan(at);
      at = found;
    }
  });

  test("with no answers, the next question is the first, and no blueprint is picked yet", async () => {
    const { text } = await plan({});
    expect(text).toContain(`Ask next: 1. ${QUESTIONS[0] ?? ""}`);
    expect(text).toMatch(/Nearest blueprint: not picked yet/);
  });

  test("the key stays on the visitor's machine, and the test record is never a real one", async () => {
    const { text } = await plan({});
    expect(text).toMatch(/\.env/);
    expect(text).toMatch(/not into this chat/i);
    expect(text).toMatch(/never a real one/i);
  });

  test("the next question is the first one not answered", async () => {
    const { text } = await plan({
      answers: { starts: "schedule", has_api: "yes" },
    });
    expect(text).toContain(`Ask next: 3. ${QUESTIONS[2] ?? ""}`);
  });

  test.each(NEAREST)(
    "a good result of %s points to the %s blueprint, by a plain rule",
    async (result, job) => {
      const { text } = await plan({ answers: { good_result: result } });
      expect(text).toContain(`Nearest blueprint: ${job}`);
      expect(text).toContain(`get_blueprint with blueprint "${job}"`);
      expect(text).toContain(`get_test_plan with blueprint "${job}"`);
    },
  );

  test("each of the nine jobs can be reached", () => {
    expect(NEAREST.map(([, job]) => job).sort()).toEqual(
      buildItems.map((item) => item.id).sort(),
    );
  });

  test("asks the four troubles as questions, always", async () => {
    for (const args of [{}, { answers: { good_result: "record" } }]) {
      const { text } = await plan(args);
      expect(text).toContain(
        "What happens when the other system gives no answer?",
      );
      expect(text).toContain("What happens when this is sent twice?");
      expect(text).toContain("What happens when the wrong person tries it?");
      expect(text).toContain("What happens when a field is missing?");
    }
  });

  test("the shape follows the size, and no API means starting from an export", async () => {
    const small = await plan({ answers: { size: "small", has_api: "no" } });
    expect(small.text).toMatch(/one function behind one button/i);
    expect(small.text).toMatch(/export/i);
    const large = await plan({ answers: { size: "large" } });
    expect(large.text).toMatch(/one service to start/i);
    expect(large.text).toMatch(/split it when there is a reason/i);
  });

  test("says its rules are a suggestion that waits on him, and never speaks as him", async () => {
    const { text } = await plan({ answers: { good_result: "draft" } });
    expect(text).toMatch(/Waits on Jeremiah/);
    expect(text).not.toMatch(FIRST_PERSON);
  });

  test("keeps nothing: the same answers give the same plan, whatever came before", async () => {
    const first = await plan({ answers: { good_result: "alert" } });
    await plan({ answers: { good_result: "report", size: "large" } });
    expect(await plan({ answers: { good_result: "alert" } })).toEqual(first);
  });

  test.each([
    ["an answer it does not know", { answers: { notes: "x" } }],
    [
      "a choice it does not know",
      { answers: { size: "sk-live-0123456789abcdef" } },
    ],
    ["more than it asks for", { answers: {}, extra: 1 }],
    ["answers that are not an object", { answers: "draft" }],
  ])("refuses %s, and says nothing back", async (_, args) => {
    const { isError, text } = await plan(args);
    expect(isError).toBe(true);
    expect(text).toMatch(/not into this chat/i);
    expect(text).not.toContain("sk-live");
    expect(text).not.toContain("notes");
  });
});
