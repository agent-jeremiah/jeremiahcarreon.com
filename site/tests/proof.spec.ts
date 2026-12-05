import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// The signed statement and its signature are plain files. These tests
// check that the site serves the same bytes the repo holds, because a
// signature covers every byte.

const folder = join(import.meta.dirname, "..", "public");

test.describe("the signed statement", () => {
  test("is served at /proof.txt as plain text, byte for byte as in the repo", async ({
    request,
  }) => {
    const response = await request.get("/proof.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^text\/plain/);
    const served = await response.body();
    expect(served.length).toBeGreaterThan(100);
    expect(served.equals(readFileSync(join(folder, "proof.txt")))).toBe(true);
  });

  test("has its signature next to it, at /proof.txt.sig, byte for byte as in the repo", async ({
    request,
  }) => {
    const response = await request.get("/proof.txt.sig");
    expect(response.status()).toBe(200);
    const served = await response.body();
    expect(served.toString("utf8")).toMatch(/^-----BEGIN SSH SIGNATURE-----\n/);
    expect(served.equals(readFileSync(join(folder, "proof.txt.sig")))).toBe(
      true,
    );
  });
});
