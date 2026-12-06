import { describe, expect, test } from "vitest";
import { KEY_REFUSAL, looksLikeKey } from "./key-shapes";

// The chat never takes a secret (direction/14). The page checks a message
// before it sends it, and the chat Worker checks it again. Both use this
// one list, so they can't disagree.
//
// It looks for the shape of a key, a token, or a password, and nothing
// else. A visitor who says how many orders they ship, or names their
// systems, must get through. The keys below are made up, and each is put
// together when the test runs.

const join = (...parts: string[]) => parts.join("");

describe("text shaped like a key, a token, or a password", () => {
  test.each([
    [
      "a provider's secret key",
      join("sk-", "live-", "4eC39HqLyjWDarjtT1zdp7dc"),
    ],
    ["a test key", join("sk_", "test_", "51H8xYzQ2eZvKYlo2C")],
    [
      "an Anthropic key",
      join("sk-ant-", "api03-", "Xb7kQ2mN9pL4rT8vW1yZ3aB5cD6eF"),
    ],
    ["a cloud access key", join("AKIA", "IOSFODNN7EXAMPLE")],
    ["a GitHub token", join("ghp_", "16C7e42F292c6912E7710c838347Ae178B4a")],
    ["a bearer token", join("Bearer ", "abcdef0123456789ABCDEF")],
    [
      "a signed token",
      join("eyJ", "hbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0"),
    ],
    ["a private key block", join("-----BEGIN ", "PRIVATE KEY-----")],
    ["a password given", "our password is Tr0ub4dor&3"],
    ["a password with a colon", "password: hunter22"],
    [
      "a long run of letters and digits",
      join("a1b2c3d4e5f6", "a7b8c9d0e1f2a3b4c5d6"),
    ],
  ])("%s is caught", (_, text) => {
    expect(looksLikeKey(`Here it is: ${text}`)).toBe(true);
  });
});

describe("plain talk about a chore gets through", () => {
  test.each([
    "We ship about 12000 orders a month from two warehouses.",
    "Our front desk faxes referral letters to the health plan.",
    "It takes 40 minutes, 5 times a week.",
    "We use an EHR and a billing system. The EHR has an API, I think.",
    "Someone has to type the password into the portal every morning.",
    "The tracking number goes into the order, like 1Z999AA10123456784.",
    "Our order ids look like ORD-2024-000123.",
  ])("%s", (text) => {
    expect(looksLikeKey(text)).toBe(false);
  });
});

// A check that a caller can make slow is a fault. The chat checks every
// message, and the whole talk, before anything else. One shape once took
// seconds on a long run of letters, so a 64 KB message could tie up the
// chat. Each long message must cost no more than a read.
describe("a long message", () => {
  test.each([
    ["one letter, again and again", "x".repeat(65_536)],
    ["letters and digits, again and again", "a1".repeat(32_768)],
    ["words with spaces", "word ".repeat(13_000)],
  ])("of %s is checked in a fraction of a second", (_, long) => {
    const started = performance.now();
    looksLikeKey(long);
    expect(performance.now() - started).toBeLessThan(250);
  });

  test("a long run of letters and digits mixed is still caught", () => {
    expect(looksLikeKey(`Here: ${"a1".repeat(40)}`)).toBe(true);
    expect(looksLikeKey(`Here: ${"x".repeat(40)}`)).toBe(false);
  });
});

describe("what the page and the chat say when they hold a message back", () => {
  test("says why, and where a key belongs, in plain words", () => {
    expect(KEY_REFUSAL).toMatch(/key or a password/);
    expect(KEY_REFUSAL).toMatch(/own machine/);
    expect(KEY_REFUSAL).not.toMatch(/[—;]/);
  });
});
