export interface Segment {
  text: string;
  strong: boolean;
}

/** Splits a sentence into plain and bold pieces. Not written yet. */
export function segmentsOf(text: string): Segment[] {
  return [{ text: `Not written yet: ${text}`, strong: false }];
}

/** The sentence without its bold marks. Not written yet. */
export function plainText(text: string): string {
  return `Not written yet: ${text}`;
}
