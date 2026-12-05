import { describe, expect, test } from "vitest";
import { pictureAlt, pngSize } from "./link-preview.ts";

const facts = {
  name: "Jeremiah Carreon",
  location: "Southern California. Pacific time. Remote.",
  roles: [
    "Senior full-stack engineer",
    "Forward deployed engineer",
    "AI or solutions engineer",
  ],
  terms: "Full time or contract.",
  host: "jeremiahcarreon.com",
};

describe("the words that stand in for the picture", () => {
  test("say what the picture shows, in the order it shows it", () => {
    expect(pictureAlt(facts)).toBe(
      "A shipping label. From: Jeremiah Carreon. Southern California. Pacific time. Remote. Roles: Senior full-stack engineer, Forward deployed engineer, AI or solutions engineer. Full time or contract. jeremiahcarreon.com",
    );
  });

  test("come from the facts they are given, not from a fixed sentence", () => {
    expect(
      pictureAlt({
        name: "Someone Else",
        location: "Somewhere.",
        roles: ["One role"],
        terms: "Part time.",
        host: "example.org",
      }),
    ).toBe(
      "A shipping label. From: Someone Else. Somewhere. Roles: One role. Part time. example.org",
    );
  });
});

/** The first bytes of a PNG file that says it has this size. */
function pngStart(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13); // The size block holds 13 bytes.
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe("the size of a PNG file", () => {
  test("is read from the file's first block", () => {
    expect(pngSize(pngStart(1200, 630))).toEqual({ width: 1200, height: 630 });
    expect(pngSize(pngStart(1, 1))).toEqual({ width: 1, height: 1 });
    expect(pngSize(pngStart(70000, 3))).toEqual({ width: 70000, height: 3 });
  });

  test.each([
    ["an empty file", new Uint8Array(0)],
    ["a JPEG", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70])],
    ["text", new TextEncoder().encode("This is not a picture at all, no.")],
    ["a PNG cut off before its size", pngStart(1200, 630).slice(0, 20)],
    [
      "a PNG whose first block is not the size block",
      (() => {
        const bytes = pngStart(1200, 630);
        bytes.set([0x49, 0x44, 0x41, 0x54], 12); // "IDAT"
        return bytes;
      })(),
    ],
  ])("%s is refused", (_label, bytes) => {
    expect(() => pngSize(bytes)).toThrow(new Error("That is not a PNG file."));
  });
});
