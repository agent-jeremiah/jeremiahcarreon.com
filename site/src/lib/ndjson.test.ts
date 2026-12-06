import { describe, expect, test } from "vitest";
import { lineReader, readLines } from "./ndjson";

const bytes = (text: string) => new TextEncoder().encode(text);

/** A stream that gives these chunks, one at a time. */
const streamOf = (chunks: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

describe("the line reader", () => {
  test("gives each whole line in a chunk, in order", () => {
    const reader = lineReader();
    expect(reader.push(bytes('{"a":1}\n{"b":2}\n'))).toEqual([
      '{"a":1}',
      '{"b":2}',
    ]);
    expect(reader.end()).toEqual([]);
  });

  test("holds a line split across chunks until its end comes", () => {
    const reader = lineReader();
    expect(reader.push(bytes('{"type":"te'))).toEqual([]);
    expect(reader.push(bytes('xt","text":"Hi"}\n{"type"'))).toEqual([
      '{"type":"text","text":"Hi"}',
    ]);
    expect(reader.push(bytes(':"done"}\n'))).toEqual(['{"type":"done"}']);
  });

  test("puts back a letter whose bytes are cut across two chunks", () => {
    const whole = bytes('{"text":"Café ✓"}\n');
    // The check mark is three bytes. Cut in its middle.
    const cut = whole.length - 4;
    const reader = lineReader();
    expect(reader.push(whole.slice(0, cut))).toEqual([]);
    expect(reader.push(whole.slice(cut))).toEqual(['{"text":"Café ✓"}']);
  });

  test("gives a last line with no newline at the end", () => {
    const reader = lineReader();
    expect(reader.push(bytes('{"a":1}\n{"b":2}'))).toEqual(['{"a":1}']);
    expect(reader.end()).toEqual(['{"b":2}']);
  });

  test("drops empty lines and a carriage return before a newline", () => {
    const reader = lineReader();
    expect(reader.push(bytes('{"a":1}\r\n\n\n{"b":2}\r\n'))).toEqual([
      '{"a":1}',
      '{"b":2}',
    ]);
  });
});

describe("reading a stream", () => {
  test("hands each line on as it arrives, cut wherever the chunks fall", async () => {
    const text =
      '{"type":"start","mode":"recorded"}\n{"type":"text","text":"One"}\n{"type":"done"}\n';
    const all = bytes(text);
    // Every way to cut the stream in two gives the same three lines.
    for (let cut = 1; cut < all.length; cut += 1) {
      const seen: string[] = [];
      await readLines(streamOf([all.slice(0, cut), all.slice(cut)]), (line) => {
        seen.push(line);
      });
      expect(seen, `cut at ${String(cut)}`).toEqual(text.trim().split("\n"));
    }
  });

  test("hands on a line before the stream has ended", async () => {
    let more: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        more = controller;
      },
    });
    const seen: string[] = [];
    const done = readLines(stream, (line) => {
      seen.push(line);
    });
    more?.enqueue(bytes('{"type":"text","text":"Early"}\n'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(seen).toEqual(['{"type":"text","text":"Early"}']);
    more?.enqueue(bytes('{"type":"done"}'));
    more?.close();
    await done;
    expect(seen).toEqual(['{"type":"text","text":"Early"}', '{"type":"done"}']);
  });
});
