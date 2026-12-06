// Sales call analysis's own verbs. Convert, check, and write are verbs
// only it uses. It also changes one shared verb for its own desk, and
// hands every other beat back to the shared verb, which ctx.base plays:
//
// - ask, at a station with a person's hand: the hand takes the recording.
//
// Each was in src/kit/script.ts before the job had its own folder. They
// are the same code, on ctx, so the scene is the same value for value.

import type {
  JobVerb,
  Now,
  Place,
  ScriptBeat,
  VerbContext,
} from "../../kit/script";
import type { Frame } from "../../lib/stage";
import { OBJECTS, WRITES, type CallObject } from "./objects";

/** A beat of this job's script. */
export interface SalesBeat extends ScriptBeat {
  /** For convert: gaps in what comes out. */
  missing?: number;
}

const OWN: Record<string, CallObject> = OBJECTS;

/** A station's kit object, with this job's own fields if it has them. */
const deskOf = (place: Place, ctx: VerbContext): CallObject =>
  Object.hasOwn(OWN, place.object) ? OWN[place.object] : ctx.kitOf(place);

/**
 * convert: the job crosses on an arc to the station's way in, goes down
 * into it and out of sight, and the station works. Then it rises out of
 * the same place in a new form, to where the station holds it. With
 * missing, what comes out has gaps.
 */
const convert = (beat: SalesBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = deskOf(at, ctx);
  const start = ctx.jobOf(now);
  const above = ctx.point(at, "in");
  const inside =
    kit.takes === undefined ? above : ctx.to(at.x + kit.takes.x, kit.takes.y);
  const held =
    kit.holds === undefined
      ? ctx.point(at, "out")
      : ctx.to(at.x + kit.holds.x, kit.holds.y);
  return [
    ...ctx.travel(now, "job", start, above, 70, ctx.span(start, above), {
      camera: ctx.shotAt(at),
      with: kit.states.receiving,
    }),
    ctx.f({ job: { ...inside, o: 0 } }, 300, "in"),
    ctx.f(kit.states.working, 300, "out"),
    ...(kit.motion?.working ?? []),
    ctx.f(
      {
        job: { ...inside, o: 1 },
        [ctx.formOf(now)]: { o: 0 },
        [beat.form ?? ""]: { o: 1 },
        ...(beat.missing === undefined ? {} : { missing: { o: 1 } }),
      },
      0,
    ),
    ctx.f({ job: held }, 900, "out"),
    ctx.f(
      { ...ctx.restFrom(at, "working"), ...ctx.restFrom(at, "receiving") },
      300,
    ),
  ];
};

/**
 * check: the station reads the job against its checklist. For each item
 * in turn, it looks at the matching line, the line lights, it looks
 * down, and the item gets its mark.
 */
const checkList = (beat: SalesBeat, _now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = deskOf(at, ctx);
  return [
    ctx.f(
      { camera: ctx.shotAt(at), ...kit.states.working, ...kit.looks?.left },
      300,
      "out",
    ),
    ...(kit.checklist ?? []).flatMap((item) => [
      ctx.f({ ...item.look, [item.line]: { o: 1 } }, 300, "out"),
      ctx.f({ ...kit.looks?.down, [item.mark]: { o: 1, s: 1.3 } }, 200, "out"),
      ctx.f({ [item.mark]: { s: 1 }, [item.line]: { o: 0 } }, 150),
    ]),
    ctx.f({ ...ctx.restFrom(at, "working"), ...kit.looks?.right }, 300),
  ];
};

/**
 * write: the job folds up where it is, hops low to the station's way
 * out, and opens in a new form. Its parts build in turn. If the work
 * under it had something missing, it is tagged unsure.
 */
const write = (beat: SalesBeat, now: Now, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = deskOf(at, ctx);
  const form = beat.form ?? "";
  const start = ctx.jobOf(now);
  const dest = ctx.point(at, "out");
  // It folds down onto the desk, and hops along it, under the robot's face.
  const low = Math.max(start.dy, dest.dy) + 60;
  const folded = { dx: start.dx, dy: low };
  const writes = Object.hasOwn(WRITES, form) ? WRITES[form] : undefined;
  const unsure =
    writes?.unsure !== undefined &&
    Object.hasOwn(now.poses, "missing") &&
    now.poses.missing.o === 1
      ? writes.unsure
      : undefined;
  return [
    ctx.f(
      { camera: ctx.shotAt(at), ...kit.looks?.left, job: { s: 1.05 } },
      300,
      "out",
    ),
    ctx.f({ job: { ...folded, s: 0.45 } }, 300, "in"),
    ctx.f({ [ctx.formOf(now)]: { o: 0 }, [form]: { o: 1 } }, 0),
    ...ctx.travel(now, "job", folded, { dx: dest.dx, dy: low }, 30, 600, {
      with: kit.looks?.right,
    }),
    ctx.f({ job: { ...dest, s: 1 } }, 300, "out"),
    ...(writes?.builds ?? []).map((name) =>
      ctx.f({ [name]: { sx: 1, s: 1, o: 1 } }, 220, "out"),
    ),
    ...(unsure === undefined
      ? []
      : [
          ctx.f(
            { ...kit.states.failed, [unsure]: { o: 1, s: 1.15 } },
            250,
            "out",
          ),
          ctx.f({ [unsure]: { s: 1 } }, 150),
        ]),
    ctx.f({ job: { s: 1.04 } }, 150, "out"),
    ctx.f({ job: { s: 1 } }, 150),
  ];
};

/**
 * ask, with a hand: the station stops, the thing it keeps pops up, and a
 * person's hand comes for it and lifts it away.
 */
const askHand = (beat: SalesBeat, ctx: VerbContext): Frame[] => {
  const at = ctx.placeOf(beat.at);
  const kit = deskOf(at, ctx);
  const hand = kit.hand;
  if (hand === undefined) return [];
  return [
    ctx.f({ camera: ctx.shotAt(at), ...kit.states.failed }, 300, "out"),
    ctx.f({ [hand.item]: { dy: -14, o: 1 } }, 300, "out"),
    ctx.f({ [hand.item]: { dy: 0 } }, 200, "in"),
    ctx.f({ [hand.part]: { dx: 0, dy: 0, o: 1 } }, 600, "out"),
    ctx.f({ [hand.part]: { s: 0.96 }, [hand.item]: { s: 0.96 } }, 150, "in"),
    ctx.f({ [hand.part]: { s: 1 }, [hand.item]: { s: 1 } }, 100),
    ctx.f({ [hand.part]: hand.lift, [hand.item]: hand.lift }, 600, "inOut"),
    ctx.f({ ...kit.looks?.right, pupils: { dx: 10, dy: -10 } }, 300),
  ];
};

/** Whether a beat happens at a station with a person's hand. */
const hasHand = (beat: SalesBeat, ctx: VerbContext) =>
  beat.at !== undefined && deskOf(ctx.placeOf(beat.at), ctx).hand !== undefined;

export const VERBS: Record<string, JobVerb<SalesBeat>> = {
  convert: {
    frames: convert,
    also: (beat) => (beat.from === undefined ? [] : [beat.from]),
  },
  check: checkList,
  write,
  // At a station with a person's hand: the hand takes what it keeps.
  ask: (beat, now, ctx) =>
    hasHand(beat, ctx) ? askHand(beat, ctx) : ctx.base(beat, now),
};
