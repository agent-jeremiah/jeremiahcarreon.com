import { describe, expect, test } from "vitest";
import { demo } from "../lib/prior-auth-demo";
import {
  durationOf,
  HOLD,
  openingPose,
  poseAt,
  poseInTrouble,
  troubleOf,
  type Frame,
  type Pose,
} from "../lib/stage";
import {
  ALERT,
  STOPPED,
  CHIPS,
  scene,
  SEND_TAPE,
  STATIONS,
} from "./prior-authorization";

// The prior authorization job, second pass: the storyboard of 6 December
// 2026 in direction/01-prior-authorization.md. Seven beats, a beacon that
// watches, a ledger tape, four troubles, and three ways out that are the
// objects themselves.

const at = (id: string) => demo.steps.findIndex((step) => step.id === id);
const pose = (id: string) => poseAt(scene, at(id));
const part = (poses: Record<string, Pose>, name: string): Pose => {
  if (!Object.hasOwn(poses, name)) {
    throw new Error(`The scene has no ${name}.`);
  }
  return poses[name];
};
/** The camera's pose is a shot: a box of the drawing to keep whole. */
const boxOf = (camera: Pose) => ({
  x: camera.dx,
  y: camera.dy,
  width: camera.s,
  height: camera.sx,
});
const framesOf = (id: string): Frame[] =>
  scene.steps.find((step) => step.id === id)?.frames ?? [];

describe("the cast", () => {
  test("stands left to right on the floor: the desk, the EHR, the agent, the writing desk, the way out", () => {
    expect(scene.stations.map((one) => one.id)).toEqual([
      "desk",
      "ehr",
      "agent",
      "letter",
      "out",
    ]);
    const xs = scene.stations.map(
      (one) => STATIONS[one.id as keyof typeof STATIONS],
    );
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("the four chips are the values the letter needs", () => {
    expect(CHIPS.map((chip) => chip.text)).toEqual([
      "Pat Example",
      "SAMPLE-0001",
      "Medication A",
      "Tried first: B and C",
    ]);
  });
});

describe("the main run", () => {
  test("has the seven steps of the flow, each at its station", () => {
    expect(scene.steps.map((step) => step.id)).toEqual(
      demo.steps.map((step) => step.id),
    );
    expect(scene.steps.map((step) => step.station)).toEqual([
      "desk",
      "ehr",
      "agent",
      "agent",
      "letter",
      "letter",
      "out",
    ]);
  });

  test("each beat moves for about 2.5 to 3 seconds", () => {
    for (const step of scene.steps) {
      const time = durationOf(step.frames ?? []);
      expect(time, step.id).toBeGreaterThanOrEqual(2300);
      expect(time, step.id).toBeLessThanOrEqual(3100);
    }
  });

  test("takes 20 to 24 seconds in all", () => {
    const total = scene.steps.reduce(
      (sum, step) => sum + durationOf(step.frames ?? []) + HOLD,
      0,
    );
    expect(total).toBeGreaterThanOrEqual(20000);
    expect(total).toBeLessThanOrEqual(24000);
  });

  test("prints one short line on the tape at each step, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Request made."],
      ["Asked the EHR."],
      ["Got the record."],
      ["Picked 4 fields."],
      ["Drafted the letter."],
      ["Signed by a person."],
      ["Sent by mail."],
    ]);
  });

  test("the job is in sight at every step until it is sent, but while the EHR has it in its drawer", () => {
    for (const step of demo.steps.slice(0, -1)) {
      if (step.id === "request") continue;
      expect(part(pose(step.id), "job").o, step.id).toBe(1);
    }
    expect(part(pose("request"), "drawer1").dx).toBe(0);
    expect(part(pose("send"), "job").o).toBe(0);
  });

  test("the job travels on an arc: whenever it crosses, it lifts above both ends", () => {
    for (const step of scene.steps) {
      const frames = step.frames ?? [];
      let now = part(poseAt(scene, at(step.id) - 1), "job");
      let lifted = false;
      for (const frame of frames) {
        const next = { ...now, ...frame.pose.job };
        if (Math.abs(next.dx - now.dx) >= 40) {
          // A crossing ends a lift that started above the line.
          lifted = lifted || next.dy < now.dy;
        }
        now = next;
      }
      const start = part(poseAt(scene, at(step.id) - 1), "job");
      if (Math.abs(now.dx - start.dx) >= 100) {
        expect(lifted, step.id).toBe(true);
      }
    }
  });

  test("the button is pressed, the drawer opens, and the robot looks", () => {
    const press = framesOf("press");
    expect(
      press.some(
        (one) =>
          Object.hasOwn(one.pose, "button") && (one.pose.button.s ?? 1) < 1,
      ),
    ).toBe(true);
    const request = framesOf("request");
    expect(
      request.some(
        (one) =>
          Object.hasOwn(one.pose, "drawer1") && (one.pose.drawer1.dx ?? 0) > 0,
      ),
    ).toBe(true);
    expect(part(pose("request"), "drawer1").dx).toBe(0);
    const answer = framesOf("answer");
    expect(answer.some((one) => Object.hasOwn(one.pose, "pupils"))).toBe(true);
  });

  test("four chips lift off the record and drop into the letter's blanks", () => {
    for (const [index] of CHIPS.entries()) {
      const name = `chip${String(index + 1)}`;
      expect(part(pose("answer"), name).o, name).toBe(0);
      expect(part(pose("pick"), name).o, name).toBe(1);
      expect(part(pose("letter"), `blank${String(index + 1)}`).o, name).toBe(0);
    }
  });

  test("the letter waits for a person, and a person signs it", () => {
    expect(part(pose("letter"), "tag-waiting").o).toBe(1);
    expect(part(pose("letter"), "signature").d).toBe(0);
    expect(part(pose("sign"), "signature").d).toBe(1);
    expect(part(pose("sign"), "tag-waiting").o).toBe(0);
    expect(part(pose("sign"), "tag-signed").o).toBe(1);
  });

  test("on its own, the run mails it: into the slot, and the flag goes up", () => {
    expect(part(pose("send"), "flag").r).not.toBe(0);
    expect(part(pose("send"), "note-mail").o).toBe(1);
  });
});

describe("the camera", () => {
  test("opens wide, with every station in view", () => {
    const wide = boxOf(part(openingPose(scene), "camera"));
    for (const x of Object.values(STATIONS)) {
      expect(x).toBeGreaterThan(wide.x - wide.width / 2);
      expect(x).toBeLessThan(wide.x + wide.width / 2);
    }
  });

  test("is close on the working station at each step, with it in the middle", () => {
    for (const step of scene.steps) {
      const close = boxOf(part(pose(step.id), "camera"));
      const x = STATIONS[step.station as keyof typeof STATIONS];
      expect(close.width, step.id).toBeLessThan(900);
      expect(Math.abs(close.x - x), step.id).toBeLessThanOrEqual(130);
    }
  });
});

describe("the five troubles", () => {
  test("are the five claims, each a button", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([
      // From direction/11: two troubles, not one bent to fit the other.
      ["ehr-slow", "The EHR is slow", "request", "answer"],
      ["ehr-down", "The EHR is down", "request", undefined],
      ["sent-twice", "Sent twice", "press", "answer"],
      ["wrong-person", "The wrong person", "press", undefined],
      ["missing-field", "A field is missing", "pick", undefined],
    ]);
  });

  test("say what happens, beat by beat", () => {
    const captions = (id: string) =>
      troubleOf(scene, id).beats.map((beat) => beat.caption);
    expect(captions("ehr-slow")).toEqual([
      "The EHR gives no answer.",
      "The watcher sees it and sends the alert.",
      "It tries again, and the EHR answers.",
    ]);
    expect(captions("ehr-down")).toEqual([
      "The EHR gives no answer.",
      "The watcher sees it and sends the alert.",
      "It tries again. Still no answer.",
      "It stops and tells a person. It does not keep trying forever.",
    ]);
    expect(captions("sent-twice")).toEqual([
      "The same request arrives twice.",
      "It is answered once.",
    ]);
    expect(captions("wrong-person")).toEqual([
      "This person may not send letters.",
      "The platform says no. The agent is never asked.",
    ]);
    expect(captions("missing-field")).toEqual([
      "A field is missing.",
      "It stops and asks a person. It does not guess.",
    ]);
  });

  test("print on the tape, adding lines and never changing one", () => {
    const tape = (id: string) =>
      troubleOf(scene, id).beats.flatMap((beat) => beat.tape ?? []);
    expect(tape("ehr-slow")).toEqual([
      "No answer.",
      "Alert sent: Slack, email, text.",
      "Tried again.",
    ]);
    expect(tape("ehr-down")).toEqual([
      "No answer.",
      "Alert sent: Slack, email, text.",
      "Tried again. No answer.",
      "Stopped. A person was told.",
    ]);
    expect(tape("sent-twice")).toEqual([
      "Request made.",
      "Same request again. Not run twice.",
    ]);
    expect(tape("wrong-person")).toEqual(["Refused: not allowed."]);
    expect(tape("missing-field")).toEqual([
      "Missing: what was tried first.",
      "Sent to a person.",
    ]);
  });

  test("one that goes on leaves every part where the normal run has it", () => {
    for (const trouble of scene.troubles ?? []) {
      if (trouble.goOn === undefined) continue;
      const end = poseInTrouble(scene, trouble.id, trouble.beats.length - 1);
      const normal = poseAt(scene, at(trouble.goOn) - 1);
      for (const [name, one] of Object.entries(normal)) {
        expect(end[name], `${trouble.id}: ${name}`).toEqual(one);
      }
    }
  });

  test("the EHR is slow: the beacon turns, the alert lands on three devices, and it all clears in nine seconds or less", () => {
    const trouble = troubleOf(scene, "ehr-slow");
    const time = trouble.beats.reduce(
      (sum, beat) => sum + durationOf(beat.frames ?? []) + HOLD,
      0,
    );
    expect(time).toBeLessThanOrEqual(9000);
    const alert = poseInTrouble(scene, "ehr-slow", 1);
    expect(part(alert, "beacon-red").o).toBe(1);
    for (const device of ["dev-slack", "dev-email", "dev-text"]) {
      expect(part(alert, device).o, device).toBe(1);
    }
    const stuck = poseInTrouble(scene, "ehr-slow", 0);
    expect(part(stuck, "drawer1").dx).toBe(0);
    expect(part(stuck, "stuck").o).toBe(1);
  });

  test("the EHR is down: the second try fails too, the ring fills again and stays red, the slip stays out, a second alert goes out, and the beacon stays red", () => {
    const retry = poseInTrouble(scene, "ehr-down", 2);
    expect(part(retry, "ring-fill").d).toBe(1);
    expect(part(retry, "ring-red").o).toBe(1);
    expect(part(retry, "stuck").o).toBe(1);
    // The slip stays outside the drawer, where it waited.
    expect(part(retry, "job").o).toBe(1);
    expect(part(retry, "job")).toEqual(
      part(poseInTrouble(scene, "ehr-down", 0), "job"),
    );
    const stopped = poseInTrouble(scene, "ehr-down", 3);
    expect(part(stopped, "beacon-red").o).toBe(1);
    expect(part(stopped, "ring-red").o).toBe(1);
    for (const device of ["dev-slack", "dev-email", "dev-text"]) {
      expect(part(stopped, device).o, device).toBe(1);
      // The second alert's words cover the first's.
      expect(part(stopped, device.replace("dev-", "then-")).o, device).toBe(1);
    }
    // The first alert does not show the second's words.
    const first = poseInTrouble(scene, "ehr-down", 1);
    expect(part(first, "then-slack").o).toBe(0);
  });

  test("the second alert says a person needs to finish it, and says no number", () => {
    expect(STOPPED).toEqual([
      "Stopped: Ask the EHR.",
      "A person needs",
      "to finish it.",
    ]);
    expect(STOPPED.join(" ")).toBe(
      "Stopped: Ask the EHR. A person needs to finish it.",
    );
    expect(STOPPED.join(" ")).not.toMatch(/[0-9]/);
  });

  test("the alert names the stuck step, and says no number", () => {
    expect(ALERT).toEqual(["Stuck: Ask the EHR.", "Trying again."]);
    expect(ALERT.join(" ")).not.toMatch(/[0-9]/);
  });

  test("sent twice: two slips leave, the second is stamped and fades, one job goes on", () => {
    const first = poseInTrouble(scene, "sent-twice", 0);
    expect(part(first, "job").o).toBe(1);
    expect(part(first, "slip2").o).toBe(1);
    const stamped = troubleOf(scene, "sent-twice").beats[1]?.frames ?? [];
    expect(
      stamped.some(
        (one) => Object.hasOwn(one.pose, "seen") && one.pose.seen.o === 1,
      ),
    ).toBe(true);
    const second = poseInTrouble(scene, "sent-twice", 1);
    expect(part(second, "slip2").o).toBe(0);
  });

  test("the wrong person: refused at the desk, and the robot never wakes", () => {
    const trouble = troubleOf(scene, "wrong-person");
    trouble.beats.forEach((_, index) => {
      const now = poseInTrouble(scene, "wrong-person", index);
      expect(part(now, "eyes-shut").o, String(index)).toBe(1);
      expect(part(now, "job").dx, String(index)).toBe(0);
    });
    expect(part(poseInTrouble(scene, "wrong-person", 0), "guest").o).toBe(1);
  });

  test("a field is missing: three chips lift, not four, and the record goes to review, not to the letter", () => {
    const end = poseInTrouble(scene, "missing-field", 1);
    expect(part(end, "chip1").o).toBe(1);
    expect(part(end, "chip2").o).toBe(1);
    expect(part(end, "chip3").o).toBe(1);
    expect(part(end, "chip4").o).toBe(0);
    expect(part(end, "needs-person").o).toBe(1);
    expect(part(end, "letterform").o).toBe(0);
    expect(part(end, "job").dx).toBeGreaterThan(
      part(poseAt(scene, at("answer")), "job").dx,
    );
  });
});

describe("the three ways out", () => {
  const ends = (way: "mail" | "fax" | "email") => {
    const poses = poseAt(scene, at("sign"));
    for (const frame of scene.sends[way]) {
      for (const [name, change] of Object.entries(frame.pose)) {
        poses[name] = { ...part(poses, name), ...change };
      }
    }
    return poses;
  };

  test("are mail, fax, and email, each with its tape line", () => {
    expect(Object.keys(scene.sends)).toEqual(["mail", "fax", "email"]);
    expect(SEND_TAPE).toEqual({
      mail: "Sent by mail.",
      fax: "Sent by fax.",
      email: "Sent by email.",
    });
  });

  test("each ends by saying nothing was sent, under its own object", () => {
    expect(part(ends("mail"), "note-mail").o).toBe(1);
    expect(part(ends("fax"), "note-fax").o).toBe(1);
    expect(part(ends("email"), "note-email").o).toBe(1);
  });

  test("mail puts up the flag, fax shows a tick, email lights the inbox", () => {
    expect(part(ends("mail"), "flag").r).not.toBe(0);
    expect(part(ends("fax"), "tick").o).toBe(1);
    expect(part(ends("email"), "inbox-dot").o).toBe(1);
  });
});
