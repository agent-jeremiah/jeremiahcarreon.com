// Takes email addresses, and values that are known to be private, out of
// text before it is printed in a public log.
//
// The deploy job's log is public, and Cloudflare's tool can print the
// address of the Cloudflare account into it. hide-addresses.test.ts says
// where. So everything that tool prints goes through here first.
//
// It errs on the side of hiding too much. Text that only looks like an
// address is replaced too.

const MARK = "[an email address]";

// What a terminal reads as an instruction and does not show: color codes
// and link codes. An address with one in the middle still shows as an
// address, so they come out first.
const TERMINAL_CODES =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

// Characters that take no room on screen, and control characters other
// than a tab and the two that end a line.
const UNSEEN =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200d\u2060\ufeff]/g;

// A name, an at sign, and a host with at least one dot and letters at the
// end. The at sign may be written as %40, as in a web address.
const ADDRESS =
  /[^\s@<>()[\]{}"'`,;:|=]+(?:@|%40)[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/giu;

/** The text with every email address replaced, and with no terminal codes. */
export function hideAddresses(text: string): string {
  return text
    .replace(TERMINAL_CODES, "")
    .replace(UNSEEN, "")
    .replace(ADDRESS, MARK);
}

/**
 * The text with each of these values replaced by its name in square
 * brackets. It is for values that are known and must not be printed, such
 * as a token. An empty value is left out.
 */
export function hideValues(
  text: string,
  values: Record<string, string>,
): string {
  // The longest value first, so a value that starts another can't cut it
  // in two.
  const longestFirst = Object.entries(values)
    .filter(([, value]) => value !== "")
    .sort(([, a], [, b]) => b.length - a.length);
  let hidden = text;
  for (const [name, value] of longestFirst) {
    hidden = hidden.split(value).join(`[${name}]`);
  }
  return hidden;
}
