import { describe, expect, test } from "vitest";
import { ERROR_TEXT, parseEvent, prepareSend, settleTalk } from "./create-chat";
import { KEY_REFUSAL } from "./key-shapes";

describe("reading one line of the stream", () => {
  test("reads each kind of line the contract names", () => {
    expect(parseEvent('{"type":"start","mode":"recorded"}')).toEqual({
      type: "start",
      mode: "recorded",
    });
    expect(parseEvent('{"type":"start","mode":"live"}')).toEqual({
      type: "start",
      mode: "live",
    });
    expect(parseEvent('{"type":"text","text":"Hi."}')).toEqual({
      type: "text",
      text: "Hi.",
    });
    expect(
      parseEvent(
        '{"type":"tool","phase":"start","call":"c1","tool":"check_scene"}',
      ),
    ).toEqual({
      type: "tool",
      phase: "start",
      call: "c1",
      tool: "check_scene",
    });
    expect(
      parseEvent(
        '{"type":"tool","phase":"end","call":"c1","tool":"check_scene","ok":false,"note":"3 problems"}',
      ),
    ).toEqual({
      type: "tool",
      phase: "end",
      call: "c1",
      tool: "check_scene",
      ok: false,
      note: "3 problems",
    });
    expect(
      parseEvent(
        '{"type":"script","script":{"cast":[]},"link":"https://jeremiahcarreon.com/create#scene=e30"}',
      ),
    ).toEqual({
      type: "script",
      script: { cast: [] },
      link: "https://jeremiahcarreon.com/create#scene=e30",
    });
    // Direction/20, fix B: a change's caption, in the visitor's words.
    expect(
      parseEvent(
        '{"type":"script","script":{"cast":[]},"link":"https://jeremiahcarreon.com/create#scene=e30","caption":"Now the fax sends it"}',
      ),
    ).toEqual({
      type: "script",
      script: { cast: [] },
      link: "https://jeremiahcarreon.com/create#scene=e30",
      caption: "Now the fax sends it",
    });
    // A caption that is not words is dropped, and the script is still read.
    expect(
      parseEvent(
        '{"type":"script","script":{"cast":[]},"link":"https://jeremiahcarreon.com/create#scene=e30","caption":7}',
      ),
    ).toEqual({
      type: "script",
      script: { cast: [] },
      link: "https://jeremiahcarreon.com/create#scene=e30",
    });
    expect(parseEvent('{"type":"suggest","replies":["Yes."]}')).toEqual({
      type: "suggest",
      replies: ["Yes."],
    });
    expect(parseEvent('{"type":"done"}')).toEqual({ type: "done" });
    expect(
      parseEvent('{"type":"stop","reason":"day","text":"Closed today."}'),
    ).toEqual({ type: "stop", reason: "day", text: "Closed today." });
    expect(parseEvent(`{"type":"error","text":"${ERROR_TEXT}"}`)).toEqual({
      type: "error",
      text: ERROR_TEXT,
    });
  });

  test("keeps only the fields the contract names", () => {
    expect(
      parseEvent('{"type":"text","text":"Hi.","html":"<b>x</b>"}'),
    ).toEqual({ type: "text", text: "Hi." });
  });

  test("gives nothing for a line that is not one", () => {
    for (const line of [
      "",
      "not json",
      "[]",
      "null",
      '{"type":"shout","text":"x"}',
      '{"type":"text","text":3}',
      '{"type":"start","mode":"loud"}',
      '{"type":"tool","phase":"middle","call":"c1","tool":"t"}',
      '{"type":"tool","phase":"end","call":"c1","tool":"t","ok":"yes","note":""}',
      '{"type":"script","script":[],"link":""}',
      '{"type":"suggest","replies":[1]}',
      '{"type":"stop","reason":"day"}',
    ]) {
      expect(parseEvent(line), line).toBeUndefined();
    }
  });
});

describe("a message, checked before it is sent", () => {
  test("a message shaped like a key is held back, with the reason, and the talk is unchanged", () => {
    const talk = [{ role: "visitor" as const, text: "We fax letters." }];
    for (const message of [
      "my key is sk-live-4f9a8b7c6d5e4f3a2b1c",
      "password: hunter22",
      "AKIAABCDEFGHIJKLMNOP",
    ]) {
      expect(prepareSend(message, talk, null), message).toEqual({
        send: false,
        say: KEY_REFUSAL,
      });
    }
    expect(talk).toEqual([{ role: "visitor", text: "We fax letters." }]);
  });

  test("an empty message is not sent, and nothing is said", () => {
    expect(prepareSend("   \n ", [], null)).toEqual({ send: false, say: "" });
  });

  test("a good message goes last in the talk, with the last script, as the contract says", () => {
    const talk = [
      { role: "visitor" as const, text: "We fax referral letters by hand." },
      { role: "chat" as const, text: "Who signs the letter?" },
    ];
    const script = { cast: [{ id: "a", object: "robot", label: "The agent" }] };
    const ready = prepareSend("  Dr. Sample signs. ", talk, script);
    expect(ready.send).toBe(true);
    if (!ready.send) return;
    expect(ready.talk).toEqual([
      ...talk,
      { role: "visitor", text: "Dr. Sample signs." },
    ]);
    expect(JSON.parse(ready.body)).toEqual({
      talk: [...talk, { role: "visitor", text: "Dr. Sample signs." }],
      script,
    });
    // The talk given is not changed. The new one is a copy.
    expect(talk).toHaveLength(2);
  });

  test("the first message sends no script", () => {
    const ready = prepareSend("We count stock by hand.", [], null);
    expect(ready.send && JSON.parse(ready.body)).toEqual({
      talk: [{ role: "visitor", text: "We count stock by hand." }],
      script: null,
    });
  });

  test("a number or a tracking code is not taken for a key", () => {
    expect(
      prepareSend("We ship 40 orders a day, like 1Z999AA1.", [], null).send,
    ).toBe(true);
  });
});

describe("the talk, once a turn ends", () => {
  const asked = [
    { role: "visitor" as const, text: "We fax letters." },
    { role: "chat" as const, text: "Who signs?" },
    { role: "visitor" as const, text: "A doctor." },
  ];

  test("a reply that ends well joins the talk as the chat's words", () => {
    expect(settleTalk(asked, "Thanks. Here it is.", "done")).toEqual([
      ...asked,
      { role: "chat", text: "Thanks. Here it is." },
    ]);
  });

  test("a turn stopped or failed before any words drops the visitor's message, so it can be sent again", () => {
    expect(settleTalk(asked, "", "stop")).toEqual(asked.slice(0, 2));
    expect(settleTalk(asked, "", "error")).toEqual(asked.slice(0, 2));
  });

  test("a turn cut off after some words keeps them", () => {
    expect(settleTalk(asked, "Let me look.", "error")).toEqual([
      ...asked,
      { role: "chat", text: "Let me look." },
    ]);
  });
});
