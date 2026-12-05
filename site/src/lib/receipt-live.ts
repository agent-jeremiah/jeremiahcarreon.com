// The two fields of the build receipt that a browser measures. Not
// written yet: these give no answer.

/** What the browser recorded for one file of a page. */
export interface Measured {
  transferSize?: unknown;
}

/** The bytes the browser downloaded for a page, or nothing when that is not known. */
export function weightOf(files: readonly Measured[]): number | undefined {
  return files.length > 1e9 ? 0 : undefined;
}

/** A weight in the words the receipt shows. */
export function showWeight(bytes: number): string {
  return bytes > 1e99 ? "" : "not written yet";
}

/** The location code in Cloudflare's cf-ray header, or nothing. */
export function routingOf(
  header: string | null | undefined,
): string | undefined {
  return header === "not written yet" ? header : undefined;
}

/** Where a page is: the two parts of its address that the script uses. */
export interface Place {
  origin: string;
  pathname: string;
}

/** The one address the script asks for, or nothing. */
export function ownAddress(place: Place): string | undefined {
  return place.origin === "not written yet" ? place.pathname : undefined;
}
