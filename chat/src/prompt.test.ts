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
    ["never a whole new script", /never write a whole new script/i],
    ["one question per reply", /one question per reply, never two/i],
    [
      "a timed start goes in the script's timer",
      /starts by itself on a timer[^\n]*timer/i,
    ],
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

  test.each([
    [
      "part two starts when the picture is right, with next_question",
      /visitor says the picture is right, call next_question/,
    ],
    [
      "the opening sentence, word for word",
      /Now let's plan for what can go wrong\. There are N questions\. Each takes a tap\./,
    ],
    [
      "N is the server's total, never a guess",
      /N is the total that next_question gives\. Never guess it\./,
    ],
    [
      "one question per reply, in the visitor's words, naming their systems",
      /one per reply\. Put it in the visitor's own words, and name their own systems\./,
    ],
    [
      "the tap answers are on the page, so not listed",
      /answers to tap are on the page[^\n]*don't list them unless the visitor asks/,
    ],
    [
      "never skip a question",
      /Never skip a question\. The server decides what must be asked\./,
    ],
    [
      "a tap is already recorded, so ask the next one",
      /taps an answer, it is already recorded[^\n]*Call next_question and ask the next one/,
    ],
    [
      "a typed answer goes to answer_question, closest choice, their words in note",
      /types an answer[^\n]*Call answer_question[^\n]*the choice closest to their answer, and their own words in note/,
    ],
    [
      "if no choice fits, ask once more",
      /If no choice fits, ask the question once more/,
    ],
    [
      "the recommended answers for the rest go to answer_rest",
      /recommended answers for the rest, call answer_rest/,
    ],
    [
      "the closing words, word for word",
      /says the plan is complete, say: Your failure plan is complete\. Every trouble is under Break it, and each one plays\./,
    ],
  ])("in part two, say %s", (_, rule) => {
    expect(CHAT_RULES).toMatch(rule);
  });

  test("put part two after part one", () => {
    expect(CHAT_RULES.indexOf("Part two, the failure plan:")).toBeGreaterThan(
      CHAT_RULES.indexOf("How a talk goes:"),
    );
  });

  test("are written in the repo's words: no em dashes, no semicolons", () => {
    expect(CHAT_RULES).not.toMatch(/[—;]/);
  });
});
