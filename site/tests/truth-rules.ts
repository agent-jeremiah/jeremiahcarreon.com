// What the truth rules in CLAUDE.md forbid a page to claim or imply, as
// patterns, and the words the rules give for saying how changes are
// reviewed. The tests for each page that speaks about review use these,
// so the pages can't drift apart.

// The rules file says: "A page that says how changes are reviewed uses
// the words at the top of this file." These are those words.
export const REVIEW =
  "I set the direction and approve every change. I review the tests in detail, because they define what correct means. For the rest, a second AI session reads each diff and gives me a summary before I approve.";

// The rule on when changes merge.
export const MERGE =
  "Nothing merges without my yes. I give one yes for a whole phase, at its end, after one rundown. Or I give an earlier yes for pull requests I name.";

// Words the owner had taken out of the rules and the pages on 5 December
// 2026. None may hold them again.
export const PRESSES = /presses approve|approve and merge with|with my login/i;

// Claims that I review every change, read every line, or wrote the site
// by hand.
export const FORBIDDEN = [
  /\bI (?:have |had |personally )?(?:review|reviewed|read|check|checked|inspect|inspected) (?:each|every|all)\b/i,
  /\bevery (?:single )?line\b/i,
  /\bby hand\b/i,
  /\bhand[- ]?(?:written|typed|coded)\b/i,
  /\bI (?:typed|wrote|coded) (?:this|the|every|all|each)\b/i,
];

// One sentence of each forbidden kind, to show the patterns find them.
export const PLANTED = [
  "I review every change before it merges.",
  "I reviewed each commit.",
  "I read every diff.",
  "I have read all of the code.",
  "I personally checked every pull request.",
  "I stand behind every line.",
  "Every single line was checked.",
  "This site was built by hand.",
  "A hand-written site.",
  "Handcoded and handwritten.",
  "I wrote the code for this site.",
  "I typed all of it.",
];
