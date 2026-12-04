/**
 * Breaks text into lines no longer than the width, at spaces only. A word
 * longer than the width gets a line of its own, unbroken. Length is
 * counted in characters, so an em dash is one.
 */
export function wrap(text: string, width: number): string[] {
  const lengthOf = (part: string) => Array.from(part).length;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line !== "" && lengthOf(line) + 1 + lengthOf(word) > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}
