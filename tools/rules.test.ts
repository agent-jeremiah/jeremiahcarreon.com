import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compareRules } from "./rules.ts";

type Json = Record<string, unknown>;

const file = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "..", ".github", "rulesets", "main.json"),
    "utf8",
  ),
) as Json;

/** What GitHub's public API returns for a ruleset that matches the file. */
function live(change: (rules: Json) => void = () => undefined): Json {
  const copy = structuredClone(file);
  delete copy.bypass_actors;
  Object.assign(copy, {
    id: 28717457,
    source_type: "Repository",
    source: "jeremiahcarreon/jeremiahcarreon.com",
    node_id: "RRS_example",
    created_at: "2026-12-04T03:01:51.532Z",
    updated_at: "2026-12-04T05:32:16.811Z",
    _links: { self: { href: "https://api.github.com/example" } },
  });
  change(copy);
  return copy;
}

const rulesOf = (rules: Json) =>
  rules.rules as { type: string; parameters?: Json }[];
const rule = (rules: Json, type: string) => {
  const found = rulesOf(rules).find((item) => item.type === type);
  if (!found) throw new Error(`No ${type} rule in the test data.`);
  return found;
};

describe("live rules that match the file", () => {
  test("have no differences", () => {
    expect(compareRules(file, live())).toEqual([]);
  });

  test("the fields GitHub adds by itself are ignored", () => {
    const withMore = live((rules) => {
      rules.current_user_can_bypass = "never";
    });
    expect(compareRules(file, withMore)).toEqual([]);
  });

  test("the order of the rules does not matter", () => {
    const reversed = live((rules) => {
      rules.rules = [...rulesOf(rules)].reverse();
    });
    expect(compareRules(file, reversed)).toEqual([]);
  });

  test("the order of the keys does not matter", () => {
    const reordered = live((rules) => {
      const pull = rule(rules, "pull_request");
      pull.parameters = Object.fromEntries(
        Object.entries(pull.parameters ?? {}).reverse(),
      );
    });
    expect(compareRules(file, reordered)).toEqual([]);
  });
});

describe("live rules that were weakened", () => {
  test("a rule that was removed is reported", () => {
    const weaker = live((rules) => {
      rules.rules = rulesOf(rules).filter(
        (item) => item.type !== "required_signatures",
      );
    });
    expect(compareRules(file, weaker)).toEqual([
      "The live rules have no required_signatures rule. The file has one.",
    ]);
  });

  test("a setting that was changed is reported, with both values", () => {
    const weaker = live((rules) => {
      Object.assign(rule(rules, "pull_request").parameters ?? {}, {
        required_approving_review_count: 0,
      });
    });
    expect(compareRules(file, weaker)).toEqual([
      "The pull_request rule differs at required_approving_review_count. Live: 0. File: 1.",
    ]);
  });

  test("squash merges switched on are reported", () => {
    const weaker = live((rules) => {
      Object.assign(rule(rules, "pull_request").parameters ?? {}, {
        allowed_merge_methods: ["merge", "squash"],
      });
    });
    expect(compareRules(file, weaker)).toEqual([
      'The pull_request rule differs at allowed_merge_methods. Live: ["merge","squash"]. File: ["merge"].',
    ]);
  });

  test("a required check that was dropped is reported", () => {
    const weaker = live((rules) => {
      Object.assign(rule(rules, "required_status_checks").parameters ?? {}, {
        required_status_checks: [],
      });
    });
    expect(compareRules(file, weaker)).toEqual([
      'The required_status_checks rule differs at required_status_checks. Live: []. File: [{"context":"CI","integration_id":15368}].',
    ]);
  });

  test("rules that are switched off as a whole are reported", () => {
    const weaker = live((rules) => {
      rules.enforcement = "disabled";
    });
    expect(compareRules(file, weaker)).toEqual([
      'The rules differ at enforcement. Live: "disabled". File: "active".',
    ]);
  });

  test("rules that moved to another branch are reported", () => {
    const weaker = live((rules) => {
      rules.conditions = {
        ref_name: { exclude: [], include: ["refs/heads/x"] },
      };
    });
    expect(compareRules(file, weaker)).toEqual([
      'The rules differ at conditions. Live: {"ref_name":{"exclude":[],"include":["refs/heads/x"]}}. File: {"ref_name":{"exclude":[],"include":["~DEFAULT_BRANCH"]}}.',
    ]);
  });

  test("a setting that went missing is reported", () => {
    const weaker = live((rules) => {
      delete (rule(rules, "pull_request").parameters ?? {})
        .require_last_push_approval;
    });
    expect(compareRules(file, weaker)).toEqual([
      "The pull_request rule differs at require_last_push_approval. Live: nothing. File: true.",
    ]);
  });
});

describe("live rules that hold more than the file", () => {
  test("an extra rule is reported, so the file gets updated", () => {
    const more = live((rules) => {
      rulesOf(rules).push({ type: "required_linear_history" });
    });
    expect(compareRules(file, more)).toEqual([
      "The live rules have a required_linear_history rule. The file has none.",
    ]);
  });

  test("an extra setting is reported", () => {
    const more = live((rules) => {
      Object.assign(rule(rules, "pull_request").parameters ?? {}, {
        some_new_setting: true,
      });
    });
    expect(compareRules(file, more)).toEqual([
      "The pull_request rule differs at some_new_setting. Live: true. File: nothing.",
    ]);
  });
});

describe("answers that are not a ruleset", () => {
  test.each([
    ["nothing", null],
    ["a list", []],
    ["an error message", { message: "Not Found" }],
  ])("%s is reported", (_label, answer) => {
    expect(compareRules(file, answer)).toEqual([
      "GitHub's answer is not a ruleset.",
    ]);
  });
});

describe("several differences at once", () => {
  test("each one is reported", () => {
    const weaker = live((rules) => {
      rules.enforcement = "evaluate";
      rules.rules = rulesOf(rules).filter((item) => item.type !== "deletion");
      Object.assign(rule(rules, "pull_request").parameters ?? {}, {
        dismiss_stale_reviews_on_push: false,
      });
    });
    expect(compareRules(file, weaker)).toEqual([
      'The rules differ at enforcement. Live: "evaluate". File: "active".',
      "The live rules have no deletion rule. The file has one.",
      "The pull_request rule differs at dismiss_stale_reviews_on_push. Live: false. File: true.",
    ]);
  });
});
