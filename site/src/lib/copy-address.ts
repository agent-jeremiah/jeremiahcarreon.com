// "Copy address": many people's browsers do nothing with an email link.
// So a button next to "Email me" puts my address on the clipboard, and a
// short line says so out loud for a screen reader.

/** The part of the browser's clipboard this needs. */
export interface Clipboard {
  writeText: (text: string) => Promise<void>;
}

/** What the button shows, and what a screen reader hears, after a press. */
export interface Copied {
  ok: boolean;
  /** The button's words for a moment. */
  label: string;
  /** The line read out. */
  said: string;
}

/** How long the button says "Copied", in milliseconds. */
export const SHOWN_FOR = 2000;

/** The button's words at rest. */
export const LABEL = "Copy address";

/**
 * Puts the address on the clipboard. A browser that has no clipboard, or
 * says no, gets the address read out instead, so it can still be typed.
 */
export async function copyAddress(
  address: string,
  clipboard: Clipboard | undefined,
): Promise<Copied> {
  try {
    if (clipboard === undefined) throw new Error("No clipboard.");
    await clipboard.writeText(address);
    return { ok: true, label: "Copied", said: "Address copied." };
  } catch {
    return {
      ok: false,
      label: LABEL,
      said: `I could not copy it. The address is ${address}.`,
    };
  }
}
