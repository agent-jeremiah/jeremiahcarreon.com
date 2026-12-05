// The link preview: what another app shows when someone pastes this
// site's address into it.
//
// Not written yet. The tests in link-preview.test.ts and in
// tests/link-preview.spec.ts say what it must do.

/** The facts the picture shows. */
export interface PictureFacts {
  name: string;
  location: string;
  roles: readonly string[];
  terms: string;
  /** The site's name, with no "https://" in front. */
  host: string;
}

/** The words that stand in for the picture. Not written yet. */
export function pictureAlt(facts: PictureFacts): string {
  return `Not written yet (${facts.host}).`;
}

/** The width and height of a PNG file. Not written yet. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  return { width: -1, height: bytes.length };
}
