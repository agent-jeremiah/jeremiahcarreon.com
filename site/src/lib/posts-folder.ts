// Where the posts collection reads its entries from. The real site reads
// one folder. A test may name a set of fake entries in
// tests/fixtures/timeline instead, by setting TIMELINE_FIXTURES. Nothing
// else picks the folder, so a normal build never sees a fixture.

/** The real entries, relative to the site folder. */
export const POSTS = "./src/content/posts";

const FIXTURES = "./tests/fixtures/timeline";

/** The folder to read, given the environment. */
export function postsFolder(env: Record<string, string | undefined>): string {
  const name = env.TIMELINE_FIXTURES;
  if (name === undefined || name === "") return POSTS;
  // A plain name only, so the value can't point anywhere else.
  if (!/^[a-z][a-z-]*$/.test(name)) {
    throw new Error(
      `TIMELINE_FIXTURES must name a folder in ${FIXTURES}, in small letters and dashes. It is "${name}".`,
    );
  }
  return `${FIXTURES}/${name}`;
}
