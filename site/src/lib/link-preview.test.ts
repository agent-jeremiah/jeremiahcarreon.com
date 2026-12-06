import { describe, expect, test } from "vitest";
import { buildItems } from "../data/build-items.ts";
import {
  allPictures,
  hasScene,
  homeAlt,
  jobAlt,
  jobDescription,
  pictureFor,
  pictureProblems,
  pngSize,
  SHOTS,
  SIZE,
  SIZE_LIMIT,
  type Shot,
} from "./link-preview.ts";

const facts = {
  name: "Jeremiah Carreon",
  location: "Southern California. Pacific time. Remote.",
  roles: [
    "Senior full-stack engineer",
    "Forward deployed engineer",
    "AI or solutions engineer",
  ],
  terms: "Full time or contract.",
  host: "jeremiahcarreon.com",
};

const steps = [
  { id: "one", caption: "The first thing happens." },
  { id: "two", caption: "The second thing happens." },
  { id: "three", caption: "The third thing happens." },
];
const shots: Shot[] = [
  { job: "alpha", step: "two", steps },
  { job: "beta", step: "one", steps },
];

describe("the size of a picture", () => {
  test("is the one LinkedIn asks for, and its limit is 5 MB", () => {
    expect(SIZE).toEqual({ width: 1200, height: 627 });
    expect(SIZE_LIMIT).toBe(5_000_000);
  });
});

describe("the picture for a page", () => {
  test("is the home page's when the page shows no job, stopped at the robot's step", () => {
    // Its screen shows the robot with its four chips: step 4 of the
    // home page's scene, whatever jobs have pictures of their own. The
    // home page at rest has no player bar, so the screen is photographed
    // on the prior authorization page, which plays the same scene.
    expect(pictureFor(undefined, shots)).toEqual({
      path: "/link-preview.png",
      page: "/link-preview",
      screen: "/link-preview/screen/home.png",
      from: "/job/prior-authorization",
      step: {
        number: 4,
        caption: "The agent picks the fields the letter needs.",
      },
    });
  });

  test("is the job's own when its scene is drawn, stopped at its named step", () => {
    expect(pictureFor("alpha", shots)).toEqual({
      job: "alpha",
      path: "/link-preview/alpha.png",
      page: "/link-preview/alpha",
      screen: "/link-preview/screen/alpha.png",
      from: "/job/alpha",
      step: { number: 2, caption: "The second thing happens." },
    });
    expect(pictureFor("beta", shots).step).toEqual({
      number: 1,
      caption: "The first thing happens.",
    });
  });

  test("is the home page's for a job with no scene", () => {
    expect(pictureFor("gamma", shots).path).toBe("/link-preview.png");
    expect(hasScene("gamma", shots)).toBe(false);
    expect(hasScene("alpha", shots)).toBe(true);
  });

  test("can't stop at a step the scene does not have", () => {
    const wrong = [{ job: "alpha", step: "nine", steps }];
    expect(() => pictureFor("alpha", wrong)).toThrow(
      new Error("The scene for alpha has no step nine."),
    );
    expect(() => allPictures(wrong)).toThrow(
      new Error("The scene for alpha has no step nine."),
    );
  });

  test("the print makes every one: the home page's first, then each job's", () => {
    expect(allPictures(shots).map((one) => one.path)).toEqual([
      "/link-preview.png",
      "/link-preview/alpha.png",
      "/link-preview/beta.png",
    ]);
  });
});

describe("the jobs with a picture of their own", () => {
  test("are prior authorization, stopped at the letter step, the eBay store agent, at the shelf, and the data warehouse job, at the answer", () => {
    expect(SHOTS.map((one) => [one.job, one.step])).toEqual([
      ["prior-authorization", "letter"],
      ["ebay-store-agent", "shelf"],
      ["data-warehouse-chat-bot", "answer"],
    ]);
    expect(pictureFor("data-warehouse-chat-bot")).toMatchObject({
      path: "/link-preview/data-warehouse-chat-bot.png",
      from: "/job/data-warehouse-chat-bot",
      step: {
        number: 6,
        caption: "It answers, and shows where the answer came from.",
      },
    });
    expect(pictureFor("ebay-store-agent")).toMatchObject({
      path: "/link-preview/ebay-store-agent.png",
      from: "/job/ebay-store-agent",
      step: { number: 2, caption: "The agent checks the shelf." },
    });
    expect(pictureFor("prior-authorization").step).toEqual({
      number: 5,
      caption: "It drafts the letter to the health plan.",
    });
  });

  test("are each a job the site lists", () => {
    const ids = buildItems.map((item) => item.id);
    for (const one of SHOTS) expect(ids).toContain(one.job);
  });
});

describe("the words that stand in for a picture", () => {
  test("for the home page, say what it shows, in the order it shows it", () => {
    expect(
      homeAlt({
        ...facts,
        caption: "The agent picks the fields the letter needs.",
      }),
    ).toBe(
      "A monitor with the robot at work, at the step where the agent picks the fields the letter needs. Jeremiah Carreon. Roles: Senior full-stack engineer, Forward deployed engineer, AI or solutions engineer. Southern California. Pacific time. Remote. Full time or contract. jeremiahcarreon.com",
    );
  });

  test("for the home page, come from the facts they are given", () => {
    expect(
      homeAlt({
        name: "Someone Else",
        location: "Somewhere.",
        roles: ["One role"],
        terms: "Part time.",
        host: "example.org",
        caption: "The robot reads the order.",
      }),
    ).toBe(
      "A monitor with the robot at work, at the step where the robot reads the order. Someone Else. Roles: One role. Somewhere. Part time. example.org",
    );
  });

  test("for a job, name the job and the step its screen shows", () => {
    expect(
      jobAlt({
        title: "Prior authorization letters",
        caption: "It drafts the letter to the health plan.",
        name: "Jeremiah Carreon",
        host: "jeremiahcarreon.com",
      }),
    ).toBe(
      "A monitor playing the Prior authorization letters scene, at the step where it drafts the letter to the health plan. Prior authorization letters. Jeremiah Carreon. jeremiahcarreon.com",
    );
    expect(
      jobAlt({
        title: "Another job",
        caption: "The robot reads the order.",
        name: "Someone Else",
        host: "example.org",
      }),
    ).toBe(
      "A monitor playing the Another job scene, at the step where the robot reads the order. Another job. Someone Else. example.org",
    );
  });
});

describe("a job page's description", () => {
  const name = "Jeremiah Carreon";

  test("is the job's one line when it has one", () => {
    expect(
      jobDescription(
        { title: "A job", text: "It does one thing." },
        name,
        true,
      ),
    ).toBe("It does one thing.");
    expect(
      jobDescription(
        { title: "A job", text: "It does one thing." },
        name,
        false,
      ),
    ).toBe("It does one thing.");
  });

  test("with no line and a scene, asks the reader to press play", () => {
    expect(jobDescription({ title: "A job" }, name, true)).toBe(
      "A job. Press play and watch it run.",
    );
  });

  test("with no line and no scene, says the scene is being drawn, and asks no one to press play", () => {
    expect(jobDescription({ title: "A job" }, name, false)).toBe(
      "A job, one of the jobs Jeremiah Carreon builds. Its scene is being drawn.",
    );
  });
});

/** The first bytes of a PNG file that says it has this size. */
function pngStart(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13); // The size block holds 13 bytes.
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

describe("the size of a PNG file", () => {
  test("is read from the file's first block", () => {
    expect(pngSize(pngStart(1200, 627))).toEqual({ width: 1200, height: 627 });
    expect(pngSize(pngStart(1, 1))).toEqual({ width: 1, height: 1 });
    expect(pngSize(pngStart(70000, 3))).toEqual({ width: 70000, height: 3 });
  });

  test.each([
    ["an empty file", new Uint8Array(0)],
    ["a JPEG", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70])],
    ["text", new TextEncoder().encode("This is not a picture at all, no.")],
    ["a PNG cut off before its size", pngStart(1200, 627).slice(0, 20)],
    [
      "a PNG whose first block is not the size block",
      (() => {
        const bytes = pngStart(1200, 627);
        bytes.set([0x49, 0x44, 0x41, 0x54], 12); // "IDAT"
        return bytes;
      })(),
    ],
  ])("%s is refused", (_label, bytes) => {
    expect(() => pngSize(bytes)).toThrow(new Error("That is not a PNG file."));
  });
});

describe("what is wrong with a picture before it is written", () => {
  /** A PNG start of this size, padded out to a length. */
  const png = (width: number, height: number, length = 33) => {
    const bytes = new Uint8Array(length);
    bytes.set(pngStart(width, height), 0);
    return bytes;
  };

  test("nothing, for a PNG of the right size under the limit", () => {
    expect(pictureProblems("/a.png", png(1200, 627))).toEqual([]);
    expect(pictureProblems("/a.png", png(1200, 627, 5_000_000))).toEqual([]);
  });

  test("a PNG of the wrong size", () => {
    expect(pictureProblems("/a.png", png(1200, 630))).toEqual([
      "/a.png came out 1200 by 630 pixels, not 1200 by 627.",
    ]);
  });

  test("a PNG one byte over LinkedIn's limit", () => {
    expect(pictureProblems("/a.png", png(1200, 627, 5_000_001))).toEqual([
      "/a.png is 5000001 bytes. LinkedIn takes 5000000 at most.",
    ]);
  });

  test("both at once", () => {
    expect(pictureProblems("/b.png", png(600, 314, 5_000_001))).toEqual([
      "/b.png came out 600 by 314 pixels, not 1200 by 627.",
      "/b.png is 5000001 bytes. LinkedIn takes 5000000 at most.",
    ]);
  });

  test("a file that is not a PNG", () => {
    expect(pictureProblems("/c.png", new Uint8Array(0))).toEqual([
      "/c.png is not a PNG file.",
    ]);
  });
});
