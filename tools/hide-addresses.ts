// Takes email addresses out of text before it is printed in a public log.
//
// Not written yet. The tests in hide-addresses.test.ts say what it must do.

/** The text with every email address replaced. Not written yet. */
export function hideAddresses(text: string): string {
  return `Not written yet (${String(text.length)}).`;
}

/** The text with each of these values replaced by its name. Not written yet. */
export function hideValues(
  text: string,
  values: Record<string, string>,
): string {
  return `Not written yet (${String(text.length)}, ${String(Object.keys(values).length)}).`;
}
