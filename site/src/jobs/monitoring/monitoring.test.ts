import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildItems } from "../../data/build-items";
import { FOLDERS, stillOf } from "../../kit/folders";
import {
  BOLTS,
  DEVICES,
  FLOOR,
  KIT as SHARED,
  type KitObject,
} from "../../kit/kit";
import { compileJob, kitFor, layout, VERBS } from "../../kit/script";
import { pictureFor } from "../../lib/link-preview";
import {
  durationOf,
  HOLD,
  poseAt,
  type Frame,
  type Pose,
} from "../../lib/stage";
import { SWITCHES } from "../../switches";
import job from "./job";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";

// Monitoring and observability, as a script: the storyboard in
// direction/02, section "06. Monitoring and observability". A suggested
// scene. He has not described this job yet. Three services send their
// heartbeats to a dashboard wall. One goes past its limit. The alert goes
// out, someone on call takes it, the cause is found in the logs, and it
// clears. This job has no robot, since there is no AI in it, and no
// "Break it", since the job is the trouble.

const scene = compileJob(job);
/** The full kit for its script: the shared kit, and its own objects. */
const KIT = kitFor(job);
const objectOf = (name: string): KitObject => {
  if (!Object.hasOwn(KIT, name)) throw new Error(`The kit has no ${name}.`);
  return KIT[name];
};
const ids = scene.steps.map((step) => step.id);
const index = (id: string) => ids.indexOf(id);
const pose = (id: string) => poseAt(scene, index(id));
const before = (id: string) => poseAt(scene, index(id) - 1);
const part = (poses: Record<string, Pose>, name: string): Pose => {
  if (!Object.hasOwn(poses, name)) {
    throw new Error(`The scene has no ${name}.`);
  }
  return poses[name];
};
const framesOf = (id: string): Frame[] =>
  scene.steps.find((step) => step.id === id)?.frames ?? [];
/** The index of the first frame of a beat that sets a part's value just so. */
const firstFrame = (
  id: string,
  name: string,
  test: (one: Partial<Pose>) => boolean,
) =>
  framesOf(id).findIndex(
    (one) => Object.hasOwn(one.pose, name) && test(one.pose[name]),
  );
const places = layout(script.cast, KIT);
const placeOf = (id: string) => {
  const place = places.find((one) => one.id === id);
  if (place === undefined) throw new Error(`No station ${id}.`);
  return place;
};
const RACK = OBJECTS["service-rack"];
const WALL = OBJECTS["dashboard-wall"];
const PHONE = OBJECTS["on-call-phone"];
/** Where the job is drawn: the rack's way in. Its moves are offsets from there. */
const born = {
  x: placeOf("services").x + RACK.points.in.x,
  y: RACK.points.in.y,
};
const worldOf = (poses: Record<string, Pose>) => ({
  x: born.x + part(poses, "job").dx,
  y: born.y + part(poses, "job").dy,
});
/** The middle of a dial, on the wall, along the floor. */
const hubOf = (at: number) => {
  const gauge = WALL.gauges.lines.at(at);
  if (gauge === undefined) throw new Error(`No dial ${String(at)}.`);
  return { x: placeOf("wall").x + gauge.x, y: gauge.y };
};
/** Service B's wire, the one this run follows. */
const B = 1;
const needleB = WALL.gauges.lines[B]?.needle ?? "";
const redB = RACK.wires.lines[B]?.red ?? "";

/** Every beat of the run: its frames, and the poses before and after it. */
const everyBeat = () =>
  scene.steps.map((step, at) => ({
    name: step.id,
    station: step.station,
    start: poseAt(scene, at - 1),
    pose: step.pose,
    frames: step.frames ?? [],
    end: poseAt(scene, at),
  }));

const NEW_OBJECTS = {
  "service-rack": "ServiceRack",
  "dashboard-wall": "DashboardWall",
  "on-call-phone": "OnCallPhone",
} as const;

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("monitoring");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("Monitoring and observability");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "monitoringScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-monitoring branch at 7d3aaaf, before the job
    // folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      ["dashboard-wall", "on-call-phone", "service-rack"].sort(),
    );
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["pulse"]);
    expect(script.job).toBe("pulse");
    // Its five verbs are its own. It changes one shared verb, alert: its
    // job is a heartbeat, so nothing is stuck.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["alert", "clear", "exceed", "find", "report", "take"].sort(),
    );
    for (const verb of ["report", "exceed", "take", "find", "clear"]) {
      expect(VERBS, verb).not.toContain(verb);
    }
    expect(VERBS).toContain("alert");
  });

  test("its link preview picture stops at the alert", () => {
    expect(job.preview).toBe("alert");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/monitoring.png",
      from: "/job/monitoring",
      step: {
        number: 3,
        caption: "The alert goes out on Slack, email, and text.",
      },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/monitoring\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. Not a real system.",
    );
    expect(script.end).toBe("Done. This is a demo, so nothing was down.");
  });

  test("names no number that was not measured, and no brand but the one word the storyboard's caption uses", () => {
    const words = [
      script.notice,
      script.end,
      ...script.alert,
      ...script.cast.map((one) => one.label),
      ...script.beats.flatMap((beat) => [
        beat.title,
        beat.caption,
        ...beat.tape,
      ]),
      ...Object.values(script.words),
    ];
    for (const one of words) {
      expect(one, one).not.toMatch(
        /[0-9]|%|ms\b|datadog|grafana|pagerduty|prometheus|opsgenie|new relic|splunk|aws|cloudwatch/i,
      );
    }
    // "Slack" is a word in the storyboard's caption, in the tape's line for
    // the alert, as in prior authorization, and the name under its alert
    // device. It is never a logo.
    const slack = words.filter((one) => /slack/i.test(one));
    expect(slack).toEqual([
      "The alert goes out on Slack, email, and text.",
      "Alert sent: Slack, email, text.",
    ]);
  });

  test("has no robot: there is no AI in this job", () => {
    for (const one of script.cast) {
      expect(one.object, one.id).not.toMatch(/robot/);
      expect(objectOf(one.object).line, one.id).not.toMatch(/robot|agent/i);
    }
  });

  test('has no "Break it": the job is the trouble', () => {
    expect(Object.hasOwn(script, "troubles")).toBe(false);
    expect(scene.troubles).toEqual([]);
  });
});

describe("the cast", () => {
  test("stands left to right: the services, the dashboard wall, and the phone of the person on call", () => {
    expect(script.cast.map((one) => [one.id, one.object, one.label])).toEqual([
      ["services", "service-rack", "Services"],
      ["wall", "dashboard-wall", "Dashboard"],
      ["phone", "on-call-phone", "On call"],
    ]);
    const xs = places.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("each object it adds is in the kit with the whole contract, and has its own drawing", () => {
    for (const [id, file] of Object.entries(NEW_OBJECTS)) {
      const object = OBJECTS[id as keyof typeof NEW_OBJECTS];
      expect(object, id).toBeDefined();
      expect(object.width, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeLessThan(object.width);
      expect(object.height, id).toBeGreaterThan(0);
      expect(Object.keys(object.points).sort(), id).toEqual(["in", "out"]);
      expect(Object.keys(object.states).sort(), id).toEqual(
        ["dimmed", "failed", "receiving", "rest", "sending", "working"].sort(),
      );
      // Each state but rest changes something it draws.
      for (const state of [
        "receiving",
        "working",
        "sending",
        "failed",
        "dimmed",
      ] as const) {
        const changes: Record<string, unknown> = object.states[state];
        expect(Object.keys(changes).length, `${id} ${state}`).toBeGreaterThan(
          0,
        );
        for (const name of Object.keys(changes)) {
          expect(Object.keys(object.parts), `${id} ${state}`).toContain(name);
        }
      }
      expect(object.line.length, id).toBeGreaterThan(20);
      expect(Array.isArray(object.slots), id).toBe(true);
      // A close shot keeps it at least half the picture's height.
      expect(object.shot.sx, id).toBeLessThanOrEqual(2 * object.height);
      expect(existsSync(join(import.meta.dirname, `${file}.astro`)), file).toBe(
        true,
      );
    }
  });

  test("each service's wire runs to its own dial on the wall, at the same height", () => {
    expect(RACK.wires.lines).toHaveLength(3);
    expect(WALL.gauges.lines).toHaveLength(3);
    for (const [at, line] of RACK.wires.lines.entries()) {
      expect(WALL.gauges.lines[at]?.y, line.light).toBe(line.y);
      expect(Object.keys(RACK.parts)).toContain(line.light);
      expect(Object.keys(RACK.parts)).toContain(line.red);
      expect(Object.keys(RACK.parts)).toContain(line.pulse);
    }
    for (const gauge of WALL.gauges.lines) {
      expect(Object.keys(WALL.parts)).toContain(gauge.needle);
      expect(Object.keys(WALL.parts)).toContain(gauge.red);
    }
    // The dials rest in their green part, short of their red part.
    expect(WALL.gauges.rest).toBeLessThan(WALL.gauges.red);
  });

  test("the words it shows are the script's: On it on the phone, and the line that lights in the log", () => {
    expect(script.words.taken).toBe("On it");
    expect(script.words.cause).toBe("Out of connections");
    expect(PHONE.slots).toContain("taken");
    expect(WALL.slots).toContain("cause");
  });
});

describe("the main run", () => {
  test("has the six beats of the storyboard, with its captions as written", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["report", "Every service reports how it is doing."],
      ["limit", "One goes past its limit."],
      ["alert", "The alert goes out on Slack, email, and text."],
      ["taken", "Someone takes it."],
      ["logs", "The cause is in the logs."],
      ["clear", "It clears."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("no caption says the same thing twice", () => {
    const captions = script.beats.map((beat) => beat.caption);
    expect(new Set(captions).size).toBe(captions.length);
    for (const caption of captions) {
      const sentences = caption.split(". ");
      expect(new Set(sentences).size, caption).toBe(sentences.length);
    }
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "wall",
      "wall",
      "wall",
      "phone",
      "wall",
      "wall",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Heartbeats in."],
      ["Service B over its limit."],
      ["Alert sent: Slack, email, text."],
      ["Taken by the person on call."],
      ["Cause found in the logs."],
      ["Cleared."],
    ]);
  });

  test("the alert says which service, and that it is over its limit", () => {
    expect(script.alert).toEqual(["Service B: too slow.", "Over its limit."]);
  });

  test("each beat moves for about 2.4 to 3.1 seconds", () => {
    for (const step of scene.steps) {
      const time = durationOf(step.frames ?? []);
      expect(time, step.id).toBeGreaterThanOrEqual(2400);
      expect(time, step.id).toBeLessThanOrEqual(3100);
    }
  });

  test("holds for 0.9 seconds at most after a beat", () => {
    expect(HOLD).toBeLessThanOrEqual(900);
  });

  test("takes 18 to 24 seconds in all", () => {
    const total = scene.steps.reduce(
      (sum, step) => sum + durationOf(step.frames ?? []) + HOLD,
      0,
    );
    expect(total).toBeGreaterThanOrEqual(18000);
    expect(total).toBeLessThanOrEqual(24000);
  });

  test("1. a pulse leaves each box, runs its wire to the wall, the dials sit steady, and the graph draws", () => {
    const frames = framesOf("report");
    // The job is the pulse from service B, and it lands in B's dial.
    expect(part(pose("report"), "pulse").o).toBe(1);
    expect(worldOf(pose("report"))).toEqual(hubOf(B));
    // The other two services send their own pulses, which cross to the wall.
    for (const [at, line] of RACK.wires.lines.entries()) {
      // Service B's wire is run by the job itself.
      if (at === B) continue;
      const shown = frames.some(
        (one) =>
          Object.hasOwn(one.pose, line.pulse) && one.pose[line.pulse].o === 1,
      );
      expect(shown, line.pulse).toBe(true);
      const far = Math.max(
        ...frames.map((one) =>
          Object.hasOwn(one.pose, line.pulse)
            ? (one.pose[line.pulse].dx ?? 0)
            : 0,
        ),
      );
      expect(far, line.pulse).toBeGreaterThan(200);
      // It goes into its dial, and out of sight.
      expect(part(pose("report"), line.pulse).o).toBe(0);
    }
    // The dials sit steady: each ends where it rests.
    for (const gauge of WALL.gauges.lines) {
      expect(part(pose("report"), gauge.needle).r).toBe(WALL.gauges.rest);
    }
    // The graph draws.
    expect(firstFrame("report", WALL.gauges.graph, (one) => one.d === 0)).toBe(
      0,
    );
    expect(part(pose("report"), WALL.gauges.graph).d).toBe(1);
  });

  test("2. one dial swings into its red part, and then that box's light goes red", () => {
    const swung = firstFrame(
      "limit",
      needleB,
      (one) => (one.r ?? 0) >= WALL.gauges.red,
    );
    const red = firstFrame("limit", redB, (one) => one.o === 1);
    expect(swung).toBeGreaterThanOrEqual(0);
    expect(red).toBeGreaterThan(swung);
    expect(part(pose("limit"), needleB).r).toBeGreaterThanOrEqual(
      WALL.gauges.red,
    );
    expect(part(pose("limit"), redB).o).toBe(1);
    // Only one goes over.
    for (const [at, gauge] of WALL.gauges.lines.entries()) {
      if (at === B) continue;
      expect(part(pose("limit"), gauge.needle).r).toBe(WALL.gauges.rest);
      expect(part(pose("limit"), RACK.wires.lines[at]?.red ?? "").o).toBe(0);
    }
    // The pulse turns to the alarm, in the dial it went over in.
    expect(part(pose("limit"), "alarm").o).toBe(1);
    expect(part(pose("limit"), "pulse").o).toBe(0);
    expect(worldOf(pose("limit"))).toEqual(hubOf(B));
    expect(part(pose("limit"), WALL.gauges.spike).d).toBe(1);
  });

  test("3. the beacon turns red, and the three bolts fly to the three alert devices", () => {
    expect(part(before("alert"), "beacon-red").o).toBe(0);
    expect(part(pose("alert"), "beacon-red").o).toBe(1);
    for (const [at, bolt] of BOLTS.entries()) {
      const device = DEVICES[at];
      const flew = firstFrame("alert", bolt, (one) => one.d === 1);
      expect(flew, bolt).toBeGreaterThanOrEqual(0);
      expect(part(pose("alert"), device).o, device).toBe(1);
      expect(part(pose("alert"), device).dx, device).toBe(0);
      // Each device shakes as its bolt lands.
      expect(
        framesOf("alert").some(
          (one) =>
            Object.hasOwn(one.pose, device) && (one.pose[device].r ?? 0) !== 0,
        ),
        device,
      ).toBe(true);
    }
    // The beacon turns before the bolts fly.
    expect(
      firstFrame("alert", "beacon-red", (one) => one.o === 1),
    ).toBeLessThan(firstFrame("alert", "bolt1", (one) => one.d === 1));
  });

  test("4. a hand taps the phone, it shows On it, and the beacon goes from red to amber", () => {
    const hand = PHONE.taps.hand;
    const came = firstFrame(
      "taken",
      hand,
      (one) => one.dx === 0 && one.dy === 0 && one.o === 1,
    );
    const tapped = firstFrame("taken", hand, (one) => (one.dy ?? 0) > 0);
    const shows = firstFrame("taken", "phone-on-it", (one) => one.o === 1);
    expect(came).toBeGreaterThanOrEqual(0);
    expect(tapped).toBeGreaterThan(came);
    expect(shows).toBeGreaterThan(tapped);
    expect(part(pose("taken"), "phone-on-it").o).toBe(1);
    expect(part(pose("taken"), "phone-alarm").o).toBe(0);
    expect(part(pose("taken"), "beacon-red").o).toBe(0);
    expect(part(pose("taken"), "beacon-amber").o).toBe(1);
    // The beacon goes amber when the hand taps, not before.
    expect(
      firstFrame("taken", "beacon-amber", (one) => one.o === 1),
    ).toBeGreaterThanOrEqual(tapped);
    // The alert has gone out. Its devices leave the screen to the phone.
    for (const device of DEVICES) {
      expect(part(pose("taken"), device).o, device).toBe(0);
    }
    // The job went to the phone, which took it in.
    const phone = placeOf("phone");
    const landed = framesOf("taken").some(
      (one) =>
        Object.hasOwn(one.pose, "job") &&
        born.x + (one.pose.job.dx ?? 0) === phone.x + PHONE.points.in.x,
    );
    expect(landed).toBe(true);
    expect(part(pose("taken"), "job").o).toBe(0);
  });

  test("5. the wall gives way to the log strip, and one line on it lights", () => {
    expect(part(before("logs"), WALL.log.face).o).toBe(1);
    expect(part(before("logs"), WALL.log.strip).o).toBe(0);
    expect(part(pose("logs"), WALL.log.face).o).toBe(0);
    expect(part(pose("logs"), WALL.log.strip).o).toBe(1);
    expect(part(pose("logs"), WALL.log.hit).o).toBe(1);
    // The job comes from the phone and lands on the line that lit.
    expect(part(pose("logs"), "job").o).toBe(1);
    expect(worldOf(pose("logs"))).toEqual({
      x: placeOf("wall").x + WALL.log.line.x,
      y: WALL.log.line.y,
    });
  });

  test("6. it clears: the dial swings back, then the light goes green, then the beacon goes green", () => {
    const back = firstFrame(
      "clear",
      needleB,
      (one) => one.r === WALL.gauges.rest,
    );
    const green = firstFrame("clear", redB, (one) => one.o === 0);
    const beacon = firstFrame("clear", "beacon-amber", (one) => one.o === 0);
    expect(back).toBeGreaterThanOrEqual(0);
    expect(green).toBeGreaterThan(back);
    expect(beacon).toBeGreaterThan(green);
    const end = pose("clear");
    expect(part(end, needleB).r).toBe(WALL.gauges.rest);
    expect(part(end, redB).o).toBe(0);
    expect(part(end, "beacon-red").o).toBe(0);
    expect(part(end, "beacon-amber").o).toBe(0);
    expect(part(end, WALL.gauges.spike).o).toBe(0);
    // The wall is back, and the log has gone.
    expect(part(end, WALL.log.face).o).toBe(1);
    expect(part(end, WALL.log.strip).o).toBe(0);
    // The job runs back down B's wire, home to its box.
    const light = RACK.wires.lines.at(B);
    const services = placeOf("services");
    expect(
      framesOf("clear").some(
        (one) =>
          Object.hasOwn(one.pose, "job") &&
          born.x + (one.pose.job.dx ?? 0) === services.x + (light?.x ?? 0) &&
          born.y + (one.pose.job.dy ?? 0) === (light?.y ?? 0),
      ),
    ).toBe(true);
  });
});

describe("the motion", () => {
  test("the pulses travel on an arc: whenever one crosses, it lifts above both ends", () => {
    const names = ["job", ...RACK.wires.lines.map((one) => one.pulse)];
    for (const beat of everyBeat()) {
      for (const name of names) {
        let now = part(beat.start, name);
        now = { ...now, ...beat.pose?.[name] };
        const start = now;
        let lifted = false;
        let crossed = 0;
        let from = now;
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          // A jump while out of sight is not a crossing.
          if (next.o === 0 || now.o === 0) {
            from = next;
            crossed = 0;
            lifted = false;
            now = next;
            continue;
          }
          crossed += next.dx - now.dx;
          if (Math.abs(next.dx - now.dx) >= 40) {
            lifted =
              lifted || Math.min(now.dy, next.dy) < Math.min(from.dy, start.dy);
          }
          lifted = lifted || next.dy < Math.min(from.dy, start.dy) - 20;
          now = next;
        }
        if (Math.abs(crossed) >= 100) {
          expect(lifted, `${beat.name}: ${name}`).toBe(true);
        }
      }
    }
  });

  test("nothing appears from nowhere: the job is out of sight before it jumps to a new place", () => {
    for (const beat of everyBeat()) {
      let now = part(beat.start, "job");
      for (const frame of beat.frames) {
        const next = { ...now, ...frame.pose.job };
        const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
        if (jump > 120 && (frame.duration ?? 600) < 200) {
          expect(Math.min(now.o, next.o), beat.name).toBe(0);
        }
        now = next;
      }
    }
  });

  test("the camera holds the working station whole at the end of every beat, with its plate, and the job if it shows", () => {
    for (const beat of everyBeat()) {
      const camera = part(beat.end, "camera");
      const box = {
        left: camera.dx - camera.s / 2,
        right: camera.dx + camera.s / 2,
        top: camera.dy - camera.sx / 2,
        bottom: camera.dy + camera.sx / 2,
      };
      const place = placeOf(beat.station);
      const object = objectOf(place.object);
      expect(box.left, beat.name).toBeLessThanOrEqual(place.left + 10);
      expect(box.right, beat.name).toBeGreaterThanOrEqual(
        place.left + place.width - 10,
      );
      expect(box.top, beat.name).toBeLessThanOrEqual(
        FLOOR - (object.height ?? 0),
      );
      // The plate with its name sits under it, on the floor.
      expect(box.bottom, beat.name).toBeGreaterThanOrEqual(FLOOR + 56);
      // Close enough that words stay 14 pixels tall on a phone.
      expect(camera.s, beat.name).toBeLessThanOrEqual(800);
      if (part(beat.end, "job").o === 0) continue;
      const job = worldOf(beat.end);
      expect(job.x, beat.name).toBeGreaterThan(box.left);
      expect(job.x, beat.name).toBeLessThan(box.right);
    }
  });

  test("a close shot of one station keeps it at least half the picture's height", () => {
    for (const beat of everyBeat()) {
      if ((scene.steps[index(beat.name)]?.also ?? []).length > 0) continue;
      const camera = part(beat.end, "camera");
      const object = objectOf(placeOf(beat.station).object);
      if (beat.name === "alert") continue;
      expect(camera.sx, beat.name).toBeLessThanOrEqual(
        2 * (object.height ?? 0),
      );
    }
  });

  test("the alert's shot leaves the top of the picture clear for the devices", () => {
    const camera = part(pose("alert"), "camera");
    const top = camera.dy - camera.sx / 2;
    // The wall's top sits a third of the way down the shot, or lower.
    expect(FLOOR - WALL.height - top).toBeGreaterThanOrEqual(camera.sx / 3);
  });

  test("the working station lights in each beat: the services as they report, the dial as it swings, the phone as it is tapped", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["report", ["services"]],
      ["limit", ["services"]],
      ["alert", []],
      ["taken", []],
      ["logs", []],
      ["clear", ["services"]],
    ]);
  });

  test("each beat has a wind-up, a move, a reaction, and a settle: four frames at least, and none longer than 0.9 seconds", () => {
    for (const step of scene.steps) {
      const frames = step.frames ?? [];
      expect(frames.length, step.id).toBeGreaterThanOrEqual(4);
      for (const frame of frames) {
        expect(frame.duration ?? 600, step.id).toBeLessThanOrEqual(900);
      }
    }
  });
});

describe("the beacon", () => {
  test("is the big one, with an amber light for when someone has taken it", () => {
    // Its folder draws its own beacon and alert, in place of the shared
    // ones. Its job kind starts the amber light off.
    for (const file of ["BigBeacon", "BigAlert"]) {
      expect(existsSync(join(import.meta.dirname, `${file}.astro`)), file).toBe(
        true,
      );
    }
    expect(Object.keys(KINDS.pulse.parts)).toContain("beacon-amber");
    expect(Object.keys(scene.parts)).toContain("beacon-amber");
    expect(part(poseAt(scene, -1), "beacon-amber").o).toBe(0);
  });
});
