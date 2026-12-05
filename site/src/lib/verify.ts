// The verify page's checks for this build. describeChecks in
// verify-info.ts holds the rules. This file hands it the real things: the
// built commit, the pull request it merged, my signing key, and the
// headers file.

import signingKey from "../../../data/signing-key.pub?raw";
import headersFile from "../../public/_headers?raw";
import { profile } from "../data/profile";
import { build } from "./build";
import { history, mainLine } from "./history";
import { describeChecks, mergeOf, type Check } from "./verify-info";

// Whether this build is the merge of a pull request. mergeOf holds the
// rule. The pull request's address is kept for the page's link to it.
const last = history?.merged.at(-1);
const found = mergeOf({
  commit: build.commit,
  dirty: build.dirty,
  newest: mainLine.line[0],
  lastMerged: last,
});

/** The pull request this build is the merge of, if it is one. */
export const merge =
  found === undefined || last === undefined
    ? undefined
    : { ...found, url: last.url };

/** The six checks, for the site at the given address. */
export function checksFor(site: URL): Check[] {
  return describeChecks({
    site: site.origin,
    repo: profile.repo,
    agent: profile.agent,
    commit: build.commit,
    merge,
    signingKey,
    // The statement was signed for the site's own name.
    purpose: site.host,
    headersFile,
  });
}
