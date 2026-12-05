import { describe, expect, test } from "vitest";
import {
  holds,
  printedIn,
  runPrinted,
  type Printed,
  type Ran,
  type RunInput,
} from "./printed-commands.ts";

/** A command block, the way the site's page writes one. */
const commandBlock = (id: string, html: string) =>
  `<div role="group"><p class="fl">Run this</p><pre class="cmd" tabindex="0" data-command="${id}"><code>${html}</code></pre></div>`;
/** The block of lines to expect, the way the site's page writes one. */
const expectBlock = (id: string, html: string) =>
  `<div role="group"><p class="fl">You should see</p><pre class="out" tabindex="0" data-expect="${id}">${html}</pre></div>`;
const pageOf = (...blocks: string[]) =>
  `<!doctype html><html lang="en"><head><title>Verify</title></head><body><main>${blocks.join("\n")}</main></body></html>`;

/** The commands a page prints. The test fails if the page can't be read. */
function read(html: string): Printed[] {
  const found = printedIn(html);
  if (!found.ok) throw new Error(found.why);
  return found.printed;
}

/** The one command a page prints. The test fails if there is none. */
function only(html: string): Printed {
  const [first] = read(html);
  if (first === undefined) throw new Error("The page prints no command.");
  return first;
}

/** Why a page can't be read. The test fails if it can. */
function refused(html: string): string {
  const found = printedIn(html);
  if (found.ok) throw new Error("The page was read.");
  return found.why;
}

describe("the commands a page prints", () => {
  test("are each read with their name and the lines to expect", () => {
    expect(
      read(
        pageOf(
          commandBlock("source", "curl -fsS https://example.com/verify"),
          expectBlock("source", "commit/abc\non main"),
        ),
      ),
    ).toEqual([
      {
        id: "source",
        command: "curl -fsS https://example.com/verify",
        expect: ["commit/abc", "on main"],
      },
    ]);
  });

  test("come in the page's order", () => {
    const printed = read(
      pageOf(
        commandBlock("source", "one"),
        expectBlock("source", "1"),
        commandBlock("live-files", "two"),
        expectBlock("live-files", "2"),
        commandBlock("headers", "three"),
        expectBlock("headers", "3"),
      ),
    );
    expect(printed.map((item) => item.id)).toEqual([
      "source",
      "live-files",
      "headers",
    ]);
    expect(printed.map((item) => item.command)).toEqual([
      "one",
      "two",
      "three",
    ]);
  });

  test("are read back to the characters a browser would show: &&, <, >, and both quote marks", () => {
    const printed = only(
      pageOf(
        commandBlock(
          "identity",
          "a &amp;&amp; b &lt; in &gt; out &quot;x&quot; &#39;y&#39; &#x27;z&#x27; &apos;w&apos; &#38; &#x26;",
        ),
        expectBlock("identity", "Good &quot;site&quot; signature"),
      ),
    );
    expect(printed.command).toBe(`a && b < in > out "x" 'y' 'z' 'w' & &`);
    expect(printed.expect).toEqual(['Good "site" signature']);
  });

  test("are read back once: text that spells out an entity stays as it is", () => {
    const printed = only(
      pageOf(
        commandBlock("source", "echo &amp;lt; &amp;amp; &amp;#39;"),
        expectBlock("source", "&amp;lt;"),
      ),
    );
    expect(printed.command).toBe("echo &lt; &amp; &#39;");
    expect(printed.expect).toEqual(["&lt;"]);
  });

  test("keep their line breaks, their indents, and a backslash at a line's end", () => {
    const command = "first &amp;&amp;\n  second \\\n    --flag |\n  third";
    const printed = only(
      pageOf(commandBlock("build", command), expectBlock("build", "ok")),
    );
    expect(printed.command).toBe(
      "first &&\n  second \\\n    --flag |\n  third",
    );
  });

  test("are found whatever order the block's attributes are in, and with or without the code tag", () => {
    const printed = read(
      pageOf(
        `<pre data-command="a" class="cmd" tabindex="0"><code>one</code></pre>`,
        `<pre data-expect="a" tabindex="0" class="out">1</pre>`,
        `<pre class="cmd" data-command="b">two</pre>`,
        `<pre tabindex="0" class="out" data-expect="b"><code>2</code></pre>`,
      ),
    );
    expect(printed).toEqual([
      { id: "a", command: "one", expect: ["1"] },
      { id: "b", command: "two", expect: ["2"] },
    ]);
  });

  test("drop a line break right after the block's opening tag, as a browser does, and only that one", () => {
    const printed = only(
      pageOf(
        `<pre class="cmd" data-command="a">\n\nfirst\n  second</pre>`,
        `<pre class="out" data-expect="a">\none\ntwo\n</pre>`,
      ),
    );
    expect(printed.command).toBe("\nfirst\n  second");
    // A line break at the very end adds no empty line to expect.
    expect(printed.expect).toEqual(["one", "two"]);
  });

  test("are read when the code tag carries an attribute, as the site's build gives every element one", () => {
    const printed = only(
      pageOf(
        `<pre class="cmd" tabindex="0" data-command="a" data-astro-cid-vnprhlxq><code data-astro-cid-vnprhlxq>one &amp;&amp; two</code></pre>`,
        `<pre class="out" tabindex="0" data-expect="a" data-astro-cid-vnprhlxq>1</pre>`,
      ),
    );
    expect(printed).toEqual({ id: "a", command: "one && two", expect: ["1"] });
  });

  test("are none at all on a page that prints none, and other blocks of code are left alone", () => {
    expect(read(pageOf("<p>No commands here.</p>"))).toEqual([]);
    expect(
      read(
        pageOf(`<pre class="cmd" tabindex="0"><code>not marked</code></pre>`),
      ),
    ).toEqual([]);
  });
});

describe("a page the tool can't read is refused, and nothing is run", () => {
  test("a command with no lines to expect, or lines with no command", () => {
    expect(refused(pageOf(commandBlock("source", "one")))).toBe(
      "The command named source has no block of lines to expect.",
    );
    expect(refused(pageOf(expectBlock("source", "1")))).toBe(
      "The lines named source belong to no command.",
    );
  });

  test("two commands, or two blocks of lines, with one name", () => {
    expect(
      refused(
        pageOf(
          commandBlock("source", "one"),
          commandBlock("source", "two"),
          expectBlock("source", "1"),
        ),
      ),
    ).toBe("The page prints two commands named source.");
    expect(
      refused(
        pageOf(
          commandBlock("source", "one"),
          expectBlock("source", "1"),
          expectBlock("source", "2"),
        ),
      ),
    ).toBe("The page prints two blocks of lines named source.");
  });

  test("a name that is more than small letters, digits, and dashes", () => {
    for (const name of ["", "Source", "a b", "a_b", "a/b", "a.b"]) {
      expect(
        refused(pageOf(commandBlock(name, "one"), expectBlock(name, "1"))),
        name,
      ).toBe("A block on the page is named in a way this tool does not know.");
    }
  });

  test("markup inside a block, other than the code tag", () => {
    for (const inside of [
      "curl <b>bold</b>",
      'curl <a href="https://example.com">link</a>',
      "curl <span>x</span>",
      "curl <br> next",
      "<code>one</code><code>two</code>",
      "curl <!-- a note -->",
    ]) {
      expect(
        refused(
          pageOf(commandBlock("source", inside), expectBlock("source", "1")),
        ),
        inside,
      ).toBe("The command named source holds markup this tool does not know.");
    }
    expect(
      refused(
        pageOf(
          commandBlock("source", "one"),
          expectBlock("source", "<i>1</i>"),
        ),
      ),
    ).toBe("The lines named source hold markup this tool does not know.");
  });

  test("an entity the tool does not know, so it can't guess a character", () => {
    for (const entity of [
      "&nbsp;",
      "&copy;",
      "&bogus;",
      "&#xZZ;",
      "&#;",
      "& amp;",
    ]) {
      expect(
        refused(
          pageOf(
            commandBlock("source", `echo ${entity}`),
            expectBlock("source", "1"),
          ),
        ),
        entity,
      ).toBe(
        "The command named source holds an & that is not one of the characters this tool can read back.",
      );
    }
  });

  test("a character given by number that is not plain printable ASCII", () => {
    // A tab, a line break, a zero, a space that does not break, and an emoji.
    for (const entity of [
      "&#9;",
      "&#10;",
      "&#0;",
      "&#160;",
      "&#x7f;",
      "&#xa0;",
      "&#x1f60;",
    ]) {
      expect(
        refused(
          pageOf(
            commandBlock("source", `echo ${entity}`),
            expectBlock("source", "1"),
          ),
        ),
        entity,
      ).toBe(
        "The command named source holds an & that is not one of the characters this tool can read back.",
      );
    }
    // The first and the last plain characters are read.
    expect(
      only(pageOf(commandBlock("a", "x&#32;y&#126;"), expectBlock("a", "1")))
        .command,
    ).toBe("x y~");
  });

  test("a command or a block of lines that is empty", () => {
    expect(
      refused(pageOf(commandBlock("source", ""), expectBlock("source", "1"))),
    ).toBe("The command named source is empty.");
    expect(
      refused(pageOf(commandBlock("source", "one"), expectBlock("source", ""))),
    ).toBe("The lines named source are empty.");
    expect(
      refused(
        pageOf(commandBlock("source", "  \n "), expectBlock("source", "1")),
      ),
    ).toBe("The command named source is empty.");
  });

  test("a block that is never closed", () => {
    expect(
      refused(
        `<main><pre class="cmd" data-command="source"><code>one</code></main>`,
      ),
    ).toBe("A block on the page is named in a way this tool does not know.");
  });
});

describe("whether a command's output holds the lines to expect", () => {
  test("it does when every line is there, whole, in order", () => {
    expect(holds("commit/abc\non main\n", ["commit/abc", "on main"])).toBe(
      true,
    );
    expect(holds("on main", ["on main"])).toBe(true);
  });

  test("other lines may stand before, between, and after", () => {
    expect(
      holds("note\ncommit/abc\nmore\non main\nlast\n", [
        "commit/abc",
        "on main",
      ]),
    ).toBe(true);
  });

  test("it does not when a line is missing, or the lines are in another order", () => {
    expect(holds("commit/abc\n", ["commit/abc", "on main"])).toBe(false);
    expect(holds("on main\ncommit/abc\n", ["commit/abc", "on main"])).toBe(
      false,
    );
    expect(holds("", ["on main"])).toBe(false);
  });

  test("a line has to match whole: no part of a line, no other letter case, no space added", () => {
    expect(holds("NOT on main\n", ["on main"])).toBe(false);
    expect(holds("on main today\n", ["on main"])).toBe(false);
    expect(holds("On Main\n", ["on main"])).toBe(false);
    expect(holds("on main \n", ["on main"])).toBe(false);
    expect(holds(" on main\n", ["on main"])).toBe(false);
  });

  test("a line that is expected twice has to be there twice", () => {
    expect(holds("a\n", ["a", "a"])).toBe(false);
    expect(holds("a\nb\na\n", ["a", "a"])).toBe(true);
  });

  test("a line ending in a carriage return is not the line", () => {
    expect(holds("on main\r\n", ["on main"])).toBe(false);
  });

  test("nothing to expect proves nothing, so it never holds", () => {
    expect(holds("anything\n", [])).toBe(false);
    expect(holds("", [])).toBe(false);
  });
});

// A stand-in for the clean machine. Each command's answers are a list,
// used up one by one, so a test can say "fails once, then holds".
const PAGE = "https://example.com/verify";
const ok = (out: string): Ran => ({ code: 0, out, err: "" });
const failed = (err: string, code = 1): Ran => ({ code, out: "", err });
const LIMIT = "curl: (22) The requested URL returned error: 403";

interface World {
  /** What the page answers, try by try. The last answer repeats. */
  pages: { status: number; body: string }[];
  /** What each command gives, try by try. The last answer repeats. */
  answers: Record<string, Ran[]>;
  /** What each command gives once the machine holds a token. */
  withToken?: Record<string, Ran>;
  hasToken?: boolean;
}

function standIn(world: World) {
  const said: string[] = [];
  const waits: number[] = [];
  const ran: string[] = [];
  let fetched = 0;
  let logins = 0;
  let logouts = 0;
  const tries = new Map<string, number>();
  const input: RunInput = {
    page: PAGE,
    count: 2,
    get: (url) => {
      expect(url).toBe(PAGE);
      const answer = world.pages[Math.min(fetched, world.pages.length - 1)];
      fetched += 1;
      if (answer === undefined)
        return Promise.reject(new Error("No answer came."));
      return Promise.resolve(answer);
    },
    run: (command) => {
      ran.push(command);
      const answers = world.answers[command];
      if (answers === undefined) {
        return Promise.reject(new Error(`No such command here: ${command}`));
      }
      const withToken = world.withToken?.[command];
      // The token counts only while the machine holds it.
      if (logins > logouts && withToken !== undefined) {
        return Promise.resolve(withToken);
      }
      const at = tries.get(command) ?? 0;
      tries.set(command, at + 1);
      const answer = answers[Math.min(at, answers.length - 1)];
      if (answer === undefined) return Promise.reject(new Error("No answer."));
      return Promise.resolve(answer);
    },
    token:
      world.hasToken === true
        ? {
            give: () => {
              logins += 1;
              return Promise.resolve();
            },
            take: () => {
              logouts += 1;
              return Promise.resolve();
            },
          }
        : undefined,
    wait: (seconds) => {
      waits.push(seconds);
      return Promise.resolve();
    },
    hide: (text) => text.replaceAll("s3cret-token", "[a token]"),
    say: (line) => said.push(line),
  };
  return {
    input,
    said,
    waits,
    ran,
    fetched: () => fetched,
    logins: () => logins,
    logouts: () => logouts,
  };
}

const twoChecks = pageOf(
  commandBlock("source", "ask the site"),
  expectBlock("source", "commit/abc\non main"),
  commandBlock("review", "curl https://api.github.com/x"),
  expectBlock("review", "approved"),
);
const good: World = {
  pages: [{ status: 200, body: twoChecks }],
  answers: {
    "ask the site": [ok("commit/abc\non main\n")],
    "curl https://api.github.com/x": [ok("approved\n")],
  },
};

describe("running a page's commands", () => {
  test("when every command prints its lines and ends well, the answer is 0", async () => {
    const at = standIn(good);
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.ran).toEqual(["ask the site", "curl https://api.github.com/x"]);
    expect(at.fetched()).toBe(1);
    expect(at.waits).toEqual([]);
    expect(at.logins()).toBe(0);
  });

  test("it says what it ran and what each command printed, so the log is the record", async () => {
    const at = standIn(good);
    await runPrinted(at.input);
    expect(at.said).toEqual([
      `The page ${PAGE} prints 2 commands.`,
      "",
      "1 of 2: source",
      "  | commit/abc",
      "  | on main",
      "  It printed the lines the page says to expect.",
      "",
      "2 of 2: review",
      "  | approved",
      "  It printed the lines the page says to expect.",
      "",
      "All 2 commands printed what the page says to expect.",
    ]);
  });

  test("a command that ends well but lacks a line fails, and the answer is 1", async () => {
    const at = standIn({
      ...good,
      answers: { ...good.answers, "ask the site": [ok("commit/abc\n")] },
    });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.said).toContain(
      "  FAILED. It did not print the lines the page says to expect:",
    );
    expect(at.said).toContain("  > on main");
    expect(at.said.at(-1)).toBe("1 of 2 commands failed: source.");
  });

  test("a command that prints its lines but ends badly fails", async () => {
    const at = standIn({
      ...good,
      answers: {
        ...good.answers,
        "ask the site": [{ code: 1, out: "commit/abc\non main\n", err: "" }],
      },
    });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.said).toContain("  FAILED. It ended with the status 1.");
  });

  test("a failed command is tried three times in all, 10 and then 30 seconds apart", async () => {
    const at = standIn({
      ...good,
      answers: {
        ...good.answers,
        "ask the site": [failed("no route to host")],
      },
    });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.ran.filter((command) => command === "ask the site")).toHaveLength(
      3,
    );
    expect(at.waits).toEqual([10, 30]);
  });

  test("a command that fails once and then holds is fine, and the log says it took two tries", async () => {
    const at = standIn({
      ...good,
      answers: {
        ...good.answers,
        "ask the site": [failed("timed out"), ok("commit/abc\non main\n")],
      },
    });
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.waits).toEqual([10]);
    expect(at.said).toContain("  Try 1 failed. Trying again in 10 seconds.");
    expect(at.said).toContain(
      "  It printed the lines the page says to expect, on try 2.",
    );
  });

  test("after one command fails, the others still run, so the log shows every check", async () => {
    const at = standIn({
      ...good,
      answers: { ...good.answers, "ask the site": [failed("down")] },
    });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.ran).toContain("curl https://api.github.com/x");
    expect(at.said).toContain("2 of 2: review");
  });

  test("what a failed command wrote as errors is in the log", async () => {
    const at = standIn({
      ...good,
      answers: {
        ...good.answers,
        "ask the site": [failed("curl: (6) no such host")],
      },
    });
    await runPrinted(at.input);
    expect(at.said).toContain("  ! curl: (6) no such host");
  });

  test("nothing that must stay hidden reaches the log, from output or from errors", async () => {
    const at = standIn({
      ...good,
      answers: {
        "ask the site": [ok("commit/abc\non main\ns3cret-token\n")],
        "curl https://api.github.com/x": [failed("denied for s3cret-token")],
      },
    });
    await runPrinted(at.input);
    expect(at.said.join("\n")).not.toContain("s3cret-token");
    expect(at.said).toContain("  | [a token]");
    expect(at.said).toContain("  ! denied for [a token]");
  });
});

describe("when the page itself is the problem", () => {
  test("a page that prints fewer commands than it should fails, and nothing is run", async () => {
    const at = standIn(good);
    at.input.count = 6;
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.ran).toEqual([]);
    expect(at.said).toEqual([
      `The page ${PAGE} prints 2 commands, and it has to print 6.`,
    ]);
  });

  test("a page that prints more commands than it should fails too", async () => {
    const at = standIn(good);
    at.input.count = 1;
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.ran).toEqual([]);
  });

  test("a page the tool can't read can't be checked: the answer is 2, and it says why", async () => {
    const at = standIn({
      ...good,
      pages: [{ status: 200, body: pageOf(commandBlock("source", "one")) }],
    });
    expect(await runPrinted(at.input)).toBe(2);
    expect(at.ran).toEqual([]);
    expect(at.said).toEqual([
      "The command named source has no block of lines to expect.",
    ]);
  });

  test("a page that does not answer is asked three times, 5 and then 15 seconds apart, and then the answer is 2", async () => {
    for (const pages of [
      [{ status: 500, body: "" }],
      [{ status: 404, body: "" }],
      [],
    ]) {
      const at = standIn({ ...good, pages });
      expect(await runPrinted(at.input)).toBe(2);
      expect(at.fetched()).toBe(3);
      expect(at.waits).toEqual([5, 15]);
      expect(at.ran).toEqual([]);
      expect(at.said.at(-1)).toBe(
        `The page ${PAGE} gave no answer the tool could use, in three tries.`,
      );
    }
  });

  test("a page that answers on the second try is used", async () => {
    const at = standIn({
      ...good,
      pages: [
        { status: 503, body: "" },
        { status: 200, body: twoChecks },
      ],
    });
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.fetched()).toBe(2);
    expect(at.waits).toEqual([5]);
  });

  test("a clean machine that can't run a command at all can't be checked: the answer is 2", async () => {
    const at = standIn({ ...good, answers: {} });
    expect(await runPrinted(at.input)).toBe(2);
    expect(at.said.at(-1)).toBe(
      "The clean machine could not run a command: No such command here: ask the site",
    );
  });
});

describe("when GitHub refuses a call for want of a login", () => {
  const limited: World = {
    ...good,
    answers: {
      ...good.answers,
      "curl https://api.github.com/x": [failed(LIMIT, 22)],
    },
    withToken: { "curl https://api.github.com/x": ok("approved\n") },
  };

  test("with a token at hand, the machine is given it after the tries with none, and the log says so", async () => {
    const at = standIn({ ...limited, hasToken: true });
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.logins()).toBe(1);
    expect(at.logouts()).toBe(1);
    // Three tries with no login come first.
    expect(
      at.ran.filter((c) => c === "curl https://api.github.com/x"),
    ).toHaveLength(4);
    expect(at.said).toContain(
      "  GitHub refused a call that needs no login, because too many came from this machine's address. Trying once more with this job's token, for GitHub's API only.",
    );
    expect(at.said).toContain(
      "  It printed the lines the page says to expect, with the token.",
    );
    expect(at.said.at(-1)).toBe(
      "All 2 commands printed what the page says to expect. 1 of them needed this job's token for GitHub's API: review.",
    );
  });

  test("with no token at hand, it fails like any other command", async () => {
    const at = standIn({ ...limited, hasToken: false });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.logins()).toBe(0);
    expect(
      at.ran.filter((c) => c === "curl https://api.github.com/x"),
    ).toHaveLength(3);
  });

  test("the token is not used for a refusal with another status", async () => {
    for (const status of [401, 404, 500]) {
      const at = standIn({
        ...limited,
        hasToken: true,
        answers: {
          ...good.answers,
          "curl https://api.github.com/x": [
            failed(
              `curl: (22) The requested URL returned error: ${String(status)}`,
              22,
            ),
          ],
        },
      });
      expect(await runPrinted(at.input)).toBe(1);
      expect(at.logins()).toBe(0);
    }
  });

  test("the token is used for a 429 as for a 403", async () => {
    const at = standIn({
      ...limited,
      hasToken: true,
      answers: {
        ...good.answers,
        "curl https://api.github.com/x": [
          failed("curl: (22) The requested URL returned error: 429", 22),
        ],
      },
    });
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.logins()).toBe(1);
  });

  test("the token is not used for a command that does not call GitHub's API", async () => {
    const at = standIn({
      ...good,
      hasToken: true,
      answers: { ...good.answers, "ask the site": [failed(LIMIT, 22)] },
      withToken: { "ask the site": ok("commit/abc\non main\n") },
    });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.logins()).toBe(0);
  });

  test("each refused command gets its own three tries with no login first, and the token is taken away after each use", async () => {
    const page = pageOf(
      commandBlock("source", "curl https://api.github.com/a"),
      expectBlock("source", "one"),
      commandBlock("review", "curl https://api.github.com/b"),
      expectBlock("review", "two"),
    );
    const at = standIn({
      pages: [{ status: 200, body: page }],
      answers: {
        "curl https://api.github.com/a": [failed(LIMIT, 22)],
        "curl https://api.github.com/b": [failed(LIMIT, 22)],
      },
      withToken: {
        "curl https://api.github.com/a": ok("one\n"),
        "curl https://api.github.com/b": ok("two\n"),
      },
      hasToken: true,
    });
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.logins()).toBe(2);
    expect(at.logouts()).toBe(2);
    // Each command: three tries with no login, then one with the token.
    expect(at.ran).toEqual([
      "curl https://api.github.com/a",
      "curl https://api.github.com/a",
      "curl https://api.github.com/a",
      "curl https://api.github.com/a",
      "curl https://api.github.com/b",
      "curl https://api.github.com/b",
      "curl https://api.github.com/b",
      "curl https://api.github.com/b",
    ]);
    expect(at.said.at(-1)).toBe(
      "All 2 commands printed what the page says to expect. 2 of them needed this job's token for GitHub's API: source, review.",
    );
  });

  test("a command that still fails with the token fails, and the token is still taken away", async () => {
    const at = standIn({
      ...limited,
      hasToken: true,
      withToken: { "curl https://api.github.com/x": failed(LIMIT, 22) },
    });
    expect(await runPrinted(at.input)).toBe(1);
    expect(at.logins()).toBe(1);
    expect(at.logouts()).toBe(1);
  });

  test("the token is taken away even when the machine breaks during the try with it", async () => {
    const at = standIn({ ...limited, hasToken: true });
    const run = at.input.run;
    at.input.run = (command) =>
      at.logins() > at.logouts()
        ? Promise.reject(new Error("The machine went away."))
        : run(command);
    expect(await runPrinted(at.input)).toBe(2);
    expect(at.logins()).toBe(1);
    expect(at.logouts()).toBe(1);
  });

  test("when no command is refused, the machine never gets the token", async () => {
    const at = standIn({ ...good, hasToken: true });
    expect(await runPrinted(at.input)).toBe(0);
    expect(at.logins()).toBe(0);
  });
});
