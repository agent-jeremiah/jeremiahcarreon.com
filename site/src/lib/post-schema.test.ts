import { describe, expect, test } from "vitest";
import { postSchema } from "./post-schema";
import { POSTS, postsFolder } from "./posts-folder";

const whole = {
  title: "A title",
  date: "2020-01-02",
  when: "Winter 2020",
  summary: "A summary.",
};

describe("an entry's fields", () => {
  test("a whole entry passes, with no chapter, not a draft, and not in review", () => {
    const read = postSchema.parse(whole);
    expect(read.date).toEqual(new Date("2020-01-02T00:00:00Z"));
    expect(read.chapter).toBeUndefined();
    expect(read.draft).toBe(false);
    expect(read.review).toBe(false);
  });

  test("review is read when given", () => {
    expect(postSchema.parse({ ...whole, review: true }).review).toBe(true);
    expect(postSchema.parse({ ...whole, review: false }).review).toBe(false);
  });

  test("review must be true or false, not words", () => {
    for (const value of ["yes", "true", 1]) {
      expect(postSchema.safeParse({ ...whole, review: value }).success).toBe(
        false,
      );
    }
  });

  for (const field of ["title", "date", "when", "summary"] as const) {
    test(`an entry with no ${field} fails`, () => {
      const rest = Object.fromEntries(
        Object.entries(whole).filter(([name]) => name !== field),
      );
      expect(Object.keys(rest)).toHaveLength(3);
      expect(postSchema.safeParse(rest).success).toBe(false);
    });

    test(`an entry with a blank ${field} fails`, () => {
      expect(postSchema.safeParse({ ...whole, [field]: "  " }).success).toBe(
        false,
      );
    });
  }

  test("a date that is not a real date fails", () => {
    expect(postSchema.safeParse({ ...whole, date: "someday" }).success).toBe(
      false,
    );
  });

  test("a chapter and a draft are read when given", () => {
    const read = postSchema.parse({ ...whole, chapter: "Part", draft: true });
    expect(read.chapter).toBe("Part");
    expect(read.draft).toBe(true);
  });
});

describe("where the posts are read from", () => {
  test("the real folder, when nothing says otherwise", () => {
    expect(POSTS).toBe("./src/content/posts");
    expect(postsFolder({})).toBe(POSTS);
    expect(postsFolder({ TIMELINE_FIXTURES: "" })).toBe(POSTS);
  });

  test("a fixture folder only when a test names one", () => {
    expect(postsFolder({ TIMELINE_FIXTURES: "good" })).toBe(
      "./tests/fixtures/timeline/good",
    );
  });

  test("a name that could reach outside the fixture folder is refused", () => {
    for (const name of ["../../src", "good/..", "/tmp", "Good", "a b"]) {
      expect(() => postsFolder({ TIMELINE_FIXTURES: name })).toThrow();
    }
  });
});
