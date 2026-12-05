import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parse } from "yaml";
import { checkSigningKey, type Get } from "./signing-key.ts";

// CI asks GitHub, on every pull request, whether the key in
// data/signing-key.pub is a signing key on the owner's account.
//
// A pull request that swapped the statement, its signature, and the key
// file all together would pass every other test of the proof. It can't
// pass this one, because only the owner can add a key to his account.
//
// The check passes only on a clear yes. These tests say what counts as a
// yes, what counts as a no, and what happens when GitHub can't be reached.
//
// No test here uses the network. GitHub's answers are scripted.

const address =
  "https://api.github.com/users/jeremiahcarreon/ssh_signing_keys?per_page=100";

// A throwaway key and the fingerprint ssh-keygen printed for it. Its
// private half was deleted.
const knownKey =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKiCbj6PPQEMwzsOEwTNHpfW8fDFQnGgTNqHibvZ+IbV a throwaway key for tests";
const knownFingerprint = "SHA256:r1TUa1EVs+12Gm6K1IaSOZXx3RDcEBjvCmumbl+20oA";
const [type = "", blob = ""] = knownKey.split(" ");
// GitHub lists a key with no comment.
const bare = `${type} ${blob}`;
// The same kind of key with other contents.
const otherKey = `${type} ${blob.slice(0, -4)}AAAA`;

/** A key's fingerprint, worked out here and not by the code under test. */
function fingerprint(key: string): string {
  const contents = Buffer.from(key.split(" ")[1] ?? "", "base64");
  const hash = createHash("sha256").update(contents).digest("base64");
  return `SHA256:${hash.replace(/=+$/, "")}`;
}

const yes = (key: string) => [
  "GitHub lists the key in data/signing-key.pub as a signing key for jeremiahcarreon.",
  `Its fingerprint: ${fingerprint(key)}`,
];
const no = (key: string) => [
  "GitHub does not list this key as a signing key for the account.",
  `The key is the one in data/signing-key.pub. Its fingerprint: ${fingerprint(key)}`,
  "The account is https://github.com/jeremiahcarreon.",
];
const unclear = (...tries: string[]) => [
  "Could not find out whether GitHub lists the key.",
  ...tries.map((reason, index) => `Try ${String(index + 1)}: ${reason}`),
  "This check passes only on a clear yes from GitHub. Run it again.",
];

type Answer = { status: number; body: string } | Error;

/** A scripted GitHub. It gives its answers in order and notes what was asked. */
function scripted(...answers: Answer[]) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const waits: number[] = [];
  const get: Get = (url, headers) => {
    calls.push({ url, headers });
    const answer =
      answers[calls.length - 1] ?? new Error("The test has no more answers.");
    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(answer);
  };
  const wait = (milliseconds: number) => {
    waits.push(milliseconds);
    return Promise.resolve();
  };
  return { calls, waits, get, wait };
}

/** GitHub's answer for an account that has these signing keys. */
const listing = (...keys: string[]): Answer => ({
  status: 200,
  body: JSON.stringify(
    keys.map((key, index) => ({
      id: index + 1,
      key,
      title: `key ${String(index + 1)}`,
      created_at: "2026-12-01T00:00:00Z",
    })),
  ),
});

const status = (code: number): Answer => ({
  status: code,
  body: JSON.stringify({ message: "An answer that is not a list." }),
});

const noAnswer = () => new Error("getaddrinfo ENOTFOUND api.github.com");

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "signing-key-test-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** A folder laid out like the repo. `keyFile` is the text of data/signing-key.pub. */
function repoWith(
  keyFile: string | undefined,
  others: Record<string, string> = {},
): string {
  const root = mkdtempSync(join(folder, "repo-"));
  const files = { ...others };
  if (keyFile !== undefined) files["data/signing-key.pub"] = keyFile;
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const run = (
  github: ReturnType<typeof scripted>,
  options: { root?: string; token?: string } = {},
) =>
  checkSigningKey({
    root: options.root ?? repoWith(`${knownKey}\n`),
    token: options.token,
    get: github.get,
    wait: github.wait,
  });

describe("a clear yes", () => {
  test("the key in data/signing-key.pub is on GitHub's list: the check passes", async () => {
    const github = scripted(listing(bare));
    expect(await run(github)).toEqual({ exitCode: 0, lines: yes(knownKey) });
    expect(github.calls.length).toBe(1);
    expect(github.waits).toEqual([]);
  });

  test("the fingerprint it prints is the one ssh-keygen printed for this key", async () => {
    const result = await run(scripted(listing(bare)));
    expect(result.lines).toContain(`Its fingerprint: ${knownFingerprint}`);
  });

  test("the key is found among other keys", async () => {
    const github = scripted(listing(otherKey, bare));
    expect(await run(github)).toEqual({ exitCode: 0, lines: yes(knownKey) });
  });

  test("it asks GitHub's public API about the owner's account, once, and asks nothing else", async () => {
    const github = scripted(listing(bare));
    await run(github);
    expect(github.calls.map((call) => call.url)).toEqual([address]);
  });

  test("it reads the key from data/signing-key.pub and from nowhere else", async () => {
    // The listed key is in three other places. The file that counts holds
    // a key that is not listed.
    const root = repoWith(`${otherKey}\n`, {
      "signing-key.pub": `${knownKey}\n`,
      "site/public/signing-key.pub": `${knownKey}\n`,
      "data/signing-key.pub.old": `${knownKey}\n`,
    });
    const github = scripted(listing(bare));
    expect(await run(github, { root })).toEqual({
      exitCode: 1,
      lines: no(otherKey),
    });
  });
});

describe("a clear no", () => {
  test("a key that is not on GitHub's list fails, and GitHub is not asked again", async () => {
    const github = scripted(listing(otherKey), listing(bare));
    expect(await run(github)).toEqual({ exitCode: 1, lines: no(knownKey) });
    expect(github.calls.length).toBe(1);
    expect(github.waits).toEqual([]);
  });

  test("an account with no signing keys at all fails", async () => {
    const github = scripted(listing());
    expect(await run(github)).toEqual({ exitCode: 1, lines: no(knownKey) });
    expect(github.calls.length).toBe(1);
  });
});

describe("when GitHub can't be reached", () => {
  test("no answer, three times, fails. It does not pass, and it does not ask a fourth time", async () => {
    const github = scripted(noAnswer(), noAnswer(), noAnswer(), listing(bare));
    expect(await run(github)).toEqual({
      exitCode: 2,
      lines: unclear(
        "no answer. getaddrinfo ENOTFOUND api.github.com",
        "no answer. getaddrinfo ENOTFOUND api.github.com",
        "no answer. getaddrinfo ENOTFOUND api.github.com",
      ),
    });
    expect(github.calls.length).toBe(3);
  });

  test("it waits 2 seconds and then 4 between tries, and not after the last", async () => {
    const github = scripted(noAnswer(), noAnswer(), noAnswer());
    await run(github);
    expect(github.calls.length).toBe(3);
    expect(github.waits).toEqual([2000, 4000]);
  });

  test("every try asks the same address", async () => {
    const github = scripted(noAnswer(), status(503), noAnswer());
    await run(github);
    expect(github.calls.map((call) => call.url)).toEqual([
      address,
      address,
      address,
    ]);
  });

  test.each([301, 401, 403, 404, 429, 500, 502, 503])(
    "an answer with status %i is not a yes: three of them fail",
    async (code) => {
      const github = scripted(status(code), status(code), status(code));
      const reason = `GitHub answered ${String(code)}.`;
      expect(await run(github)).toEqual({
        exitCode: 2,
        lines: unclear(reason, reason, reason),
      });
      expect(github.calls.length).toBe(3);
    },
  );

  test.each([
    ["text that is not JSON", "<html>Sorry</html>"],
    ["JSON that is not a list", JSON.stringify({ message: "Not Found" })],
    ["a list of things that are not keys", JSON.stringify([{ id: 1 }])],
    ["a key that is not text", JSON.stringify([{ id: 1, key: 7 }])],
    ["a list of bare texts", JSON.stringify([bare])],
    [
      "one good key and one broken entry",
      JSON.stringify([{ id: 1, key: bare }, { id: 2 }]),
    ],
  ])(
    "a 200 answer with %s is not a yes: three of them fail",
    async (_label, body) => {
      const answer = { status: 200, body };
      const github = scripted(answer, answer, answer);
      const reason = "GitHub's answer was not a list of keys.";
      expect(await run(github)).toEqual({
        exitCode: 2,
        lines: unclear(reason, reason, reason),
      });
      expect(github.calls.length).toBe(3);
    },
  );

  test("each try's own reason is reported", async () => {
    const github = scripted(new Error("socket hang up"), status(503), {
      status: 200,
      body: "<html>Sorry</html>",
    });
    expect(await run(github)).toEqual({
      exitCode: 2,
      lines: unclear(
        "no answer. socket hang up",
        "GitHub answered 503.",
        "GitHub's answer was not a list of keys.",
      ),
    });
  });

  test("one failed try and then a yes passes", async () => {
    const github = scripted(noAnswer(), listing(bare));
    expect(await run(github)).toEqual({ exitCode: 0, lines: yes(knownKey) });
    expect(github.calls.length).toBe(2);
    expect(github.waits).toEqual([2000]);
  });

  test("two failed tries and then a yes passes", async () => {
    const github = scripted(status(502), noAnswer(), listing(bare));
    expect(await run(github)).toEqual({ exitCode: 0, lines: yes(knownKey) });
    expect(github.calls.length).toBe(3);
    expect(github.waits).toEqual([2000, 4000]);
  });

  test("a failed try and then a clear no fails as a no", async () => {
    const github = scripted(status(503), listing(otherKey), listing(bare));
    expect(await run(github)).toEqual({ exitCode: 1, lines: no(knownKey) });
    expect(github.calls.length).toBe(2);
  });
});

describe("a full page of keys", () => {
  // The check reads one page of 100. An account with a full page may have
  // more keys than it saw.
  const hundred = Array.from(
    { length: 100 },
    (_, index) =>
      `${type} ${blob.slice(0, -4)}${String(index).padStart(4, "A")}`,
  );

  test("100 keys without this one is not a clear no. It fails, and says why", async () => {
    const github = scripted(listing(...hundred), listing(bare));
    expect(new Set(hundred).size).toBe(100);
    expect(hundred).not.toContain(bare);
    expect(await run(github)).toEqual({
      exitCode: 2,
      lines: [
        "Could not find out whether GitHub lists the key.",
        "GitHub sent 100 keys, which is a full page, and this key is not among them. There may be more, and this check reads one page.",
        "This check passes only on a clear yes from GitHub.",
      ],
    });
    expect(github.calls.length).toBe(1);
  });

  test("100 keys with this one among them passes", async () => {
    const github = scripted(listing(...hundred.slice(0, 99), bare));
    expect(await run(github)).toEqual({ exitCode: 0, lines: yes(knownKey) });
  });

  test("99 keys without this one is a clear no", async () => {
    const github = scripted(listing(...hundred.slice(0, 99)));
    expect(await run(github)).toEqual({ exitCode: 1, lines: no(knownKey) });
  });
});

describe("the token", () => {
  test("a token is sent with the request, so GitHub allows more calls an hour", async () => {
    const github = scripted(listing(bare));
    const result = await run(github, { token: "a-token-for-tests" });
    expect(result.exitCode).toBe(0);
    expect(github.calls.map((call) => call.headers)).toEqual([
      {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: "Bearer a-token-for-tests",
      },
    ]);
  });

  test.each([
    ["no token", undefined],
    ["an empty token", ""],
  ])(
    "with %s, none is sent, and the check works the same",
    async (_label, token) => {
      const github = scripted(listing(bare));
      const result = await checkSigningKey({
        root: repoWith(`${knownKey}\n`),
        token,
        get: github.get,
        wait: github.wait,
      });
      expect(result).toEqual({ exitCode: 0, lines: yes(knownKey) });
      expect(github.calls.map((call) => call.headers)).toEqual([
        {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      ]);
    },
  );
});

describe("a key file that can't be checked", () => {
  test("no key file: it fails, and GitHub is not asked", async () => {
    const github = scripted(listing(bare));
    expect(await run(github, { root: repoWith(undefined) })).toEqual({
      exitCode: 2,
      lines: ["data/signing-key.pub is missing."],
    });
    expect(github.calls.length).toBe(0);
  });

  test.each([
    ["an empty file", ""],
    ["two keys", `${knownKey}\n${otherKey}\n`],
    ["text that is not a key", "not a key\n"],
    ["a private key's first line", "-----BEGIN OPENSSH PRIVATE KEY-----\n"],
  ])("%s: it fails, and GitHub is not asked", async (_label, keyFile) => {
    const github = scripted(listing(bare));
    expect(await run(github, { root: repoWith(keyFile) })).toEqual({
      exitCode: 2,
      lines: ["data/signing-key.pub does not hold one public key."],
    });
    expect(github.calls.length).toBe(0);
  });
});

// The check only guards anything if CI runs it. These tests read the real
// workflow file.
describe("the CI workflow", () => {
  type Json = Record<string, unknown>;
  const isRecord = (value: unknown): value is Json =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  const workflow = (): Json => {
    const parsed: unknown = parse(
      readFileSync(
        join(import.meta.dirname, "..", ".github", "workflows", "ci.yml"),
        "utf8",
      ),
    );
    return isRecord(parsed) ? parsed : {};
  };
  const job = (): Json => {
    const { jobs } = workflow();
    const ci = isRecord(jobs) ? jobs.ci : undefined;
    return isRecord(ci) ? ci : {};
  };
  const checkSteps = (): Json[] => {
    const { steps } = job();
    return (Array.isArray(steps) ? steps : [])
      .filter(isRecord)
      .filter((step) => step.run === "node tools/check-signing-key.ts");
  };

  // This one passes today. It pins what is already true.
  test("runs on every pull request, with no filter on branches or paths", () => {
    const { on } = workflow();
    expect(isRecord(on) ? Object.keys(on) : []).toContain("pull_request");
    expect(isRecord(on) ? on.pull_request : "missing").toBeNull();
  });

  test("the job that the rules on main require has one step that runs the check", () => {
    expect(job().name).toBe("CI");
    expect(checkSteps().map((step) => step.run)).toEqual([
      "node tools/check-signing-key.ts",
    ]);
  });

  test("the step can't be skipped, and it can't fail quietly", () => {
    const [step] = checkSteps();
    expect(step, "the step that runs the check").toBeDefined();
    // A name, the command, and at most the job's own read-only token. No
    // condition, and no leave to carry on after a failure.
    const extra = Object.keys(step ?? {}).filter(
      (key) => !["name", "run", "env"].includes(key),
    );
    expect(extra).toEqual([]);
    const token = { GITHUB_TOKEN: "${{ github.token }}" };
    expect(step?.env ?? token).toEqual(token);
    expect(Object.keys(job())).not.toContain("if");
    expect(Object.keys(job())).not.toContain("continue-on-error");
  });
});

// CI asks GitHub about the key on every pull request. When the repo is
// quiet, nothing asks. So a second workflow asks once a day.
describe("the daily workflow", () => {
  type Json = Record<string, unknown>;
  const isRecord = (value: unknown): value is Json =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  const path = join(
    import.meta.dirname,
    "..",
    ".github",
    "workflows",
    "signing-key.yml",
  );
  const workflow = (): Json => {
    const parsed: unknown = existsSync(path)
      ? parse(readFileSync(path, "utf8"))
      : undefined;
    return isRecord(parsed) ? parsed : {};
  };
  const jobs = (): Json[] => {
    const all = workflow().jobs;
    return isRecord(all) ? Object.values(all).filter(isRecord) : [];
  };
  const steps = (): Json[] => {
    const all = jobs()[0]?.steps;
    return (Array.isArray(all) ? all : []).filter(isRecord);
  };

  test("runs once a day, and can be started by hand", () => {
    const { on } = workflow();
    expect(isRecord(on) ? Object.keys(on).sort() : []).toEqual([
      "schedule",
      "workflow_dispatch",
    ]);
    const schedule = isRecord(on) ? on.schedule : undefined;
    const times = (Array.isArray(schedule) ? schedule : [])
      .filter(isRecord)
      .map((entry) => entry.cron);
    // One time of day, every day of every month.
    expect(times).toHaveLength(1);
    expect(times[0]).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
  });

  test("its token can read the repo and do nothing else", () => {
    expect(workflow().permissions).toEqual({ contents: "read" });
    for (const job of jobs()) {
      expect(Object.keys(job)).not.toContain("permissions");
    }
  });

  test("has one job, and its last step runs the check", () => {
    expect(jobs()).toHaveLength(1);
    expect(steps().at(-1)?.run).toBe("node tools/check-signing-key.ts");
    expect(steps().filter((step) => typeof step.run === "string")).toHaveLength(
      1,
    );
  });

  test("the check can't be skipped, and it can't fail quietly", () => {
    const step = steps().at(-1);
    expect(step, "the step that runs the check").toBeDefined();
    const extra = Object.keys(step ?? {}).filter(
      (key) => !["name", "run", "env"].includes(key),
    );
    expect(extra).toEqual([]);
    expect(step?.env).toEqual({ GITHUB_TOKEN: "${{ github.token }}" });
    for (const job of jobs()) {
      expect(Object.keys(job)).not.toContain("if");
      expect(Object.keys(job)).not.toContain("continue-on-error");
    }
    for (const each of steps()) {
      expect(Object.keys(each)).not.toContain("if");
      expect(Object.keys(each)).not.toContain("continue-on-error");
    }
  });
});
