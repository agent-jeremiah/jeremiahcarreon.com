// The link preview: what another app shows when someone pastes this
// site's address into it. It is a title, a line of text, and one picture.
//
// The picture is a photo of the page at /link-preview. `pnpm run print`
// takes it after the build, with the same browser the tests use.

/** The picture: where it is served, the page it is a photo of, and its size. */
export const picture = {
  path: "/link-preview.png",
  page: "/link-preview",
  /** In pixels. Apps that show a wide picture ask for about this shape. */
  width: 1200,
  height: 630,
} as const;

/** The facts the picture shows. */
export interface PictureFacts {
  name: string;
  location: string;
  roles: readonly string[];
  terms: string;
  /** The site's name, with no "https://" in front. */
  host: string;
}

/** The words that stand in for the picture, for someone who can't see it. */
export function pictureAlt(facts: PictureFacts): string {
  return [
    "A shipping label.",
    `From: ${facts.name}.`,
    facts.location,
    `Roles: ${facts.roles.join(", ")}.`,
    facts.terms,
    facts.host,
  ].join(" ");
}

// Every PNG file starts with these eight bytes.
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The width and height of a PNG file, read from its first block. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const refuse = new Error("That is not a PNG file.");
  // After the eight fixed bytes comes the size block: four bytes for its
  // length, the four letters IHDR, then the width and the height.
  if (bytes.length < 24) throw refuse;
  if (!PNG_START.every((byte, at) => bytes[at] === byte)) throw refuse;
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") throw refuse;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
