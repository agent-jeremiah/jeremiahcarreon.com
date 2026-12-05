import { expect, test } from "@playwright/test";

// The card is what `curl https://jeremiahcarreon.com` will print. A
// terminal shows it as is, so it has to be plain and narrow.

const site = "https://jeremiahcarreon.com";

test.describe("the plain text card", () => {
  test("is served as plain text", async ({ request }) => {
    const response = await request.get("/card.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^text\/plain/);
  });

  test("says who I am, the roles, and how to reach me", async ({ request }) => {
    const card = await (await request.get("/card.txt")).text();
    expect(card).toContain("Jeremiah Carreon");
    expect(card).toContain("Senior full-stack engineer");
    expect(card).toContain("Forward deployed engineer");
    expect(card).toContain("AI or solutions engineer");
    expect(card).toContain("Southern California. Pacific time. Remote.");
    expect(card).toContain("me@jeremiahcarreon.com");
    expect(card).toContain("https://www.linkedin.com/in/jeremiah-carreon");
    expect(card).toContain(
      "https://github.com/jeremiahcarreon/jeremiahcarreon.com",
    );
  });

  test("gives the resume's address as plain text and as JSON, and both are really there", async ({
    request,
  }) => {
    const card = await (await request.get("/card.txt")).text();
    for (const path of ["/resume.txt", "/resume.json"]) {
      expect(card).toContain(`${site}${path}`);
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
    }
  });

  test("carries the whole summary, word for word", async ({ request }) => {
    const card = await (await request.get("/card.txt")).text();
    const oneLine = card.replace(/\s+/g, " ");
    expect(oneLine).toContain(
      "I specialize in systems where mistakes cost real money. I build idempotent integrations, ledgers that never rewrite history, permissions enforced by the platform rather than the prompt, and AI that earns autonomy through measurement and human review.",
    );
  });

  test("fits a terminal: no line is longer than 72 characters", async ({
    request,
  }) => {
    const card = await (await request.get("/card.txt")).text();
    const longest = Math.max(...card.split("\n").map((line) => line.length));
    expect(longest).toBeLessThanOrEqual(72);
  });

  test("uses only plain ASCII, so any terminal can show it", async ({
    request,
  }) => {
    const body = await (await request.get("/card.txt")).body();
    const odd = [...body].filter(
      (byte) => byte !== 0x0a && (byte < 0x20 || byte > 0x7e),
    );
    expect(odd).toEqual([]);
  });

  test("has no spaces at the end of a line, and ends with one line break", async ({
    request,
  }) => {
    const card = await (await request.get("/card.txt")).text();
    expect(card).not.toMatch(/ \n/);
    expect(card.endsWith("\n")).toBe(true);
    expect(card.endsWith("\n\n")).toBe(false);
  });

  test("lists the resume, then the email address, then LinkedIn, in the documents and contact zone", async ({
    request,
  }) => {
    const card = await (await request.get("/card.txt")).text();
    const lines = card.split("\n");
    const from = lines.indexOf("DOCUMENTS AND CONTACT");
    const to = lines.indexOf("ORIGIN");
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    const zone = lines
      .slice(from + 1, to)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    expect(zone).toEqual([
      `${site}/resume.txt`,
      `${site}/resume.json`,
      "me@jeremiahcarreon.com",
      "https://www.linkedin.com/in/jeremiah-carreon",
    ]);
  });

  test("names each zone the way the home page's label does", async ({
    page,
    request,
  }) => {
    const card = await (await request.get("/card.txt")).text();
    // A zone's name is a line of capital letters. It may be several words.
    const labels = card
      .split("\n")
      .filter((line) => /^[A-Z]+( [A-Z]+)*$/.test(line));
    expect(labels).toEqual([
      "FROM",
      "ROLES",
      "SUMMARY",
      "DOCUMENTS AND CONTACT",
      "ORIGIN",
    ]);
    // The home page shows the same names, in its own letter case.
    await page.goto("/");
    for (const label of labels) {
      const shown = label.charAt(0) + label.slice(1).toLowerCase();
      await expect(page.getByText(shown, { exact: true })).toBeVisible();
    }
  });
});
