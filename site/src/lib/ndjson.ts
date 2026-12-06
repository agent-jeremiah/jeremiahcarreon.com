// Lines of JSON, one per line, as the chat Worker streams them to /create.
// A chunk of the stream can end anywhere: in the middle of a line, or in
// the middle of a letter's bytes. The reader keeps what is left over until
// the rest comes, and hands on each whole line as soon as it has one.

/** A reader that takes chunks and gives whole lines. */
export function lineReader() {
  const decoder = new TextDecoder("utf-8");
  let rest = "";
  const take = (text: string, last: boolean): string[] => {
    rest += text;
    const parts = rest.split("\n");
    rest = last ? "" : (parts.pop() ?? "");
    return parts
      .map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line))
      .filter((line) => line.trim() !== "");
  };
  return {
    /** The whole lines this chunk finishes. */
    push: (chunk: Uint8Array): string[] =>
      take(decoder.decode(chunk, { stream: true }), false),
    /** Whatever is left once the stream has ended. */
    end: (): string[] => take(decoder.decode(), true),
  };
}

/** Reads a stream to its end, handing on each line as it arrives. */
export async function readLines(
  body: ReadableStream<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const lines = lineReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const line of lines.push(value)) onLine(line);
  }
  for (const line of lines.end()) onLine(line);
}
