// Bold is the one kind of markup the resume data may hold. A pair of
// double stars marks it, as in "**Lead-in:** the rest".

export interface Segment {
  text: string;
  strong: boolean;
}

/**
 * The pieces between the double stars, or nothing if the stars are not in
 * matched pairs. Every second piece is the bold one.
 */
function piecesOf(text: string): string[] | undefined {
  const pieces = text.split("**");
  // Each pair of marks adds two pieces, so a count that is even means one
  // pair never closes.
  if (pieces.length % 2 === 0) return undefined;
  // A star left inside a piece is a single star, or a third one in a row.
  if (pieces.some((piece) => piece.includes("*"))) return undefined;
  // Two pairs of stars with nothing between them mark no words at all.
  if (pieces.some((piece, index) => index % 2 === 1 && piece === "")) {
    return undefined;
  }
  return pieces;
}

/** True when every bold mark in the text has its partner. */
export function boldIsMatched(text: string): boolean {
  return piecesOf(text) !== undefined;
}

/** Splits a sentence into plain and bold pieces, without the stars. */
export function segmentsOf(text: string): Segment[] {
  const pieces = piecesOf(text);
  if (!pieces) throw new Error("The bold marks are not in matched pairs.");
  return pieces
    .map((piece, index) => ({ text: piece, strong: index % 2 === 1 }))
    .filter((segment) => segment.text !== "");
}

/** The sentence without its bold marks. */
export function plainText(text: string): string {
  return segmentsOf(text)
    .map((segment) => segment.text)
    .join("");
}
