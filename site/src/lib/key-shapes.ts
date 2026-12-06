// Text shaped like a key, a token, or a password. The chat never takes a
// secret (direction/14). The page checks a message before it sends it, and
// the chat Worker checks it again. Both read this one list.
//
// It looks for shapes, and only these. A visitor who says how many orders
// they ship, or gives a tracking number, must get through. The scene
// format has its own, wider list for scripts, which also refuses numbers
// and addresses, since a script is drawn on the page.

const SHAPES: readonly RegExp[] = [
  // A provider's secret, publishable, or restricted key, test or live.
  /\b(sk|pk|rk)[-_](live|test|ant)[-_][A-Za-z0-9]/i,
  // A cloud access key id.
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  // A GitHub token.
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  // A token sent as a bearer.
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i,
  // A signed token: a header that starts like JSON.
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{4,}/,
  // A private key, pasted whole.
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  // A password given: "password is ...", "password: ...".
  /\bpass(word|wd|code|phrase)?\s*(is|:|=)\s*\S{4,}/i,
];

/**
 * A run of 32 or more letters, digits, dashes, and underscores, with both a
 * letter and a digit in it, such as a raw key. Each run is found once and
 * then looked inside, so a long message costs a single read. A pattern
 * that looked ahead from every place in a run cost the square of its
 * length: 3.4 seconds for 64 KB of one letter.
 */
const LONG_RUN = /[A-Za-z0-9_-]{32,}/g;
const hasLongMixedRun = (text: string): boolean => {
  for (const [run] of text.matchAll(LONG_RUN)) {
    if (/\d/.test(run) && /[A-Za-z]/.test(run)) return true;
  }
  return false;
};

/** True if any part of the text has the shape of a key or a password. */
export const looksLikeKey = (text: string): boolean =>
  SHAPES.some((shape) => shape.test(text)) || hasLongMixedRun(text);

/** What the page and the chat say when they hold a message back. */
export const KEY_REFUSAL =
  "That looks like a key or a password, so I didn't send it. Keep it on your own machine. I never need one to draw your workflow.";
