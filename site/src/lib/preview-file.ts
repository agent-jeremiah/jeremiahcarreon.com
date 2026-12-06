// What the print needs to know about a link preview picture, and to check
// it, with nothing else. `pnpm run print` runs under Node, which can't
// read the build's list of job folders. So it reads each picture's facts
// from the picture's own built page, with pictureFromPage(), and checks
// the file it makes with pictureProblems(). link-preview.ts holds the rest.

/** The size of every picture, in pixels. LinkedIn asks for at least this. */
export const SIZE = { width: 1200, height: 627 } as const;

/**
 * The heaviest a picture may be, in bytes. LinkedIn's help page on
 * sharing says "Max file size: 5 MB". I read that as 5,000,000 bytes,
 * the smaller of the two ways to read it.
 */
export const SIZE_LIMIT = 5_000_000;

/** One picture, and how it is made. */
export interface Picture {
  /** The job it shows. None: the home page's picture. */
  job?: string;
  /** Where the picture is served. */
  path: string;
  /** The page the picture is a photo of. */
  page: string;
  /** Where the photo of the screen is served, for that page to show. */
  screen: string;
  /** The real page the screen is a photo of. */
  from: string;
  /** The step the screen stops at, as the player numbers it from 1. */
  step?: { number: number; caption: string };
}

/** What the HTML writer turns into an escape in a value, and back. */
const ESCAPES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
};
const unescape = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (one) => ESCAPES[one] ?? one);

/**
 * A picture's facts, read from its built page at `page`. PreviewCard.astro
 * writes them on the page's main element: where the picture goes, where
 * its screen goes, the page the screen is a photo of, and the step that
 * screen stops at.
 */
export function pictureFromPage(page: string, html: string): Picture {
  const refuse = new Error(`The page ${page} says nothing about its picture.`);
  const main = /<main\b[^>]*\bdata-picture\b[^>]*>/.exec(html)?.[0];
  if (main === undefined) throw refuse;
  const value = (name: string) => {
    const found = new RegExp(`\\s${name}="([^"]*)"`).exec(main)?.[1];
    if (found === undefined) throw refuse;
    return unescape(found);
  };
  const number = Number(value("data-step"));
  if (!Number.isInteger(number) || number < 1) throw refuse;
  return {
    path: value("data-path"),
    page,
    screen: value("data-screen"),
    from: value("data-from"),
    step: { number, caption: value("data-caption") },
  };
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

/** What is wrong with a picture before it is written. Nothing: an empty list. */
export function pictureProblems(path: string, bytes: Uint8Array): string[] {
  let size: { width: number; height: number };
  try {
    size = pngSize(bytes);
  } catch {
    return [`${path} is not a PNG file.`];
  }
  const problems: string[] = [];
  if (size.width !== SIZE.width || size.height !== SIZE.height) {
    problems.push(
      `${path} came out ${String(size.width)} by ${String(size.height)} pixels, not ${String(SIZE.width)} by ${String(SIZE.height)}.`,
    );
  }
  if (bytes.length > SIZE_LIMIT) {
    problems.push(
      `${path} is ${String(bytes.length)} bytes. LinkedIn takes ${String(SIZE_LIMIT)} at most.`,
    );
  }
  return problems;
}
