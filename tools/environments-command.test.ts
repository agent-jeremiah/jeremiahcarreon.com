import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  runEnvironmentsCommand,
  type CommandInput,
} from "./environments-command.ts";

const API = "https://api.github.com/repos/jeremiahcarreon/jeremiahcarreon.com";
const FILE = join(
  import.meta.dirname,
  "..",
  "infra",
  "github",
  "environments.json",
);
const TOKEN = "ghs_madeUpTokenForATest0123456789";

const wanted = {
  branch: "main",
  environments: [{ name: "production", why: "It holds a token." }],
};
const closed = { protected_branches: false, custom_branch_policies: true };

/** GitHub's answers when all is as it has to be, by address. */
function good(): Record<string, { status: number; body: string }> {
  return {
    [`${API}/environments/production`]: {
      status: 200,
      body: JSON.stringify({
        name: "production",
        deployment_branch_policy: closed,
      }),
    },
    [`${API}/environments/production/deployment-branch-policies?per_page=100`]:
      {
        status: 200,
        body: JSON.stringify({
          total_count: 1,
          branch_policies: [{ name: "main", type: "branch" }],
        }),
      },
    [`${API}/releases?per_page=100`]: { status: 200, body: "[]" },
  };
}

interface Request {
  url: string;
  headers: Record<string, string>;
  redirect: string | undefined;
  hasLimit: boolean;
}

function standIn(
  answers: Record<string, { status: number; body: string }>,
  change: Partial<CommandInput> = {},
  /** With a token, GitHub answers this status instead. */
  refuseToken?: number,
) {
  const requests: Request[] = [];
  const said: string[] = [];
  const fetchIt = ((url: string, init?: RequestInit) => {
    const headers = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(
        ([name, value]) => [name.toLowerCase(), value],
      ),
    );
    requests.push({
      url,
      headers,
      redirect: init?.redirect,
      hasLimit: init?.signal instanceof AbortSignal,
    });
    if (refuseToken !== undefined && "authorization" in headers) {
      return Promise.resolve(
        new Response(`{"message":"Bad credentials for ${TOKEN}"}`, {
          status: refuseToken,
        }),
      );
    }
    const answer = answers[url];
    if (answer === undefined) {
      return Promise.reject(new TypeError("fetch failed"));
    }
    return Promise.resolve(
      new Response(answer.body, { status: answer.status }),
    );
  }) as typeof fetch;
  const input: CommandInput = {
    args: [],
    env: {},
    readFile: (path) => (path === FILE ? JSON.stringify(wanted) : undefined),
    fetchIt,
    wait: () => Promise.resolve(),
    say: (line) => said.push(line),
    ...change,
  };
  return { requests, said, run: () => runEnvironmentsCommand(input) };
}

describe("the command", () => {
  test("reads the file in infra/github, asks GitHub about this repo, and gives 0 when all is well", async () => {
    const at = standIn(good());
    expect(await at.run()).toBe(0);
    expect(at.requests.map((request) => request.url)).toEqual([
      `${API}/environments/production`,
      `${API}/environments/production/deployment-branch-policies?per_page=100`,
      `${API}/releases?per_page=100`,
    ]);
    expect(at.said).toContain("ok        production: only main may use it.");
  });

  test("gives 1 when an environment is open, and says which", async () => {
    const answers = good();
    answers[`${API}/environments/production`] = {
      status: 200,
      body: JSON.stringify({
        name: "production",
        deployment_branch_policy: null,
      }),
    };
    const at = standIn(answers);
    expect(await at.run()).toBe(1);
    expect(at.said).toContain("OPEN      production: any branch may use it.");
  });

  test("gives 2 when GitHub can't be reached, after three tries for the first question", async () => {
    const at = standIn({});
    expect(await at.run()).toBe(2);
    expect(
      at.requests.filter((r) => r.url === `${API}/environments/production`),
    ).toHaveLength(3);
    expect(at.said.join("\n")).toContain("UNKNOWN   production");
  });

  test("takes no arguments: with one it says how to run it, and asks nothing", async () => {
    const at = standIn(good(), { args: ["report"] });
    expect(await at.run()).toBe(2);
    expect(at.requests).toEqual([]);
    expect(at.said).toEqual([
      "Run it with no arguments, like: node tools/check-environments.ts",
    ]);
  });

  test("with no file to read, or one that is not in shape, it says so and asks nothing", async () => {
    const missing = standIn(good(), { readFile: () => undefined });
    expect(await missing.run()).toBe(2);
    expect(missing.requests).toEqual([]);
    expect(missing.said).toEqual([
      "infra/github/environments.json can't be read: The file is not there, or it can't be opened.",
    ]);
    const bad = standIn(good(), {
      readFile: () => JSON.stringify({ ...wanted, environments: [] }),
    });
    expect(await bad.run()).toBe(2);
    expect(bad.requests).toEqual([]);
    expect(bad.said).toEqual([
      "infra/github/environments.json can't be read: The list of environments is empty.",
    ]);
  });
});

describe("each request", () => {
  test("goes to GitHub's API over https, asks for JSON, follows no redirect, and has a time limit", async () => {
    const at = standIn(good());
    await at.run();
    expect(at.requests.length).toBeGreaterThan(0);
    for (const request of at.requests) {
      expect(request.url.startsWith(`${API}/`)).toBe(true);
      expect(request.headers.accept).toBe("application/vnd.github+json");
      expect(request.headers["x-github-api-version"]).toBe("2022-11-28");
      expect(request.redirect).toBe("manual");
      expect(request.hasLimit).toBe(true);
    }
  });

  test("carries no token when the job holds none", async () => {
    const at = standIn(good());
    await at.run();
    expect(at.requests).toHaveLength(3);
    for (const request of at.requests) {
      expect(Object.keys(request.headers)).not.toContain("authorization");
    }
    const empty = standIn(good(), { env: { GITHUB_TOKEN: "" } });
    await empty.run();
    expect(empty.requests).toHaveLength(3);
    for (const request of empty.requests) {
      expect(Object.keys(request.headers)).not.toContain("authorization");
    }
  });

  test("carries the token in one header when the job holds one, and nowhere else", async () => {
    const at = standIn(good(), { env: { GITHUB_TOKEN: TOKEN } });
    expect(await at.run()).toBe(0);
    for (const request of at.requests) {
      expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(request.url).not.toContain(TOKEN);
    }
  });

  test("a redirect is not followed, and is not counted as fine", async () => {
    const answers = good();
    answers[`${API}/environments/production`] = { status: 302, body: "" };
    const at = standIn(answers);
    expect(await at.run()).toBe(2);
    expect(at.requests.every((request) => request.url.startsWith(API))).toBe(
      true,
    );
  });

  test("an answer that is not JSON is not counted as fine", async () => {
    const answers = good();
    answers[`${API}/releases?per_page=100`] = { status: 200, body: "<html>" };
    const at = standIn(answers);
    expect(await at.run()).toBe(2);
    expect(at.said.join("\n")).toContain("UNKNOWN   releases");
  });
});

describe("when GitHub tells the job's token no, or that there is no such thing", () => {
  test("the same question is asked once more with no token, because the answers are public", async () => {
    for (const status of [401, 403, 404]) {
      const at = standIn(good(), { env: { GITHUB_TOKEN: TOKEN } }, status);
      expect(await at.run(), String(status)).toBe(0);
      const first = at.requests.filter(
        (request) => request.url === `${API}/environments/production`,
      );
      expect(first).toHaveLength(2);
      expect(first[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(Object.keys(first[1]?.headers ?? {})).not.toContain(
        "authorization",
      );
      // With no token GitHub allows few questions an hour, so the log says so.
      expect(at.said.at(-1), String(status)).toBe(
        "3 questions were asked a second time with no token, because GitHub told this job's token no or not found.",
      );
    }
  });

  test("the token never reaches the log, though GitHub's answer repeats it", async () => {
    const at = standIn({}, { env: { GITHUB_TOKEN: TOKEN } }, 403);
    expect(await at.run()).toBe(2);
    expect(at.said.join("\n")).not.toContain(TOKEN);
    expect(at.said.join("\n")).toContain("UNKNOWN");
  });

  test("an environment is called missing when GitHub says so with no token too", async () => {
    const answers = good();
    answers[`${API}/environments/production`] = {
      status: 404,
      body: JSON.stringify({ message: "Not Found" }),
    };
    const at = standIn(answers, { env: { GITHUB_TOKEN: TOKEN } });
    expect(await at.run()).toBe(1);
    const first = at.requests.filter(
      (request) => request.url === `${API}/environments/production`,
    );
    expect(first).toHaveLength(2);
    expect(first[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(Object.keys(first[1]?.headers ?? {})).not.toContain("authorization");
    expect(at.said.join("\n")).toContain("MISSING   production");
    expect(at.said.at(-1)).toBe(
      "1 question was asked a second time with no token, because GitHub told this job's token no or not found.",
    );
  });

  test("an answer the token gets is used as it is, and not asked for again", async () => {
    const at = standIn(good(), { env: { GITHUB_TOKEN: TOKEN } });
    expect(await at.run()).toBe(0);
    expect(at.requests).toHaveLength(3);
    expect(at.said.join("\n")).not.toContain("a second time");
  });

  test("with no token at all, a no is not asked again", async () => {
    for (const [status, code] of [
      [403, 2],
      [404, 1],
    ] as const) {
      const answers = good();
      answers[`${API}/environments/production`] = { status, body: "{}" };
      const at = standIn(answers);
      expect(await at.run(), String(status)).toBe(code);
      expect(
        at.requests.filter((r) => r.url === `${API}/environments/production`),
        String(status),
      ).toHaveLength(1);
    }
  });
});

describe("a token that is not in the form of one", () => {
  test("is not sent, and the log says so without printing it", async () => {
    for (const token of [`${TOKEN}\n`, `ghs_made up`, `ghs_made\tup`]) {
      const at = standIn(good(), { env: { GITHUB_TOKEN: token } });
      expect(await at.run(), JSON.stringify(token)).toBe(0);
      expect(at.requests).toHaveLength(3);
      for (const request of at.requests) {
        expect(Object.keys(request.headers)).not.toContain("authorization");
      }
      expect(at.said[0]).toBe(
        "The token this job holds is not in the form of one, so no question carried it.",
      );
      expect(at.said.join("\n")).not.toContain("ghs_");
    }
  });
});

describe("when no answer comes", () => {
  const failing = (error: Error, env: CommandInput["env"] = {}) =>
    standIn(good(), {
      env,
      fetchIt: (() => Promise.reject(error)) as unknown as typeof fetch,
    });

  test("after the time limit, the log says how long it waited", async () => {
    const at = failing(new DOMException("It took too long.", "TimeoutError"));
    expect(await at.run()).toBe(2);
    expect(at.said).toContain(
      "UNKNOWN   production: GitHub gave no answer the check could use. No answer came in 20 seconds.",
    );
  });

  test("for another reason, the log gives the reason under the words fetch failed", async () => {
    const at = failing(
      new TypeError("fetch failed", {
        cause: new AggregateError(
          [new Error("getaddrinfo ENOTFOUND api.github.com")],
          "",
        ),
      }),
    );
    expect(await at.run()).toBe(2);
    expect(at.said).toContain(
      "UNKNOWN   production: GitHub gave no answer the check could use. No answer came: getaddrinfo ENOTFOUND api.github.com",
    );

    const bare = failing(new TypeError("fetch failed"));
    expect(await bare.run()).toBe(2);
    expect(bare.said).toContain(
      "UNKNOWN   production: GitHub gave no answer the check could use. No answer came: fetch failed",
    );
  });

  test("a reason that repeats the token does not bring it into the log", async () => {
    const at = failing(
      new TypeError("fetch failed", {
        cause: new Error(`Bearer ${TOKEN} is an invalid header value.`),
      }),
      { GITHUB_TOKEN: TOKEN },
    );
    expect(await at.run()).toBe(2);
    expect(at.said.join("\n")).not.toContain(TOKEN);
    expect(at.said.join("\n")).toContain(
      "No answer came: Bearer [the token] is an invalid header value.",
    );
  });
});

describe("what reaches the job's log", () => {
  const withRule = (name: string) => {
    const answers = good();
    answers[
      `${API}/environments/production/deployment-branch-policies?per_page=100`
    ] = {
      status: 200,
      body: JSON.stringify({
        total_count: 1,
        branch_policies: [{ name, type: "branch" }],
      }),
    };
    return standIn(answers);
  };

  test("a name from GitHub can't give GitHub's runner an order", async () => {
    // The runner reads "##[name]" anywhere in a line as an order to itself.
    const unseen = String.fromCharCode(0x200b);
    for (const name of [
      "##[error]made up",
      `##${unseen}[add-mask]main`,
      "###[[stop-commands]x",
    ]) {
      const at = withRule(name);
      expect(await at.run(), name).toBe(1);
      expect(at.said.join("\n"), name).toContain(
        "OPEN      production: these may use it:",
      );
      for (const line of at.said) {
        expect(line.includes("##["), name).toBe(false);
      }
    }
  });

  test("an email address in a name from GitHub is not printed", async () => {
    const at = withRule("release/someone@example.com");
    expect(await at.run()).toBe(1);
    expect(at.said.join("\n")).toContain(
      "OPEN      production: these may use it:",
    );
    expect(at.said.join("\n")).not.toContain("example.com");
  });
});

describe("the real file", () => {
  test("is in shape, and the command reads it", async () => {
    const at = standIn(good(), {
      readFile: (path) => {
        try {
          return readFileSync(path, "utf8");
        } catch {
          return undefined;
        }
      },
    });
    await at.run();
    expect(at.said.join("\n")).not.toContain("can't be read");
    expect(at.requests.map((request) => request.url)).toContain(
      `${API}/environments/production`,
    );
  });
});

describe("the command file", () => {
  test("hands on its arguments and its exit code, and prints to standard output", () => {
    // With an argument it asks nothing, so this test uses no network.
    const result = spawnSync(
      process.execPath,
      [join(import.meta.dirname, "check-environments.ts"), "report"],
      { encoding: "utf8", env: { PATH: process.env.PATH } },
    );
    expect(result.status).toBe(2);
    expect(result.stdout).toBe(
      "Run it with no arguments, like: node tools/check-environments.ts\n",
    );
    expect(result.stderr).toBe("");
  });
});
