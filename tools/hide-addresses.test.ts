import { describe, expect, test } from "vitest";
import { hideAddresses, hideValues } from "./hide-addresses.ts";

// The deploy job's log is public. Cloudflare's tool can print the email
// address of the Cloudflare account into it. I read its code, version
// 4.166.0, and found three places:
//
//   - When a login is refused, it prints the address tied to the token.
//   - In the same case it prints a table of account names. A new account
//     is named after its owner's address.
//   - The current deployment, as JSON, names the address of whoever made
//     it.
//
// So nothing that tool prints goes to the log before it has been through
// this function. The made-up addresses below stand for a private one.

const MARK = "[an email address]";

describe("an address in what Cloudflare's tool prints", () => {
  test("the line that says which login is in use", () => {
    expect(
      hideAddresses(
        "👋 You are logged in with an User API Token, associated with the email jane.doe@example.com.",
      ),
    ).toBe(
      `👋 You are logged in with an User API Token, associated with the email ${MARK}.`,
    );
  });

  test("the name of a new account, which holds its owner's address", () => {
    expect(
      hideAddresses(
        "│ Jane.Doe@example.com's Account │ 0123456789abcdef0123456789abcdef │",
      ),
    ).toBe(`│ ${MARK}'s Account │ 0123456789abcdef0123456789abcdef │`);
  });

  test("the author of a deployment, and the JSON is still JSON", () => {
    const json = JSON.stringify(
      { id: "one", author_email: "jane.doe@example.com", versions: [] },
      null,
      2,
    );
    const hidden = hideAddresses(json);
    expect(hidden).not.toContain("jane.doe");
    expect(JSON.parse(hidden)).toEqual({
      id: "one",
      author_email: MARK,
      versions: [],
    });
  });

  test("the author line of a deployment, as the tool prints it for a person", () => {
    expect(hideAddresses("Author:      jane.doe@example.com")).toBe(
      `Author:      ${MARK}`,
    );
  });
});

describe("the forms an address can take", () => {
  test.each([
    ["plain", "jane@example.com"],
    ["with dots and a plus", "jane.q.doe+cloudflare@example.com"],
    ["with capital letters", "Jane.Doe@Example.COM"],
    ["with digits and a dash", "jane-doe99@mail-1.example.org"],
    ["under several domains", "jane@mail.dept.example.org"],
    ["with an underscore and a percent sign", "jane_doe%test@example.com"],
    ["with a long ending", "jane@mail.example"],
    ["with letters that are not English", "jörg@münchen.example"],
    ["with the at sign written as %40", "jane%40example.com"],
  ])("%s", (_label, address) => {
    expect(hideAddresses(address)).toBe(MARK);
    expect(hideAddresses(`Sent by ${address} today.`)).toBe(
      `Sent by ${MARK} today.`,
    );
  });

  test.each([
    ["in angle brackets", "Jane Doe <jane@example.com>", `Jane Doe <${MARK}>`],
    ["in round brackets", "(jane@example.com)", `(${MARK})`],
    ["in double quotes", '"jane@example.com"', `"${MARK}"`],
    ["in single quotes", "'jane@example.com'", `'${MARK}'`],
    ["after a colon", "mailto:jane@example.com", `mailto:${MARK}`],
    ["after an equals sign", "email=jane@example.com", `email=${MARK}`],
    ["before a comma", "jane@example.com, and more", `${MARK}, and more`],
    ["at the end of a sentence", "Ask jane@example.com.", `Ask ${MARK}.`],
    ["between bars", "|jane@example.com|", `|${MARK}|`],
  ])("%s, and what is around it stays", (_label, text, hidden) => {
    expect(hideAddresses(text)).toBe(hidden);
  });

  test("several in one text, on one line and on many", () => {
    expect(
      hideAddresses(
        "a@example.com b@example.org\nc@example.net\n\nd@mail.test",
      ),
    ).toBe(`${MARK} ${MARK}\n${MARK}\n\n${MARK}`);
  });
});

// A terminal shows these the same as a plain address, so they are hidden
// the same.
describe("an address dressed up for a terminal", () => {
  const blue = "\u001b[34m";
  const plain = "\u001b[39m";

  test("with color codes around it", () => {
    expect(hideAddresses(`email ${blue}jane@example.com${plain}.`)).toBe(
      `email ${MARK}.`,
    );
  });

  test("with a color code in the middle of it", () => {
    expect(hideAddresses(`jane@${blue}example.com${plain}`)).toBe(MARK);
    expect(hideAddresses(`ja${blue}ne${plain}@example.com`)).toBe(MARK);
  });

  test("with a link code around it", () => {
    const link =
      "\u001b]8;;mailto:jane@example.com\u0007jane@example.com\u001b]8;;\u0007";
    const hidden = hideAddresses(link);
    expect(hidden).toBe(MARK);
  });

  test("with a character of no width in it", () => {
    expect(hideAddresses("jane\u200b@example.com")).toBe(MARK);
    expect(hideAddresses("jane@exam\u200dple.com")).toBe(MARK);
    expect(hideAddresses("\ufeffjane@example.com")).toBe(MARK);
  });

  test("with a control character in it", () => {
    expect(hideAddresses("jane\u0000@example.com")).toBe(MARK);
    expect(hideAddresses("jane@\u0008example.com")).toBe(MARK);
  });

  test("the codes are taken out of the rest of the text too", () => {
    expect(hideAddresses(`${blue}Uploaded${plain} the site`)).toBe(
      "Uploaded the site",
    );
  });
});

describe("text that holds no address", () => {
  test.each([
    [
      "a version with its share of traffic",
      "0d8a3c1e-1111-4222-8333-444455556666@100%",
    ],
    ["a package and its version", "wrangler@4.166.0"],
    [
      "an action pinned to a commit",
      "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    ],
    ["an address on the web", "https://jeremiahcarreon.com/resume.txt?x=1"],
    ["an at sign by itself", "meet @ noon, or @jane"],
    ["a name at a machine with no dot", "deploy@localhost"],
    ["a sentence with dots", "Done. All 25 files match."],
    ["an empty text", ""],
    ["lines and tabs", "one\n\ttwo\r\nthree\n"],
    ["letters that are not English", "Zürich café ☕ ✅"],
  ])("%s stays as it is", (_label, text) => {
    expect(hideAddresses(text)).toBe(text);
  });
});

describe("what comes out", () => {
  // The words on the right must never show up in a log.
  const privateParts = ["jane", "doe", "example.com", "example.org"];
  const texts = [
    "jane.doe@example.com",
    "JANE.DOE@EXAMPLE.COM",
    "x jane@example.com y doe@example.org z",
    "\u001b[34mjane@example.com\u001b[39m",
    '{"author_email":"jane.doe@example.com"}',
    "jane@example.com's Account",
    "jane%40example.com",
    "<jane@example.com>,<doe@example.org>",
  ];

  test.each(texts)("%j: nothing of the address is left", (text) => {
    const hidden = hideAddresses(text).toLowerCase();
    for (const part of privateParts) expect(hidden).not.toContain(part);
    expect(hidden).toContain(MARK);
  });

  test.each(texts)("%j: hiding twice changes nothing more", (text) => {
    const once = hideAddresses(text);
    expect(hideAddresses(once)).toBe(once);
  });

  test("the mark itself is not read as an address", () => {
    expect(hideAddresses(MARK)).toBe(MARK);
  });
});

// Wrangler prints the account's ID in the address of a request that
// failed. GitHub hides a secret's value in a log, and this does not lean
// on that.
describe("values that are known and must not be printed", () => {
  const token = "made-up-token-0123456789abcdefghij";
  const account = "0123456789abcdef0123456789abcdef";
  const values = { "the Cloudflare token": token, "the account ID": account };

  test("each one is replaced by its name, everywhere it shows up", () => {
    expect(
      hideValues(
        `A request to the Cloudflare API (/accounts/${account}/workers/scripts) failed. Account ${account}. Token ${token}.`,
        values,
      ),
    ).toBe(
      "A request to the Cloudflare API (/accounts/[the account ID]/workers/scripts) failed. Account [the account ID]. Token [the Cloudflare token].",
    );
  });

  test("text that holds none of them stays as it is", () => {
    expect(hideValues("Uploaded the site.\n", values)).toBe(
      "Uploaded the site.\n",
    );
  });

  test("a value is taken as plain text, whatever characters it holds", () => {
    expect(hideValues("a.b+c$ and axb+c$", { "the value": "a.b+c$" })).toBe(
      "[the value] and axb+c$",
    );
    expect(hideValues("cost: $& and $1", { "the value": "$&" })).toBe(
      "cost: [the value] and $1",
    );
  });

  test("an empty value hides nothing, and changes nothing", () => {
    expect(hideValues("Nothing to hide.", { "the token": "" })).toBe(
      "Nothing to hide.",
    );
  });

  test("when one value is the start of another, the longer one is hidden whole", () => {
    expect(hideValues("abcdef and abc", { short: "abc", long: "abcdef" })).toBe(
      "[long] and [short]",
    );
    expect(hideValues("abcdef and abc", { long: "abcdef", short: "abc" })).toBe(
      "[long] and [short]",
    );
  });
});
