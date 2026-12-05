import { describe, expect, test } from "vitest";
import { signOff, type SignOffInput } from "./sign-off";

const repo = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";
const run = { id: "47515570017", url: `${repo}/actions/runs/47515570017` };
const merge = { number: 49, url: `${repo}/pull/49` };

const live: SignOffInput = {
  agent: "agent-jeremiah",
  owner: "Jeremiah Carreon",
  run,
  merge,
};

describe("the sign-off", () => {
  test("for a build of main by CI, has three lines: packed, checked, released", () => {
    expect(signOff(live)).toEqual([
      {
        step: "Packed by",
        who: "AI coding agent",
        proof: {
          text: "agent-jeremiah",
          href: "https://github.com/agent-jeremiah",
        },
      },
      {
        step: "Checked by",
        who: "CI",
        proof: { text: "run 47515570017", href: run.url },
      },
      {
        step: "Released by",
        who: "Jeremiah Carreon",
        proof: { text: "approved pull request 49", href: merge.url },
      },
    ]);
  });

  test("has no line for a check when this repo's CI did not make the build", () => {
    expect(
      signOff({ ...live, run: undefined }).map((line) => line.step),
    ).toEqual(["Packed by", "Released by"]);
  });

  test("has no line for a release when the build is not the merge of a pull request", () => {
    expect(
      signOff({ ...live, merge: undefined }).map((line) => line.step),
    ).toEqual(["Packed by", "Checked by"]);
  });

  test("on a build made anywhere else, says only who packed it", () => {
    expect(signOff({ ...live, run: undefined, merge: undefined })).toEqual([
      {
        step: "Packed by",
        who: "AI coding agent",
        proof: {
          text: "agent-jeremiah",
          href: "https://github.com/agent-jeremiah",
        },
      },
    ]);
  });

  test("never names the owner as the one who packed it, or the agent as the one who released it", () => {
    for (const input of [
      live,
      { ...live, run: undefined },
      { ...live, merge: undefined },
    ]) {
      expect(signOff(input)[0].step).toBe("Packed by");
      for (const line of signOff(input)) {
        if (line.step === "Packed by") {
          expect(line.who).not.toContain("Jeremiah");
          expect(line.proof.href).toBe("https://github.com/agent-jeremiah");
        }
        if (line.step === "Released by") {
          expect(line.who).toBe("Jeremiah Carreon");
          expect(line.proof.text).not.toContain("agent");
        }
      }
    }
  });

  test("takes the run and the pull request as they are given, and makes up neither", () => {
    const other = signOff({
      ...live,
      run: { id: "7", url: `${repo}/actions/runs/7` },
      merge: { number: 123, url: `${repo}/pull/123` },
    });
    expect(other[1]?.proof).toEqual({
      text: "run 7",
      href: `${repo}/actions/runs/7`,
    });
    expect(other[2]?.proof).toEqual({
      text: "approved pull request 123",
      href: `${repo}/pull/123`,
    });
  });
});

describe("a value that is not in shape stops the build", () => {
  test("an agent's account that is not a plain name", () => {
    for (const agent of ["", "agent jeremiah", "agent/x", "a?b"]) {
      expect(() => signOff({ ...live, agent })).toThrow(
        "The agent's account is not a plain name.",
      );
    }
  });

  test("an owner's name that is empty", () => {
    expect(() => signOff({ ...live, owner: " " })).toThrow(
      "The owner's name is empty.",
    );
  });

  test("a pull request's number that is not a whole number above zero", () => {
    for (const number of [0, -1, 1.5, Number.NaN]) {
      expect(() =>
        signOff({ ...live, merge: { number, url: merge.url } }),
      ).toThrow("The pull request's number is not a whole number above zero.");
    }
  });

  test("a run's number that is not a number", () => {
    for (const id of ["", "abc", "12x"]) {
      expect(() => signOff({ ...live, run: { id, url: run.url } })).toThrow(
        "The run's number is not a number.",
      );
    }
  });
});
