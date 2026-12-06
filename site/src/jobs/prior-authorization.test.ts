import { describe, expect, test } from "vitest";
import { demo } from "../lib/prior-auth-demo";
import { poseAt } from "../lib/stage";
import { scene } from "./prior-authorization";

// The prior authorization job, as a scene on the stage. The mock the
// owner picked on 5 December 2026: a front desk, the EHR, the agent, the
// letter, and the way out. The job travels from station to station.

const at = (id: string) => demo.steps.findIndex((step) => step.id === id);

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

  test("has one step for each step of the flow, in the same order", () => {
    expect(scene.steps.map((step) => step.id)).toEqual(
      demo.steps.map((step) => step.id),
    );
  });

  test("each step names a station the scene has, and each pose a part it has", () => {
    const stations = scene.stations.map((one) => one.id);
    const parts = Object.keys(scene.parts);
    for (const step of scene.steps) {
      expect(stations, step.id).toContain(step.station);
      for (const part of Object.keys(step.pose)) {
        expect(parts, `${step.id}: ${part}`).toContain(part);
      }
    }
    for (const [name, frames] of Object.entries(scene.sends)) {
      expect(frames.length, name).toBeGreaterThan(0);
      for (const frame of frames) {
        for (const part of Object.keys(frame.pose)) {
          expect(parts, `${name}: ${part}`).toContain(part);
        }
      }
    }
  });

  test("the station working at each step is the one the job is at", () => {
    expect(scene.steps.map((step) => step.station)).toEqual([
      "desk",
      "ehr",
      "agent",
      "agent",
      "letter",
      "out",
    ]);
  });

  test("the request travels from the desk to the EHR, and the record from the EHR to the agent", () => {
    expect(poseAt(scene, at("press")).request).toMatchObject({ o: 0, dx: 0 });
    expect(poseAt(scene, at("request")).request).toMatchObject({
      o: 1,
      dx: 220,
    });
    expect(poseAt(scene, at("answer")).record).toMatchObject({
      o: 1,
      dx: 220,
    });
  });

  test("the picked fields show at the agent, and the letter fills in line by line", () => {
    expect(poseAt(scene, at("answer")).chips).toMatchObject({ o: 0 });
    expect(poseAt(scene, at("pick")).chips).toMatchObject({ o: 1 });
    const lines = Object.keys(scene.parts).filter((part) =>
      part.startsWith("line"),
    );
    expect(lines.length).toBeGreaterThanOrEqual(5);
    for (const line of lines) {
      // Each line is a pen stroke: none of it drawn, then all of it.
      expect(poseAt(scene, at("pick"))[line]).toMatchObject({ d: 0 });
      expect(poseAt(scene, at("letter"))[line]).toMatchObject({ d: 1 });
    }
    // One line after another, never all at once.
    const delays = lines.map(
      (line) => scene.steps[at("letter")]?.delays?.[line] ?? 0,
    );
    expect(new Set(delays).size).toBe(lines.length);
  });

  test("at the end the letter folds, and the envelope reaches the way out", () => {
    const end = poseAt(scene, at("send"));
    expect(end.sheet).toMatchObject({ o: 0 });
    expect(end.envelope).toMatchObject({ o: 1, dx: 190 });
    expect(end.flag).toMatchObject({ r: 60 });
  });

  test("has its own animation for each of the three ways to send", () => {
    expect(Object.keys(scene.sends)).toEqual(["mail", "fax", "email"]);
    const last = (name: "mail" | "fax" | "email") =>
      scene.sends[name].at(-1)?.pose ?? {};
    expect(last("mail").envelope).toMatchObject({ dx: 190 });
    expect(last("fax").page).toMatchObject({ dx: 170, o: 0 });
    // The fax prints out at the far machine: the page rises out of it.
    expect(last("fax").printout).toMatchObject({ o: 1 });
    expect(last("fax").printout.dy ?? 0).toBeLessThan(-30);
    expect(last("email").envelope).toMatchObject({ o: 0 });
    expect(last("email").envelope).toMatchObject({ dy: -90 });
  });

  test("each way out tells a phone where to look, frame by frame, ending at the way out", () => {
    const stations = scene.stations.map((one) => one.id);
    for (const [name, frames] of Object.entries(scene.sends)) {
      for (const frame of frames) {
        expect(frame.follow, name).toBeDefined();
        for (const station of frame.follow ?? []) {
          expect(stations, name).toContain(station);
        }
      }
      expect(frames.at(-1)?.follow, name).toContain("out");
    }
  });
});
