import { describe, expect, test } from "vitest";
import { demo } from "../lib/prior-auth-demo";
import { openingPose, poseAt, poseInFailure, type Pose } from "../lib/stage";
import {
  ALERT,
  FORMS,
  OUTS,
  scene,
  SCREEN,
  STATIONS,
  VALUES,
  VIEW,
} from "./prior-authorization";

// The prior authorization job, as a scene on the stage. The owner's yes,
// on 6 December 2026, to bigger changes: one job the eye can follow, a
// camera, real values that move, and a machine that is the control.

const at = (id: string) => demo.steps.findIndex((step) => step.id === id);
const pose = (id: string) => poseAt(scene, at(id));
const part = (poses: Record<string, Pose>, name: string): Pose => {
  if (!Object.hasOwn(poses, name)) {
    throw new Error(`The scene has no ${name}.`);
  }
  return poses[name];
};

/** Where the camera points: the drawing's x at the middle of the view. */
const aimOf = (camera: Pose) => (VIEW.x - camera.dx) / camera.s;

describe("the prior authorization scene", () => {
  test("has the five stations of the mock, left to right", () => {
    expect(scene.stations.map((one) => [one.id, one.label])).toEqual([
      ["desk", "Front desk"],
      ["ehr", "The EHR"],
      ["agent", "The agent"],
      ["letter", "The letter"],
      ["out", "Mail, fax, or email"],
    ]);
  });

  test("has one step for each step of the flow, in the same order, each at its station", () => {
    expect(scene.steps.map((step) => step.id)).toEqual(
      demo.steps.map((step) => step.id),
    );
    expect(scene.steps.map((step) => step.station)).toEqual([
      "desk",
      "ehr",
      "agent",
      "agent",
      "letter",
      "out",
    ]);
  });

  test("each pose names a part the scene has", () => {
    const parts = Object.keys(scene.parts);
    const named = [
      ...scene.steps.flatMap((step) => Object.keys(step.pose)),
      ...Object.values(scene.sends).flatMap((frames) =>
        frames.flatMap((frame) => Object.keys(frame.pose)),
      ),
      ...Object.keys(scene.opening ?? {}),
    ];
    for (const name of named) expect(parts, name).toContain(name);
  });
});

describe("one job, travelling the whole machine", () => {
  test("the job is at the station that is working, at every step", () => {
    for (const step of scene.steps) {
      const station = STATIONS[step.station as keyof typeof STATIONS];
      expect(part(poseAt(scene, at(step.id)), "job").dx, step.id).toBe(
        station - STATIONS.desk,
      );
    }
  });

  test("it changes form as it goes: a slip, the record, the record marked, the letter, an envelope", () => {
    const shown = (id: string) =>
      FORMS.filter((form) => part(pose(id), form).o === 1);
    expect(shown("press")).toEqual(["slip"]);
    expect(shown("request")).toEqual(["slip"]);
    expect(shown("answer")).toEqual(["record"]);
    expect(shown("pick")).toEqual(["record", "marks"]);
    expect(shown("letter")).toEqual(["letterform"]);
    expect(shown("send")).toEqual(["envelope"]);
  });

  test("the letter is written line by line, as pen strokes", () => {
    const lines = Object.keys(scene.parts).filter((one) =>
      one.startsWith("line"),
    );
    expect(lines.length).toBeGreaterThanOrEqual(5);
    for (const line of lines) {
      expect(part(pose("pick"), line).d, line).toBe(0);
      expect(part(pose("letter"), line).d, line).toBe(1);
    }
    const delays = lines.map(
      (line) => scene.steps[at("letter")]?.delays?.[line] ?? 0,
    );
    expect(new Set(delays).size).toBe(lines.length);
  });
});

describe("real values move", () => {
  test("the values are the sample record's own", () => {
    const record = demo.record.map((field) => field.value);
    for (const value of VALUES) {
      expect(
        record.some((one) => one.startsWith(value.text)),
        value.text,
      ).toBe(true);
    }
    expect(VALUES.map((value) => value.text)).toEqual([
      "Pat Example",
      "SAMPLE-0001",
      "Medication A",
    ]);
  });

  test("they lift out of the record when the fields are picked, one after another", () => {
    for (const value of VALUES) {
      expect(part(pose("answer"), value.part).o, value.part).toBe(0);
      const picked = part(pose("pick"), value.part);
      expect(picked.o, value.part).toBe(1);
      expect(picked.dx, value.part).toBeGreaterThan(0);
    }
    const delays = VALUES.map(
      (value) => scene.steps[at("pick")]?.delays?.[value.part] ?? 0,
    );
    expect(new Set(delays).size).toBe(VALUES.length);
  });

  test("they drop into the letter's blanks at the letter, and are sent with it", () => {
    for (const value of VALUES) {
      const dropped = part(pose("letter"), value.part);
      expect(dropped.dx, value.part).toBe(STATIONS.letter - STATIONS.agent);
      expect(dropped.s, value.part).toBeLessThan(1);
      expect(dropped.o, value.part).toBe(1);
      expect(part(pose("send"), value.part).o, value.part).toBe(0);
    }
  });
});

describe("the camera", () => {
  test("opens wide, on the whole machine", () => {
    expect(part(openingPose(scene), "camera")).toMatchObject({
      dx: 0,
      dy: 0,
      s: 1,
    });
  });

  test("moves in on the station that is working, at every step but the last", () => {
    for (const step of scene.steps.slice(0, -1)) {
      const camera = part(poseAt(scene, at(step.id)), "camera");
      const station = STATIONS[step.station as keyof typeof STATIONS];
      expect(camera.s, step.id).toBeGreaterThan(1.3);
      expect(aimOf(camera), step.id).toBeCloseTo(station, 0);
    }
  });

  test("pulls back at the end, on the writing desk and the three ways out", () => {
    const end = part(pose("send"), "camera");
    for (const step of scene.steps.slice(0, -1)) {
      const camera = part(poseAt(scene, at(step.id)), "camera");
      expect(end.s, step.id).toBeLessThan(camera.s);
    }
    // From the letter on, a wide screen shows the scene beside the
    // letter, about as wide as it is tall. So the end is framed for a
    // view as wide as the screen is tall.
    const half = SCREEN.height / 2 / end.s;
    for (const x of [STATIONS.letter, OUTS.mailbox, OUTS.fax, OUTS.inbox]) {
      expect(Math.abs(x - aimOf(end)), String(x)).toBeLessThan(half);
    }
  });
});

describe("the three ways out", () => {
  const ends = (name: "mail" | "fax" | "email") =>
    scene.sends[name].at(-1)?.pose ?? {};

  test("are mail, fax, and email, and each starts again from the letter", () => {
    expect(Object.keys(scene.sends)).toEqual(["mail", "fax", "email"]);
    for (const frames of Object.values(scene.sends)) {
      const first = frames.at(0);
      expect(first?.pose.job).toMatchObject({
        dx: STATIONS.letter - STATIONS.desk,
        o: 1,
      });
      expect(first?.pose.letterform).toMatchObject({ o: 1 });
    }
  });

  test("mail folds the letter into an envelope, and the envelope goes into the mailbox", () => {
    expect(ends("mail").job).toMatchObject({
      dx: OUTS.mailbox - STATIONS.desk,
    });
    expect(ends("mail").envelope).toMatchObject({ o: 0 });
    expect(ends("mail").flag).toMatchObject({ r: 60 });
  });

  test("fax feeds the page down the line, and it prints out of the far machine", () => {
    expect(ends("fax").page).toMatchObject({ o: 0 });
    expect(ends("fax").printout).toMatchObject({ o: 1 });
    expect(ends("fax").printout.dy ?? 0).toBeLessThan(-30);
  });

  test("the way out is three machines side by side: the mailbox, which is the station, a fax, and an inbox", () => {
    expect(OUTS.mailbox).toBeLessThan(OUTS.fax);
    expect(OUTS.fax).toBeLessThan(OUTS.inbox);
    expect(OUTS.mailbox).toBe(STATIONS.out);
  });

  test("email folds it into an envelope with an @, and it flies off", () => {
    expect(ends("email").job).toMatchObject({ o: 0 });
    expect(ends("email").job.dy ?? 0).toBeLessThan(0);
  });

  test("the camera goes along with each, and ends on the way out", () => {
    for (const [name, frames] of Object.entries(scene.sends)) {
      const cameras = frames.flatMap((frame) =>
        Object.hasOwn(frame.pose, "camera") ? [frame.pose.camera] : [],
      );
      expect(cameras.length, name).toBeGreaterThanOrEqual(2);
      const last = { ...{ dx: 0, dy: 0, s: 1 }, ...cameras.at(-1) };
      expect(aimOf(last as Pose), name).toBeCloseTo(STATIONS.out, 0);
    }
  });
});

// From his word on 6 December 2026: monitoring, with alerts for errors on
// different channels. A watcher follows each step. In a failing run, the
// EHR gives no answer, the watcher catches it, one alert goes out on
// Slack, email, and text, and then the step is tried again and works.
describe("a failing run", () => {
  const failure = scene.failure;
  if (failure === undefined) throw new Error("The scene has no failing run.");
  const beat = (index: number) => poseInFailure(scene, index);
  const ALERTS = ["alert-slack", "alert-email", "alert-text"];

  test("goes wrong when the EHR is asked", () => {
    expect(failure.at).toBe("request");
  });

  test("says what happens at each beat", () => {
    expect(failure.beats.map((one) => one.caption)).toEqual([
      "The EHR gives no answer.",
      "The watcher sees the step is stuck.",
      "An alert goes out on Slack, email, and text.",
      "The step is tried again, and the EHR answers.",
    ]);
  });

  test("the job is marked stuck, then the watcher turns to its alert", () => {
    expect(part(beat(0), "stuck").o).toBe(1);
    expect(part(beat(0), "alarm").o).toBe(0);
    expect(part(beat(1), "alarm").o).toBe(1);
    expect(part(beat(1), "watch-stuck").o).toBe(1);
    expect(part(beat(1), "watch-ok").o).toBe(0);
  });

  test("the alert lands on all three channels at once, and not before", () => {
    for (const name of ALERTS) {
      expect(part(beat(1), name).o, name).toBe(0);
      expect(part(beat(2), name).o, name).toBe(1);
    }
  });

  test("after the retry, nothing is stuck and the alerts are gone", () => {
    const end = beat(failure.beats.length - 1);
    for (const name of [...ALERTS, "stuck", "alarm", "watch-stuck"]) {
      expect(part(end, name).o, name).toBe(0);
    }
    expect(part(end, "watch-ok").o).toBe(1);
    for (const name of [...ALERTS, "stuck", "alarm"]) {
      expect(part(pose("answer"), name).o, name).toBe(0);
    }
  });

  test("the alert names the stuck step and says no number", () => {
    const title = demo.steps.find((step) => step.id === failure.at)?.title;
    expect(title).toBeDefined();
    expect(ALERT.join(" ")).toContain(title ?? "");
    expect(ALERT.join(" ")).not.toMatch(/[0-9]/);
  });
});

describe("the watcher", () => {
  test("lights one more light at each step, and none ahead of the job", () => {
    demo.steps.forEach((step, index) => {
      const poses = pose(step.id);
      demo.steps.forEach((_, light) => {
        const lit = part(poses, `watch${String(light + 1)}`).o === 1;
        expect(lit, `${step.id}, light ${String(light + 1)}`).toBe(
          light <= index,
        );
      });
    });
  });

  test("says all is well on a normal run", () => {
    for (const step of demo.steps) {
      expect(part(pose(step.id), "watch-ok").o, step.id).toBe(1);
      expect(part(pose(step.id), "watch-stuck").o, step.id).toBe(0);
    }
  });
});
