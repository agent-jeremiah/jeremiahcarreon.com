import { describe, expect, test } from "vitest";
import { CHAT_RULES } from "./prompt.ts";

// The chat's rules, from direction/14 and 16. Routine: these check that
// each rule is written down, not that a model keeps it. The evals in
// slice 2 check that.

describe("the chat's rules", () => {
  test.each([
    // Direction/29: no sketch before the visitor has named a chore. This
    // was "Your first reply always draws".
    [
      "the first reply about a chore draws with check_scene",
      /first reply about a chore draws[^\n]*check_scene/i,
    ],
    // Slice 3a: each if is a rule the moment it is said, with a caption.
    [
      "each if the visitor says is a rule, added with change_scene, with a Rule: caption",
      /Each if the visitor says[^\n]*is a rule[^\n]*change_scene[^\n]*Rule:/i,
    ],
    [
      "never promise that something comes up later",
      /Never say that something comes up later/,
    ],
    // Haiku on 3a-1 named the accounting system "Books".
    [
      "each station is named in the visitor's own words",
      /Name each station in the visitor's own words/,
    ],
    // Direction/32: one rule held two.
    ["an unless inside a rule is a second rule", /An unless[^\n]*second rule/],
    // Direction/28, small thing 4.
    [
      "every system named is drawn or asked about before ready, each its own station",
      /Before you set ready, draw or ask about every system the visitor named[^\n]*its own station/i,
    ],
    [
      "no sketch before a chore is named, and a turn-down draws nothing",
      /Draw nothing until the visitor has named a chore[^\n]*turnDown/i,
    ],
    [
      "in the shared kit or one job's kit",
      /shared kit, or the shared kit and one job's kit/,
    ],
    ["after that, change_scene only", /change it with change_scene only/],
    [
      "the thing the work is about, in the visitor's word",
      /set thing to the one word the visitor uses for what the work is about/,
    ],
    [
      "each change comes with its caption, in the visitor's own words",
      /With each change_scene, send caption: one short line in the visitor's own words that says what changed/,
    ],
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
    // Direction/24, fix 3: the plan's questions say who signs.
    [
      "who signs goes on the signing step, as a role",
      /When the visitor says who signs, set signer on the step where they sign: their role in a few words, such as the doctor\. Never a name\./,
    ],
  ])("say %s", (_, rule) => {
    expect(CHAT_RULES).toMatch(rule);
  });

  // Direction/20, fix A: in part two code writes the chat's words, so the
  // rules tell the model to stop at next_question and say nothing of the
  // count, the questions, or the end. Fix C: the plan makes the troubles,
  // so the sketch draws none.
  test.each([
    [
      "part two starts when the picture is right, with next_question and no words",
      /visitor says the picture is right, call next_question, and write nothing else/,
    ],
    [
      "the page says the count and asks each question",
      /The page says the count and asks each question/,
    ],
    [
      "never skip a question",
      /Never skip a question\. The server decides what must be asked\./,
    ],
    [
      "a typed answer goes to answer_question, closest choice, their words in note",
      /types an answer[^\n]*Call answer_question[^\n]*the choice closest to their answer, and their own words in note/,
    ],
    [
      "if no choice fits, ask once more, and call nothing",
      /If no choice fits, ask the question once more in other words, and call nothing/,
    ],
    [
      "the recommended answers for the rest go to answer_rest",
      /recommended answers for the rest, call answer_rest/,
    ],
    [
      "the sketch draws no troubles, since the plan makes them",
      /Draw no troubles\. The failure plan adds each one from the visitor's answers/,
    ],
  ])("in part two, say %s", (_, rule) => {
    expect(CHAT_RULES).toMatch(rule);
  });

  test("say none of part two's words, which code writes", () => {
    expect(CHAT_RULES).not.toMatch(/Now let's plan|There are N questions/);
    // Direction/28, small thing 3: the rules never tell the model how the
    // page works, so it never tells the visitor.
    expect(CHAT_RULES).not.toMatch(/The page does it/);
    expect(CHAT_RULES).not.toMatch(/failure plan is complete/i);
    expect(CHAT_RULES).not.toMatch(/failure plan is done/i);
    expect(CHAT_RULES).not.toMatch(/taps an answer/);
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
