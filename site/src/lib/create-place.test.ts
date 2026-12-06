import { describe, expect, test } from "vitest";
import { KIT } from "../kit/kit";
import { layout, type CastMember } from "../kit/script";
import {
  bornFor,
  cableFor,
  movesFor,
  plateFor,
  shiftFor,
} from "./create-place";

const four: CastMember[] = [
  { id: "desk", object: "front-desk", label: "Front desk" },
  { id: "records", object: "cabinet", label: "Patient records" },
  { id: "agent", object: "robot", label: "The agent" },
  { id: "letter", object: "writing-desk", label: "The letter" },
];

const standing = (cast: CastMember[]) =>
  layout(cast).map(({ id, object, x }) => ({ id, object, x }));

describe("where each station goes when a new script comes", () => {
  test("the first script: every station arrives, where layout stands it", () => {
    const moves = movesFor([], layout(four));
    expect(moves).toEqual([
      { id: "desk", object: "front-desk", to: 220 },
      { id: "records", object: "cabinet", to: 560 },
      { id: "agent", object: "robot", to: 900 },
      { id: "letter", object: "writing-desk", to: 1440 },
    ]);
  });

  test("a station added at the end: the others keep their place, and the new one arrives", () => {
    const after = layout([
      ...four,
      { id: "out", object: "way-out", label: "Fax" },
    ]);
    const moves = movesFor(standing(four), after);
    expect(moves.slice(0, 4)).toEqual([
      { id: "desk", object: "front-desk", from: 220, to: 220 },
      { id: "records", object: "cabinet", from: 560, to: 560 },
      { id: "agent", object: "robot", from: 900, to: 900 },
      { id: "letter", object: "writing-desk", from: 1440, to: 1440 },
    ]);
    expect(moves[4]).toEqual({ id: "out", object: "way-out", to: 1830 });
  });

  test("a station added in the middle: the ones after it slide from where they stood", () => {
    const after = layout([
      four[0],
      { id: "printer", object: "label-printer", label: "Labels" },
      ...four.slice(1),
    ]);
    const moves = movesFor(standing(four), after);
    expect(moves).toEqual([
      { id: "desk", object: "front-desk", from: 220, to: 220 },
      { id: "printer", object: "label-printer", to: 570 },
      { id: "records", object: "cabinet", from: 560, to: 780 },
      { id: "agent", object: "robot", from: 900, to: 1120 },
      { id: "letter", object: "writing-desk", from: 1440, to: 1660 },
    ]);
  });

  test("a station that keeps its id but changes its object arrives as new", () => {
    const after = layout([
      ...four.slice(0, 3),
      { id: "letter", object: "label-printer", label: "The letter" },
    ]);
    expect(movesFor(standing(four), after).at(-1)).toEqual({
      id: "letter",
      object: "label-printer",
      to: 1410,
    });
  });

  test("a station taken out is not moved anywhere", () => {
    const after = layout([four[0], four[2], four[3]]);
    const moves = movesFor(standing(four), after);
    expect(moves.map((one) => one.id)).toEqual(["desk", "agent", "letter"]);
    expect(moves[1]).toEqual({
      id: "agent",
      object: "robot",
      from: 900,
      to: 700,
    });
  });
});

describe("the name plate under a station", () => {
  test("is as wide as its words, about its middle, as Plate.astro draws it", () => {
    expect(plateFor("Front desk", 220)).toEqual({ x: 107, width: 226 });
    expect(plateFor("Fax", 0)).toEqual({ x: -46.5, width: 93 });
  });
});

describe("the cable along the floor", () => {
  test("runs from the first station to the last, lit to the end, as KitScene draws it", () => {
    const places = layout(four);
    const cable = cableFor(places);
    expect(cable.start).toBe(60);
    expect(cable.end).toBe(1640 - 40);
    expect(cable.lit).toBe(1640 - 40);
    expect(cable.dots[0]).toBe(90);
    expect(cable.dots.every((x, at) => x === 90 + at * 60)).toBe(true);
    expect(cable.dots).toHaveLength(Math.floor((1600 - 60 - 30) / 60) + 1);
  });

  test("has no dots for a cast too short for one", () => {
    expect(cableFor([]).dots).toEqual([]);
  });
});

describe("where the job is drawn", () => {
  test("is born at the first station's way in", () => {
    expect(bornFor(layout(four), KIT)).toEqual({ x: 155, y: 370 });
    const cabinetFirst = layout([four[1], four[2]]);
    expect(bornFor(cabinetFirst, KIT)).toEqual({ x: 170, y: 250 });
  });

  test("a drawing made for one birth place moves by the difference", () => {
    expect(shiftFor({ x: 170, y: 250 }, { x: 155, y: 370 })).toEqual({
      dx: 15,
      dy: -120,
    });
    expect(shiftFor({ x: 155, y: 370 }, { x: 155, y: 370 })).toEqual({
      dx: 0,
      dy: 0,
    });
  });
});
