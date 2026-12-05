import { describe, expect, test } from "vitest";
import {
  checkGuards,
  readWanted,
  type Ask,
  type Wanted,
} from "./environments.ts";

const wanted: Wanted = {
  branch: "main",
  environments: [
    { name: "production", why: "It holds the token that deploys the site." },
    { name: "zone-report", why: "It holds a token that can read the zone." },
  ],
};

const fileOf = (value: unknown) => JSON.stringify(value, null, 2);

describe("the file that lists the environments", () => {
  test("is read into the branch and each environment's name and reason", () => {
    expect(readWanted(fileOf(wanted))).toEqual({ ok: true, wanted });
  });

  test("is refused when it is not in shape, and the reason says what is wrong", () => {
    const cases: [unknown, string][] = [
      ["not json", "The file is not JSON."],
      [
        fileOf([]),
        "The file has to be an object with a branch and a list of environments.",
      ],
      [
        fileOf({ branch: "main" }),
        "The file has to be an object with a branch and a list of environments.",
      ],
      [
        fileOf({ ...wanted, extra: 1 }),
        "The file holds a key this tool does not know: extra.",
      ],
      [
        fileOf({ ...wanted, branch: "" }),
        "The branch has to be a plain name, like main.",
      ],
      [
        fileOf({ ...wanted, branch: "release/*" }),
        "The branch has to be a plain name, like main.",
      ],
      [
        fileOf({ ...wanted, environments: [] }),
        "The list of environments is empty.",
      ],
      [
        fileOf({
          ...wanted,
          environments: [{ name: "Production", why: "It holds a token." }],
        }),
        "An environment's name has to be small letters, digits, and dashes.",
      ],
      [
        fileOf({
          ...wanted,
          environments: [{ name: "a/b", why: "It holds a token." }],
        }),
        "An environment's name has to be small letters, digits, and dashes.",
      ],
      [
        fileOf({ ...wanted, environments: [{ name: "production" }] }),
        "The environment production has no reason. Each one says in a sentence why it is held.",
      ],
      [
        fileOf({
          ...wanted,
          environments: [{ name: "production", why: "  " }],
        }),
        "The environment production has no reason. Each one says in a sentence why it is held.",
      ],
      [
        fileOf({
          ...wanted,
          environments: [
            { name: "production", why: "It holds a token." },
            { name: "production", why: "It holds a token." },
          ],
        }),
        "The environment production is listed twice.",
      ],
      [
        fileOf({
          ...wanted,
          environments: [
            { name: "production", why: "It holds a token.", more: 1 },
          ],
        }),
        "The environment production holds a key this tool does not know: more.",
      ],
      [
        fileOf({ ...wanted, environments: ["production"] }),
        "Each environment has to be an object with a name and a reason.",
      ],
    ];
    for (const [text, why] of cases) {
      expect(readWanted(typeof text === "string" ? text : ""), why).toEqual({
        ok: false,
        why,
      });
    }
  });
});

// A stand-in for GitHub. Each path has a list of answers, used up one by
// one. The last one repeats. A missing path is a test's mistake.
type Answer = { status: number; body: unknown } | "no answer";

const closed = { protected_branches: false, custom_branch_policies: true };
const mainOnly = {
  total_count: 1,
  branch_policies: [{ id: 1, node_id: "x", name: "main", type: "branch" }],
};
const older = {
  tag_name: "site-" + "b".repeat(40),
  draft: false,
  immutable: false,
  published_at: "2026-12-04T10:00:00Z",
};
const newer = {
  tag_name: "site-" + "a".repeat(40),
  draft: false,
  immutable: true,
  published_at: "2026-12-05T10:00:00Z",
};
const lockedRelease = [newer, older];

function good(): Record<string, Answer[]> {
  const answers: Record<string, Answer[]> = {
    "/releases?per_page=100": [{ status: 200, body: lockedRelease }],
  };
  for (const { name } of wanted.environments) {
    answers[`/environments/${name}`] = [
      { status: 200, body: { name, deployment_branch_policy: closed } },
    ];
    answers[`/environments/${name}/deployment-branch-policies?per_page=100`] = [
      { status: 200, body: mainOnly },
    ];
  }
  return answers;
}

function standIn(answers: Record<string, Answer[]>, held: Wanted = wanted) {
  const asked: string[] = [];
  const waits: number[] = [];
  const said: string[] = [];
  const tries = new Map<string, number>();
  const ask: Ask = (path) => {
    asked.push(path);
    const list = answers[path];
    if (list === undefined) {
      return Promise.reject(new Error(`The test has no answer for ${path}`));
    }
    const at = tries.get(path) ?? 0;
    tries.set(path, at + 1);
    const answer = list[Math.min(at, list.length - 1)];
    if (answer === undefined || answer === "no answer") {
      return Promise.reject(new Error("The connection was reset."));
    }
    return Promise.resolve(answer);
  };
  return {
    asked,
    waits,
    said,
    run: () =>
      checkGuards({
        wanted: held,
        ask,
        wait: (seconds) => {
          waits.push(seconds);
          return Promise.resolve();
        },
        say: (line) => said.push(line),
      }),
  };
}

describe("when all is as it has to be", () => {
  test("the answer is 0, and each thing is asked once", async () => {
    const at = standIn(good());
    expect(await at.run()).toBe(0);
    expect(at.asked).toEqual([
      "/environments/production",
      "/environments/production/deployment-branch-policies?per_page=100",
      "/environments/zone-report",
      "/environments/zone-report/deployment-branch-policies?per_page=100",
      "/releases?per_page=100",
    ]);
    expect(at.waits).toEqual([]);
  });

  test("it says so in one line for each thing, and one at the end", async () => {
    const at = standIn(good());
    await at.run();
    expect(at.said).toEqual([
      "ok        production: only main may use it.",
      "ok        zone-report: only main may use it.",
      `ok        releases: the newest package, site-${"a".repeat(40)}, is locked.`,
      "",
      "Every environment in the file lets only main use it, and the newest package is locked.",
    ]);
  });

  test("the one branch is the file's own, and not always main", async () => {
    const trunk = { ...wanted, branch: "trunk" };
    // GitHub's rules still name main, and the file now says trunk.
    const stale = standIn(good(), trunk);
    expect(await stale.run()).toBe(1);
    expect(stale.said).toContain(
      "OPEN      production: these may use it: main. Only trunk should.",
    );

    const answers = good();
    for (const { name } of wanted.environments) {
      answers[`/environments/${name}/deployment-branch-policies?per_page=100`] =
        [
          {
            status: 200,
            body: {
              total_count: 1,
              branch_policies: [{ name: "trunk", type: "branch" }],
            },
          },
        ];
    }
    const moved = standIn(answers, trunk);
    expect(await moved.run()).toBe(0);
    expect(moved.said).toContain(
      "ok        production: only trunk may use it.",
    );
    expect(moved.said.at(-1)).toBe(
      "Every environment in the file lets only trunk use it, and the newest package is locked.",
    );
  });

  test("before any package is published, there is nothing to hold, and that is not a failure", async () => {
    for (const body of [
      [],
      [
        {
          tag_name: "v1.0.0",
          draft: false,
          immutable: false,
          published_at: "2026-12-06T10:00:00Z",
        },
      ],
    ]) {
      const answers = good();
      answers["/releases?per_page=100"] = [{ status: 200, body }];
      const at = standIn(answers);
      expect(await at.run()).toBe(0);
      expect(at.said).toContain(
        "none yet  releases: no package has been published, so there is no release to hold.",
      );
      // The last line does not say a package is locked when there is none.
      expect(at.said.at(-1)).toBe(
        "Every environment in the file lets only main use it, and no package has been published yet.",
      );
    }
  });

  test("a draft is not a published package, so the newest published one is the one held", async () => {
    const answers = good();
    answers["/releases?per_page=100"] = [
      {
        status: 200,
        body: [
          {
            tag_name: "site-" + "c".repeat(40),
            draft: true,
            immutable: false,
            published_at: null,
          },
          ...lockedRelease,
        ],
      },
    ];
    const at = standIn(answers);
    expect(await at.run()).toBe(0);
    expect(at.said).toContain(
      `ok        releases: the newest package, site-${"a".repeat(40)}, is locked.`,
    );
  });
});

describe("an environment that is not closed to all but main", () => {
  const withProduction = (environment: Answer, policies?: Answer) => {
    const answers = good();
    answers["/environments/production"] = [environment];
    if (policies !== undefined) {
      answers[
        "/environments/production/deployment-branch-policies?per_page=100"
      ] = [policies];
    }
    return standIn(answers);
  };
  const open = (policy: unknown): Answer => ({
    status: 200,
    body: { name: "production", deployment_branch_policy: policy },
  });

  test("it does not exist: GitHub would make it with no rule the first time a job names it", async () => {
    const at = withProduction({ status: 404, body: { message: "Not Found" } });
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      "MISSING   production: there is no such environment. GitHub makes one with no rule the first time a job names it, so make it by hand first, and let only main use it.",
    );
    // Its branch rules are not asked for. There are none.
    expect(at.asked).not.toContain(
      "/environments/production/deployment-branch-policies?per_page=100",
    );
    // The other environment and the releases are still checked.
    expect(at.said).toContain("ok        zone-report: only main may use it.");
    expect(at.asked).toContain("/releases?per_page=100");
  });

  test("it has no branch rule at all", async () => {
    const at = withProduction(open(null));
    expect(await at.run()).toBe(1);
    expect(at.said).toContain("OPEN      production: any branch may use it.");
  });

  test("it lets every protected branch use it", async () => {
    const at = withProduction(
      open({ protected_branches: true, custom_branch_policies: false }),
    );
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      "OPEN      production: every protected branch may use it, and not main alone.",
    );
  });

  test("it names main and something more", async () => {
    const at = withProduction(open(closed), {
      status: 200,
      body: {
        total_count: 3,
        branch_policies: [
          { name: "main", type: "branch" },
          { name: "release/*", type: "branch" },
          { name: "v*", type: "tag" },
        ],
      },
    });
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      "OPEN      production: these may use it: main, release/*, v* (a tag). Only main should.",
    );
  });

  test("it names another branch, and not main", async () => {
    const at = withProduction(open(closed), {
      status: 200,
      body: {
        total_count: 1,
        branch_policies: [{ name: "staging", type: "branch" }],
      },
    });
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      "OPEN      production: these may use it: staging. Only main should.",
    );
  });

  test("it names a tag called main, which is not the branch", async () => {
    const at = withProduction(open(closed), {
      status: 200,
      body: {
        total_count: 1,
        branch_policies: [{ name: "main", type: "tag" }],
      },
    });
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      "OPEN      production: these may use it: main (a tag). Only main should.",
    );
  });

  test("it names a pattern that main happens to match, which lets other branches in too", async () => {
    for (const name of ["ma*", "*", "main*", "**"]) {
      const at = withProduction(open(closed), {
        status: 200,
        body: { total_count: 1, branch_policies: [{ name, type: "branch" }] },
      });
      expect(await at.run(), name).toBe(1);
    }
  });

  test("it names nothing, so not even main may use it", async () => {
    const at = withProduction(open(closed), {
      status: 200,
      body: { total_count: 0, branch_policies: [] },
    });
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      "CLOSED    production: no branch may use it, not even main. A job that names it can't run.",
    );
  });

  test("the answer ends with what is wrong, and never with the line for all is well", async () => {
    const at = withProduction(open(null));
    await at.run();
    expect(at.said.at(-1)).toBe(
      "1 thing is not as it has to be. The lines above say which.",
    );
    expect(at.said.join("\n")).not.toContain("lets only main use it");
  });
});

describe("the newest package", () => {
  test("is not locked: its release can still be changed", async () => {
    const answers = good();
    answers["/releases?per_page=100"] = [
      {
        status: 200,
        body: [
          {
            tag_name: "site-" + "c".repeat(40),
            draft: false,
            immutable: false,
            published_at: "2026-12-06T10:00:00Z",
          },
          ...lockedRelease,
        ],
      },
    ];
    const at = standIn(answers);
    expect(await at.run()).toBe(1);
    expect(at.said).toContain(
      `UNLOCKED  releases: the newest package, site-${"c".repeat(40)}, can still be changed or deleted. Turn on "Enable release immutability" in the repo's settings.`,
    );
  });

  test("is the one published last, wherever GitHub puts it in the list", async () => {
    const answers = good();
    answers["/releases?per_page=100"] = [{ status: 200, body: [older, newer] }];
    const at = standIn(answers);
    expect(await at.run()).toBe(0);
    expect(at.said).toContain(
      `ok        releases: the newest package, site-${"a".repeat(40)}, is locked.`,
    );

    // The other way round: the locked one comes first, and was published first.
    const turned = good();
    turned["/releases?per_page=100"] = [
      {
        status: 200,
        body: [{ ...newer, published_at: "2026-12-03T10:00:00Z" }, older],
      },
    ];
    const then = standIn(turned);
    expect(await then.run()).toBe(1);
    expect(then.said.join("\n")).toContain(
      `UNLOCKED  releases: the newest package, site-${"b".repeat(40)},`,
    );
  });

  test("says nothing about being locked: that is not a yes", async () => {
    const answers = good();
    answers["/releases?per_page=100"] = [
      {
        status: 200,
        body: [
          {
            tag_name: "site-" + "c".repeat(40),
            draft: false,
            published_at: "2026-12-06T10:00:00Z",
          },
        ],
      },
    ];
    const at = standIn(answers);
    expect(await at.run()).toBe(1);
  });
});

describe("when GitHub gives no answer the check can use", () => {
  test("a question with no answer is asked three times, 2 and then 4 seconds apart, and then the answer is 2", async () => {
    const answers = good();
    answers["/environments/production"] = ["no answer"];
    const at = standIn(answers);
    expect(await at.run()).toBe(2);
    expect(
      at.asked.filter((path) => path === "/environments/production"),
    ).toHaveLength(3);
    expect(at.waits).toEqual([2, 4]);
    expect(at.said).toContain(
      "UNKNOWN   production: GitHub gave no answer the check could use. The connection was reset.",
    );
  });

  test("a server in trouble, or one that asks for patience, is asked again", async () => {
    for (const status of [500, 502, 503, 429]) {
      const answers = good();
      answers["/environments/production"] = [
        { status, body: {} },
        {
          status: 200,
          body: { name: "production", deployment_branch_policy: closed },
        },
      ];
      const at = standIn(answers);
      expect(await at.run(), String(status)).toBe(0);
      expect(at.waits).toEqual([2]);
    }
  });

  test("a refusal is not asked again, and is never counted as fine", async () => {
    for (const status of [401, 403]) {
      const answers = good();
      answers[
        "/environments/zone-report/deployment-branch-policies?per_page=100"
      ] = [{ status, body: { message: "Resource not accessible" } }];
      const at = standIn(answers);
      expect(await at.run(), String(status)).toBe(2);
      expect(at.waits).toEqual([]);
      expect(at.said).toContain(
        `UNKNOWN   zone-report: GitHub gave no answer the check could use. It answered with the status ${String(status)}.`,
      );
    }
  });

  test("an answer in some other shape is not counted as fine", async () => {
    const shapes: [string, unknown][] = [
      ["/environments/production", "a string"],
      ["/environments/production", { name: "production" }],
      ["/environments/production", { deployment_branch_policy: "closed" }],
      [
        "/environments/production",
        { deployment_branch_policy: { custom_branch_policies: "yes" } },
      ],
      [
        "/environments/production/deployment-branch-policies?per_page=100",
        { branch_policies: "main" },
      ],
      [
        "/environments/production/deployment-branch-policies?per_page=100",
        { total_count: 1 },
      ],
      [
        "/environments/production",
        {
          deployment_branch_policy: {
            protected_branches: "yes",
            custom_branch_policies: false,
          },
        },
      ],
      [
        "/environments/production",
        {
          deployment_branch_policy: {
            protected_branches: false,
            custom_branch_policies: "yes",
          },
        },
      ],
      [
        "/environments/production",
        {
          deployment_branch_policy: {
            protected_branches: false,
            custom_branch_policies: false,
          },
        },
      ],
      [
        "/environments/production",
        {
          deployment_branch_policy: {
            protected_branches: true,
            custom_branch_policies: true,
          },
        },
      ],
      [
        "/environments/production/deployment-branch-policies?per_page=100",
        { total_count: 1, branch_policies: [{ name: 5 }] },
      ],
      [
        "/environments/production/deployment-branch-policies?per_page=100",
        { total_count: 1, branch_policies: [{ name: "main" }] },
      ],
      [
        "/environments/production/deployment-branch-policies?per_page=100",
        { total_count: 1, branch_policies: [{ name: "main", type: "other" }] },
      ],
      ["/releases?per_page=100", { message: "nope" }],
      ["/releases?per_page=100", [{ draft: false }]],
      [
        "/releases?per_page=100",
        [{ tag_name: newer.tag_name, draft: false, immutable: true }],
      ],
      ["/releases?per_page=100", [{ ...newer, published_at: null }]],
      ["/releases?per_page=100", [{ ...newer, published_at: "yesterday" }]],
      [
        "/releases?per_page=100",
        [newer, { ...older, published_at: "2026-12-04 10:00" }],
      ],
    ];
    for (const [path, body] of shapes) {
      const answers = good();
      answers[path] = [{ status: 200, body }];
      const at = standIn(answers);
      expect(await at.run(), `${path} ${JSON.stringify(body)}`).toBe(2);
      expect(at.said.join("\n")).toContain("UNKNOWN");
    }
  });

  test("an answer whose status is not 200 is not read, though its body is in shape", async () => {
    for (const path of [
      "/environments/production",
      "/environments/production/deployment-branch-policies?per_page=100",
      "/releases?per_page=100",
    ]) {
      for (const status of [202, 301, 403]) {
        const answers = good();
        const body = good()[path]?.[0];
        if (body === undefined || body === "no answer") {
          throw new Error("The test has no good answer to start from.");
        }
        answers[path] = [{ status, body: body.body }];
        const at = standIn(answers);
        expect(await at.run(), `${path} ${String(status)}`).toBe(2);
        expect(at.said.join("\n"), `${path} ${String(status)}`).toContain(
          `GitHub gave no answer the check could use. It answered with the status ${String(status)}.`,
        );
      }
    }
  });

  test("more branch rules than one page holds are not counted as fine", async () => {
    const answers = good();
    answers[
      "/environments/production/deployment-branch-policies?per_page=100"
    ] = [
      {
        status: 200,
        body: {
          total_count: 101,
          branch_policies: [{ name: "main", type: "branch" }],
        },
      },
    ];
    const at = standIn(answers);
    expect(await at.run()).toBe(2);
  });

  test("a real problem and an unknown together give 1: the problem is the news", async () => {
    const answers = good();
    answers["/environments/production"] = [
      {
        status: 200,
        body: { name: "production", deployment_branch_policy: null },
      },
    ];
    answers["/releases?per_page=100"] = ["no answer"];
    const at = standIn(answers);
    expect(await at.run()).toBe(1);
    expect(at.said.at(-1)).toBe(
      "1 thing is not as it has to be, and 1 could not be asked. The lines above say which.",
    );
  });

  test("the last line counts what is wrong and what could not be asked, each in the right number", async () => {
    const open = {
      status: 200,
      body: { name: "x", deployment_branch_policy: null },
    };
    const two = good();
    two["/environments/production"] = [open];
    two["/environments/zone-report"] = [open];
    const both = standIn(two);
    expect(await both.run()).toBe(1);
    expect(both.said.at(-1)).toBe(
      "2 things are not as they have to be. The lines above say which.",
    );

    const silent = good();
    silent["/environments/production"] = ["no answer"];
    silent["/releases?per_page=100"] = ["no answer"];
    const neither = standIn(silent);
    expect(await neither.run()).toBe(2);
    expect(neither.said.at(-1)).toBe(
      "2 things could not be asked. The lines above say which.",
    );
  });

  test("with nothing wrong but one thing unknown, it does not say all is well", async () => {
    const answers = good();
    answers["/releases?per_page=100"] = ["no answer"];
    const at = standIn(answers);
    expect(await at.run()).toBe(2);
    expect(at.said.at(-1)).toBe(
      "1 thing could not be asked. The lines above say which.",
    );
  });
});

describe("what reaches the log", () => {
  test("a name GitHub sends is printed without line breaks or control characters", async () => {
    const answers = good();
    answers[
      "/environments/production/deployment-branch-policies?per_page=100"
    ] = [
      {
        status: 200,
        body: {
          total_count: 1,
          branch_policies: [
            {
              name: `evil\n::error::fake\r${String.fromCharCode(27)}[31m`,
              type: "branch",
            },
          ],
        },
      },
    ];
    const at = standIn(answers);
    expect(await at.run()).toBe(1);
    const escape = String.fromCharCode(27);
    expect(at.said.join("|")).toContain("these may use it: evil ::error::fake");
    for (const line of at.said) {
      expect(line.includes("\n")).toBe(false);
      expect(line.includes("\r")).toBe(false);
      expect(line.includes(escape)).toBe(false);
      expect(line.startsWith("::")).toBe(false);
    }
  });

  test("a package's name, and the reason a question failed, are printed on one line too", async () => {
    const answers = good();
    answers["/releases?per_page=100"] = [
      {
        status: 200,
        body: [{ ...newer, tag_name: "site-x\n::error::made up" }],
      },
    ];
    const named = standIn(answers);
    expect(await named.run()).toBe(0);
    expect(named.said.join("|")).toContain(
      "the newest package, site-x ::error::made up, is locked.",
    );
    for (const line of named.said) {
      expect(line.includes("\n")).toBe(false);
    }

    const said: string[] = [];
    const code = await checkGuards({
      wanted,
      ask: () => Promise.reject(new Error("It broke.\n::error::made up")),
      wait: () => Promise.resolve(),
      say: (line) => said.push(line),
    });
    expect(code).toBe(2);
    expect(said.join("|")).toContain("It broke. ::error::made up");
    for (const line of said) {
      expect(line.includes("\n")).toBe(false);
    }
  });
});
