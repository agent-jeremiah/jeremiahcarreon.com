import { describe, expect, test } from "vitest";
import { CHAT_RULES } from "./prompt.ts";

// The chat's rules, from direction/14 and 16. Routine: these check that
// each rule is written down, not that a model keeps it. The evals in
// slice 2 check that.

describe("the chat's rules", () => {
  test.each([
    [
      "the first reply draws with check_scene",
      /first reply always draws[^\n]*check_scene/i,
    ],
    [
      "in the shared kit or one job's kit",
      /shared kit, or the shared kit and one job's kit/,
    ],
    ["after that, change_scene only", /change it with change_scene only/],
    [
      "each change comes with its caption, in the visitor's own words",
      /With each change_scene, send caption: one short line in the visitor's own words that says what changed/,
    ],
    ["never a whole new script", /never write a whole new script/i],
    ["one question per reply", /one question per reply, never two/i],
    ["no cap on questions", /no limit on how many questions/i],
    [
      "what part one covers",
      /what starts the work, which systems it reads and writes, where a person looks or signs before anything leaves, and how long it takes by hand and how often/,
    ],
    [
      "no trade words",
      /API, webhook, endpoint, payload, queue[^\n]*idempotent/,
    ],
    [
      "unless the visitor uses them first",
      /If the visitor uses such a word first/,
    ],
    [
      "never a key, a password, or real records",
      /Never ask for a key, a password, or a real person's records/,
    ],
    ["workflows only", /workflows only[^\n]*one polite line/i],
    ["never production ready", /Never say a workflow is production ready/],
    ["sample data only", /sample data only in scripts/i],
    ["words shown as text", /shown as plain text/],
  ])("say %s", (_, rule) => {
    expect(CHAT_RULES).toMatch(rule);
  });

  test("are written in the repo's words: no em dashes, no semicolons", () => {
    expect(CHAT_RULES).not.toMatch(/[—;]/);
  });
});
