import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildItems } from "../../data/build-items";
import { FOLDERS, stillOf } from "../../kit/folders";
import { FLOOR, KIT as SHARED } from "../../kit/kit";
import { compileJob, kitFor, layout, VERBS } from "../../kit/script";
import { pictureFor } from "../../lib/link-preview";
import {
  durationOf,
  HOLD,
  poseAt,
  poseInTrouble,
  troubleOf,
  type Frame,
  type Pose,
} from "../../lib/stage";
import { SWITCHES } from "../../switches";
import job from "./job";
import { KINDS, OBJECTS } from "./objects";
import { JOB_ID, script } from "./script";

// REST APIs for ERP and order management, as a script: the storyboard in
// direction/02, section "05. REST APIs for ERP and order management". A
// suggested scene. He has not described this job yet. A store's cart
// sends an order, drawn as a flat parcel with a coral star tag. The API's
// gate checks its shape against a cut-out and lifts its arm. The same
// order comes again, and the stamp marks it seen. The order goes into the
// ERP, and a line draws itself in its ledger. The antenna sends word on
// to the warehouse and accounts. This job has no AI in it, so it has no
// robot. "Break it" has the wrong shape, and a slow ERP.

const scene = compileJob(job);
/** The full kit for its script: the shared kit, and its own objects. */
const KIT = kitFor(job);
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
const places = layout(script.cast, KIT);
const placeOf = (id: string) => {
  const place = places.find((one) => one.id === id);
  if (place === undefined) throw new Error(`No station ${id}.`);
  return place;
};
/** Where a part of the job is along the floor. Each is drawn in the cart. */
const BORN = {
  x: placeOf("store").x + OBJECTS["cart-store"].points.in.x,
  y: OBJECTS["cart-store"].points.in.y,
};
const worldX = (poses: Record<string, Pose>, name = "job") =>
  BORN.x + part(poses, name).dx;
const worldY = (poses: Record<string, Pose>, name = "job") =>
  BORN.y + part(poses, name).dy;
const GATE = OBJECTS["api-gate"];
const ERP = OBJECTS["erp-cabinet"];
/** Every beat of the run and of each trouble: its frames, and the poses before it. */
const everyBeat = () => [
  ...scene.steps.map((step, at) => ({
    name: step.id,
    station: step.station,
    start: poseAt(scene, at - 1),
    pose: step.pose,
    frames: step.frames ?? [],
    end: poseAt(scene, at),
  })),
  ...(scene.troubles ?? []).flatMap((trouble) =>
    trouble.beats.map((beat, at) => {
      const start =
        at === 0
          ? poseAt(scene, index(trouble.from) - 1)
          : poseInTrouble(scene, trouble.id, at - 1);
      const written = script.troubles.find((one) => one.id === trouble.id);
      return {
        name: `${trouble.id} ${String(at + 1)}`,
        station: written?.beats.at(at)?.at ?? "",
        start,
        pose: beat.pose,
        frames: beat.frames ?? [],
        end: poseInTrouble(scene, trouble.id, at),
      };
    }),
  ),
];
const captions = () => [
  ...script.beats.map((beat) => beat.caption),
  ...script.troubles.flatMap((trouble) =>
    trouble.beats.map((beat) => beat.caption),
  ),
];

const NEW_OBJECTS = {
  "cart-store": "CartStore",
  "api-gate": "ApiGate",
  "erp-cabinet": "ErpCabinet",
  antenna: "Antenna",
  "warehouse-building": "Warehouse",
  office: "Office",
} as const;

describe("the job", () => {
  test("uses the id the site already has for it, and its title stays as the site has it", () => {
    expect(JOB_ID).toBe("rest-apis");
    const item = buildItems.find((one) => one.id === JOB_ID);
    expect(item?.title).toBe("REST APIs for ERP and order management");
    expect(job.id).toBe(JOB_ID);
    expect(job.script).toBe(script);
    // The build finds it in its own folder.
    expect(FOLDERS).toContain(job);
  });

  test("its switch is on, and it is in its own folder, not in src/switches.ts", () => {
    expect(job.on).toBe(true);
    expect(Object.hasOwn(SWITCHES, "restApisScene")).toBe(false);
  });

  test("compiles to the scene it was before it moved into its own folder, value for value", () => {
    // Frozen from the scene-rest branch at 7f6c179, before the job folders.
    const before = JSON.parse(
      readFileSync(join(import.meta.dirname, "scene.before.json"), "utf8"),
    ) as unknown;
    expect(JSON.parse(JSON.stringify(scene)) as unknown).toEqual(before);
  });

  test("its folder holds the objects, the job kind, and the verbs only it uses", () => {
    expect(Object.keys(job.objects ?? {}).sort()).toEqual(
      Object.keys(NEW_OBJECTS).sort(),
    );
    for (const name of Object.keys(job.objects ?? {})) {
      expect(Object.keys(SHARED), name).not.toContain(name);
    }
    expect(Object.keys(job.kinds ?? {})).toEqual(["parcel"]);
    // Fit and broadcast are its own verbs. It changes four shared verbs
    // for its own objects: deliver next door in a new form, stamp a twin,
    // wait in a tray, and refuse at a cut-out.
    expect(Object.keys(job.verbs ?? {}).sort()).toEqual(
      ["broadcast", "deliver", "fit", "refuse", "stamp", "wait"].sort(),
    );
    expect(VERBS).not.toContain("fit");
    expect(VERBS).not.toContain("broadcast");
  });

  test("its link preview picture stops at the shape check, step 2", () => {
    expect(job.preview).toBe("shape");
    expect(pictureFor(JOB_ID)).toMatchObject({
      path: "/link-preview/rest-apis.png",
      from: "/job/rest-apis",
      step: { number: 2, caption: "The API checks its shape." },
    });
  });

  test("its still is the one in its folder", () => {
    expect(stillOf(JOB_ID)).toMatch(/rest-apis\/still\.webp$/);
  });

  test("says it is a scripted demo with sample data, and how it ends", () => {
    expect(script.notice).toBe(
      "Scripted demo with sample data. Not a real store or ERP.",
    );
    expect(script.end).toBe("Done. This is a demo, so no order was placed.");
  });

  test("names nothing real, such as a vendor or a store, and no number that was not measured", () => {
    const words = [
      script.notice,
      script.end,
      ...script.cast.map((one) => one.label),
      ...script.beats.flatMap((beat) => [
        beat.title,
        beat.caption,
        ...beat.tape,
      ]),
      ...script.troubles.flatMap((trouble) => [
        trouble.label,
        ...trouble.beats.flatMap((beat) => [beat.caption, ...beat.tape]),
      ]),
      ...Object.values(script.words),
    ];
    // A name would need a capital letter. Each capital starts a sentence,
    // or is one of the two plain terms the job's title uses: ERP and API.
    for (const one of words) {
      const plain = one.replaceAll(/\b(ERP|API)\b/g, "");
      expect(plain, one).not.toMatch(/(?<!^|[.:] )[A-Z]/);
      expect(one, one).not.toMatch(/[0-9]/);
    }
  });

  test("has no AI in it, so no robot is on stage", () => {
    for (const one of script.cast) {
      expect(one.object, one.id).not.toMatch(/robot/);
    }
    for (const name of ["pupils", "eyes-shut"]) {
      expect(Object.hasOwn(scene.parts, name), name).toBe(false);
    }
  });

  test("each caption is one short sentence, and no two say the same thing", () => {
    for (const line of captions()) {
      expect(line, line).toMatch(/^[A-Z][^.!?]*\.$/);
    }
    const all = captions();
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("the cast", () => {
  test("stands left to right: the store with its cart, the API's gate, the ERP, the antenna, the warehouse, and accounts", () => {
    expect(script.cast.map((one) => [one.id, one.object, one.label])).toEqual([
      ["store", "cart-store", "The store"],
      ["gate", "api-gate", "The API"],
      ["erp", "erp-cabinet", "The ERP"],
      ["antenna", "antenna", "Antenna"],
      ["warehouse", "warehouse-building", "Warehouse"],
      ["accounts", "office", "Accounts"],
    ]);
    const xs = places.map((one) => one.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  test("each object it adds is in the kit with the whole contract, and has its own drawing", () => {
    for (const [id, file] of Object.entries(NEW_OBJECTS)) {
      const object = OBJECTS[id as keyof typeof OBJECTS];
      expect(object, id).toBeDefined();
      expect(object.width, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeGreaterThan(0);
      expect(object.anchor, id).toBeLessThan(object.width);
      expect("height" in object && object.height > 0, id).toBe(true);
      expect("shot" in object, id).toBe(true);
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
        expect(
          Object.keys(object.states[state]).length,
          `${id} ${state}`,
        ).toBeGreaterThan(0);
        for (const name of Object.keys(object.states[state])) {
          expect(Object.keys(object.parts), `${id} ${state}`).toContain(name);
        }
      }
      expect(object.line.length, id).toBeGreaterThan(20);
      expect(Array.isArray(object.slots), id).toBe(true);
      expect(existsSync(join(import.meta.dirname, `${file}.astro`)), file).toBe(
        true,
      );
    }
  });

  test("the job is a parcel, with its own drawing and its forms", () => {
    expect(script.job).toBe("parcel");
    expect(KINDS.parcel.forms).toEqual(["parcel", "notched", "pulse", "card"]);
    expect(KINDS.parcel.line.length).toBeGreaterThan(20);
    expect(existsSync(join(import.meta.dirname, "ParcelJob.astro"))).toBe(true);
  });

  test("the gate's cut-out fits a whole parcel and not one with a corner missing", () => {
    expect(GATE.fits).toEqual(["parcel"]);
    expect(GATE.cutout.x).toBeGreaterThan(GATE.points.in.x);
    expect(GATE.cutout.x).toBeLessThan(GATE.points.out.x);
  });

  test("at the start, the order is out of sight in the cart, and nothing is lit", () => {
    const start = poseAt(scene, -1);
    expect(part(start, "job").o).toBe(0);
    expect(part(start, "job2").o).toBe(0);
    expect(part(start, "receipt").o).toBe(0);
    expect(part(start, "ledger-line").d).toBe(0);
    expect(part(start, "warehouse-lit").o).toBe(0);
    expect(part(start, "office-lit").o).toBe(0);
  });
});

describe("the main run", () => {
  test("has the five beats of the storyboard, with its captions", () => {
    expect(script.beats.map((beat) => [beat.id, beat.caption])).toEqual([
      ["order", "A storefront sends an order."],
      ["shape", "The API checks its shape."],
      ["again", "The same order arrives again."],
      ["write", "It writes the order to the ERP."],
      ["word", "It sends word on."],
    ]);
    expect(ids).toEqual(script.beats.map((beat) => beat.id));
  });

  test("each beat happens at its station", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "gate",
      "gate",
      "gate",
      "erp",
      "antenna",
    ]);
  });

  test("prints one short line on the tape at each beat, and they are these", () => {
    expect(scene.steps.map((step) => step.tape)).toEqual([
      ["Order in from the store."],
      ["Shape checked. Let in."],
      ["Seen before. Same receipt sent back."],
      ["Order written to the ERP."],
      ["Warehouse and accounts told."],
    ]);
  });

  test("each beat moves for about 2.7 to 3.5 seconds", () => {
    for (const step of scene.steps) {
      const time = durationOf(step.frames ?? []);
      expect(time, step.id).toBeGreaterThanOrEqual(2700);
      expect(time, step.id).toBeLessThanOrEqual(3500);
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

  test("1. the cart tips, and the parcel comes out of it to the gate", () => {
    expect(
      framesOf("order").some(
        (one) => Object.hasOwn(one.pose, "cart") && (one.pose.cart.r ?? 0) > 0,
      ),
    ).toBe(true);
    // The cart is upright again by the end.
    expect(part(pose("order"), "cart").r).toBe(0);
    expect(part(pose("order"), "job").o).toBe(1);
    expect(part(pose("order"), "parcel").o).toBe(1);
    const gate = placeOf("gate");
    expect(worldX(pose("order"))).toBe(gate.x + GATE.points.in.x);
    expect(worldY(pose("order"))).toBe(GATE.points.in.y);
  });

  test("2. the parcel goes into the cut-out, it fits, the arm lifts, and the parcel goes past it", () => {
    const gate = placeOf("gate");
    const hole = { dx: gate.x + GATE.cutout.x - BORN.x };
    let now = part(before("shape"), "job");
    let fitted = false;
    for (const frame of framesOf("shape")) {
      now = { ...now, ...frame.pose.job };
      const good = Object.hasOwn(frame.pose, "cutout-good")
        ? frame.pose["cutout-good"].o
        : undefined;
      if (now.dx === hole.dx && good === 1) fitted = true;
    }
    expect(fitted).toBe(true);
    expect(part(pose("shape"), "barrier-arm").r).toBeLessThan(-45);
    expect(worldX(pose("shape"))).toBe(gate.x + GATE.points.out.x);
    expect(part(pose("shape"), "parcel").o).toBe(1);
  });

  test("3. a twin with the same star comes up, the stamp marks it seen, it fades, and the same receipt goes back to the store", () => {
    const frames = framesOf("again");
    const gate = placeOf("gate");
    const store = placeOf("store");
    const stampX = gate.x + GATE.stamps.at.x;
    let twin = part(before("again"), "job2");
    let stamped = false;
    for (const frame of frames) {
      twin = { ...twin, ...frame.pose.job2 };
      const arm = Object.hasOwn(frame.pose, GATE.stamps.arm)
        ? frame.pose[GATE.stamps.arm]
        : undefined;
      if (
        BORN.x + twin.dx === stampX &&
        twin.o === 1 &&
        arm?.r === GATE.stamps.down.r
      ) {
        stamped = true;
      }
    }
    expect(stamped).toBe(true);
    expect(part(pose("again"), "twin-seen").o).toBe(1);
    expect(part(pose("again"), "job2").o).toBe(0);
    expect(script.words.seen).toBe("Seen");
    // The receipt shows on its way, and ends at the store.
    expect(
      frames.some(
        (one) => Object.hasOwn(one.pose, "receipt") && one.pose.receipt.o === 1,
      ),
    ).toBe(true);
    expect(worldX(pose("again"), "receipt")).toBe(
      store.x + OBJECTS["cart-store"].points.out.x,
    );
    expect(part(pose("again"), "receipt").o).toBe(0);
    // The first order waits past the arm the whole time.
    expect(part(pose("again"), "job")).toEqual(part(before("again"), "job"));
  });

  test("4. the parcel goes into the ERP and out of sight, and a line draws itself in the ledger", () => {
    expect(part(before("write"), "ledger-line").d).toBe(0);
    expect(part(pose("write"), "ledger-line").d).toBe(1);
    expect(part(pose("write"), "job").o).toBe(0);
    const erp = placeOf("erp");
    expect(worldX(pose("write"))).toBe(erp.x + ERP.takes.x);
    expect(
      framesOf("write").some((one) => Object.hasOwn(one.pose, "slot-glow")),
    ).toBe(true);
  });

  test("5. the order leaves the ERP as a pulse, the antenna pulses twice, and the warehouse and accounts light", () => {
    const frames = framesOf("word");
    expect(
      frames.some(
        (one) => Object.hasOwn(one.pose, "pulse") && one.pose.pulse.o === 1,
      ),
    ).toBe(true);
    for (const wave of ["wave-a", "wave-b"]) {
      expect(
        frames.some(
          (one) => Object.hasOwn(one.pose, wave) && one.pose[wave].o === 1,
        ),
        wave,
      ).toBe(true);
    }
    expect(part(pose("word"), "warehouse-lit").o).toBe(1);
    expect(part(pose("word"), "office-lit").o).toBe(1);
    // One pulse lands on each building.
    const warehouse = placeOf("warehouse");
    const accounts = placeOf("accounts");
    expect(worldX(pose("word"))).toBe(
      warehouse.x + OBJECTS["warehouse-building"].points.in.x,
    );
    expect(worldX(pose("word"), "pulse2")).toBe(
      accounts.x + OBJECTS.office.points.in.x,
    );
  });
});

describe("the motion", () => {
  test("the parts that travel go on an arc: whenever one crosses, it lifts above both ends", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "job2", "receipt", "pulse2"]) {
        let now = part(beat.start, name);
        now = { ...now, ...beat.pose?.[name] };
        const start = now;
        let lifted = false;
        let crossed = 0;
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          crossed += next.dx - now.dx;
          if (Math.abs(next.dx - now.dx) >= 40) {
            lifted = lifted || next.dy < Math.min(now.dy, start.dy);
          }
          now = next;
        }
        if (Math.abs(crossed) >= 100) {
          expect(lifted, `${beat.name}: ${name}`).toBe(true);
        }
      }
    }
  });

  test("nothing appears from nowhere: a part jumps far only while out of sight", () => {
    for (const beat of everyBeat()) {
      for (const name of ["job", "job2", "receipt", "pulse2"]) {
        let now = part(beat.start, name);
        for (const frame of beat.frames) {
          const next = { ...now, ...frame.pose[name] };
          const jump = Math.hypot(next.dx - now.dx, next.dy - now.dy);
          if (jump > 60 && (frame.duration ?? 600) < 200) {
            expect(Math.max(now.o, next.o), `${beat.name}: ${name}`).toBe(0);
          }
          now = next;
        }
      }
    }
  });

  test("every move takes 0.9 seconds at most", () => {
    for (const beat of everyBeat()) {
      for (const frame of beat.frames) {
        expect(frame.duration ?? 600, beat.name).toBeLessThanOrEqual(900);
      }
    }
  });

  test("the camera holds the working station whole at the end of every beat, and the job if it shows", () => {
    for (const beat of everyBeat()) {
      const camera = part(beat.end, "camera");
      const box = {
        left: camera.dx - camera.s / 2,
        right: camera.dx + camera.s / 2,
        top: camera.dy - camera.sx / 2,
        bottom: camera.dy + camera.sx / 2,
      };
      const place = placeOf(beat.station);
      const object = KIT[place.object];
      const height = object.height ?? 0;
      expect(box.left, beat.name).toBeLessThanOrEqual(place.left + 10);
      expect(box.right, beat.name).toBeGreaterThanOrEqual(
        place.left + place.width - 10,
      );
      expect(box.top, beat.name).toBeLessThanOrEqual(FLOOR - height);
      // The plate with its name sits under it, on the floor.
      expect(box.bottom, beat.name).toBeGreaterThanOrEqual(FLOOR + 56);
      // A close shot, so words stay big on a phone.
      expect(camera.s, beat.name).toBeLessThanOrEqual(700);
      // The job, if it shows, is in the shot.
      for (const name of ["job", "job2", "receipt", "pulse2"]) {
        if (part(beat.end, name).o === 0) continue;
        const x = worldX(beat.end, name);
        expect(x, `${beat.name}: ${name}`).toBeGreaterThan(box.left);
        expect(x, `${beat.name}: ${name}`).toBeLessThan(box.right);
      }
    }
  });

  test("the working station reacts in each beat: the cart, the cut-out, the stamp, the ERP's slot and lights, the antenna's waves", () => {
    const touches = (id: string, names: string[]) =>
      framesOf(id).some((one) =>
        names.some((name) => Object.hasOwn(one.pose, name)),
      );
    expect(touches("order", ["cart"])).toBe(true);
    expect(touches("order", ["cutout-glow"])).toBe(true);
    expect(touches("shape", ["cutout-good", "barrier-arm"])).toBe(true);
    expect(touches("again", ["stamp-arm", "store-glow"])).toBe(true);
    expect(touches("write", ["slot-glow", "erp-light1"])).toBe(true);
    expect(touches("word", ["antenna-tip", "wave-a"])).toBe(true);
  });
});

describe("the light", () => {
  test("a beat that works two stations lights both: the store as it sends, the store as its receipt comes back, the buildings as word comes", () => {
    expect(scene.steps.map((step) => [step.id, step.also ?? []])).toEqual([
      ["order", ["store"]],
      ["shape", []],
      ["again", ["store"]],
      ["write", []],
      ["word", ["warehouse", "accounts"]],
    ]);
  });

  test("in Break it, each beat lights its own station", () => {
    expect(
      troubleOf(scene, "wrong-shape").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["gate", ["store"]],
      ["gate", []],
      ["gate", ["store"]],
    ]);
    expect(
      troubleOf(scene, "slow-erp").beats.map((beat) => [
        beat.station,
        beat.also ?? [],
      ]),
    ).toEqual([
      ["erp", []],
      ["erp", []],
    ]);
  });
});

describe("Break it: the wrong shape", () => {
  test("is the first trouble, a button that plays from the first beat and stops; the slow ERP is the second, and goes on", () => {
    expect(
      (scene.troubles ?? []).map((one) => [
        one.id,
        one.label,
        one.from,
        one.goOn,
      ]),
    ).toEqual([
      ["wrong-shape", "The wrong shape", "order", undefined],
      ["slow-erp", "The ERP is slow", "write", "word"],
    ]);
  });

  test("says what happens, beat by beat, and ends on the storyboard's line", () => {
    expect(
      troubleOf(scene, "wrong-shape").beats.map((beat) => beat.caption),
    ).toEqual([
      "An order comes in with a field left out.",
      "It does not fit the shape.",
      "A bad request is turned back at the door, with the reason.",
    ]);
  });

  test("prints on the tape, adding lines and never changing one", () => {
    expect(
      troubleOf(scene, "wrong-shape").beats.flatMap((beat) => beat.tape ?? []),
    ).toEqual([
      "Order in. A field is missing.",
      "Shape check failed.",
      "Turned back: missing address.",
    ]);
  });

  test("a parcel with a corner missing comes out of the cart to the gate", () => {
    const first = poseInTrouble(scene, "wrong-shape", 0);
    expect(part(first, "notched").o).toBe(1);
    expect(part(first, "parcel").o).toBe(0);
    expect(worldX(first)).toBe(placeOf("gate").x + GATE.points.in.x);
  });

  test("it does not fit: the cut-out goes red, the arm stays down, and the parcel never gets past the cut-out", () => {
    const start = poseInTrouble(scene, "wrong-shape", 0);
    const second = poseInTrouble(scene, "wrong-shape", 1);
    expect(part(second, "cutout-red").o).toBe(1);
    expect(part(second, "cutout-good").o).toBe(0);
    let job = part(start, "job");
    let arm = part(start, "barrier-arm");
    const hole = placeOf("gate").x + GATE.cutout.x;
    for (const frame of troubleOf(scene, "wrong-shape").beats.at(1)?.frames ??
      []) {
      job = { ...job, ...frame.pose.job };
      arm = { ...arm, ...frame.pose["barrier-arm"] };
      expect(BORN.x + job.dx).toBeLessThanOrEqual(hole);
      expect(Math.abs(arm.r)).toBeLessThan(10);
    }
    expect(part(second, "barrier-arm").r).toBe(0);
  });

  test("a card goes back to the store that says what is missing", () => {
    const end = poseInTrouble(scene, "wrong-shape", 2);
    expect(part(end, "card").o).toBe(1);
    expect(part(end, "notched").o).toBe(0);
    expect(part(end, "job").o).toBe(1);
    const store = placeOf("store");
    expect(worldX(end)).toBe(store.x + OBJECTS["cart-store"].points.out.x);
    expect(script.words.reason).toBe("Missing: address");
  });

  test("each of its beats moves for 2 to 3.5 seconds", () => {
    for (const trouble of scene.troubles ?? []) {
      for (const beat of trouble.beats) {
        const time = durationOf(beat.frames ?? []);
        expect(time, beat.caption).toBeLessThanOrEqual(3500);
        expect(time, beat.caption).toBeGreaterThanOrEqual(2000);
      }
    }
  });
});

describe("Break it: the ERP is slow", () => {
  test("says what happens, beat by beat", () => {
    expect(
      troubleOf(scene, "slow-erp").beats.map((beat) => beat.caption),
    ).toEqual([
      "The ERP is slow to answer.",
      "The order waits its turn, then goes in.",
    ]);
    expect(
      troubleOf(scene, "slow-erp").beats.flatMap((beat) => beat.tape ?? []),
    ).toEqual([
      "ERP slow. Order waits in the tray.",
      "ERP back. Order written.",
    ]);
  });

  test("the parcel waits in a tray with a clock on it, and the clock runs", () => {
    const first = poseInTrouble(scene, "slow-erp", 0);
    const erp = placeOf("erp");
    expect(worldX(first)).toBe(erp.x + ERP.tray.at.x);
    expect(worldY(first)).toBe(ERP.tray.at.y);
    expect(part(first, "job").o).toBe(1);
    expect(part(first, "tray-clock").o).toBe(1);
    expect(part(first, "clock-fill").d).toBe(1);
    expect(part(first, "erp-red").o).toBe(1);
    expect(part(first, "ledger-line").d).toBe(0);
  });

  test("then it goes in, the line draws in the ledger, and the clock goes", () => {
    const second = poseInTrouble(scene, "slow-erp", 1);
    expect(part(second, "job").o).toBe(0);
    expect(part(second, "ledger-line").d).toBe(1);
    expect(part(second, "tray-clock").o).toBe(0);
    expect(part(second, "erp-red").o).toBe(0);
  });
});
