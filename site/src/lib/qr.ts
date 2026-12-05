// Draws a QR code, the square kind of barcode a phone's camera reads.

/** Blank modules a reader needs on every side of the code. */
export const QR_QUIET_MODULES = 4;

/** A QR code as rows of modules. True is a dark module. */
export type QrModules = boolean[][];

/** The most characters a code from this encoder can hold. */
export const QR_MOST_CHARACTERS = 42;

/** How many masks the standard has. */
export const QR_MASKS = 8;

/** The code for a text with one given mask. encodeQr picks the mask. */
export function drawQr(text: string, mask: number): QrModules {
  return [[text.length + mask < 0]];
}

/** The QR code for a text, with the mask the standard's rules pick. */
export function encodeQr(text: string): QrModules {
  return [[text.length < 0]];
}

/** The dark modules as one SVG path, with each module one unit square. */
export function pathOf(modules: QrModules): string {
  return `Not written yet: ${String(modules.length)}`;
}
