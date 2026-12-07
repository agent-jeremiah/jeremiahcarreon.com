// The words of part two of the talk, the failure plan. From direction/20,
// fix A: in part two, code writes the chat's words, not the model. The
// question is the server's, from its catalog, filled with the visitor's
// own nouns. The count is the server's. "Done" is said only at N of N.
//
// A tap, and "Use the recommended answer for the rest", never call the
// model. The model is called in part two only when the visitor types, to
// match their words to an answer. That keeps the recorded preview honest
// on every path a visitor can tap, and a live talk's part two cheap.

/**
 * What the chat says as part two starts, with the server's counts
 * (direction/21): everything found, the safe ones built in, and the calls.
 */
export function planOpening(
  found: number,
  builtIn: number,
  calls: number,
): string {
  const said = [
    `I found ${String(found)} ${found === 1 ? "thing" : "things"} that can go wrong with this.`,
  ];
  if (builtIn > 0) {
    said.push(
      builtIn === 1
        ? "1 has one safe answer, so I built it in. You can watch it."
        : `${String(builtIn)} have one safe answer, so I built those in. You can watch each one.`,
    );
  }
  said.push(
    calls === 0
      ? "None need your call."
      : calls === 1
        ? "1 needs your call."
        : `${String(calls)} need your call.`,
  );
  return said.join(" ");
}

/** What the chat says after an answer, before the next question. */
export const GOT_IT = "Got it.";

/**
 * What the chat says once every question has its answer, with the
 * server's counts: the calls and the built-in ones. Only at N of N. The
 * page puts "Open your failure plan" under it (direction/24, fix 6).
 */
export function planDone(calls: number, builtIn: number): string {
  const counts = [
    ...(calls > 0
      ? [`${String(calls)} ${calls === 1 ? "call" : "calls"} made`]
      : []),
    ...(builtIn > 0 ? [`${String(builtIn)} built in`] : []),
  ];
  return counts.length === 0
    ? "Your failure plan is done."
    : `Your failure plan is done. ${counts.join(", ")}.`;
}

/** What the recorded preview says to a typed answer. The question stays up. */
export const TYPED_IN_RECORDED =
  "This preview can't read a typed answer. Tap one, or use the recommended answer.";

/** What the chat says when the server won't take a tapped answer. */
export const TAP_NOT_TAKEN =
  "That answer didn't go through. Tap it again, or pick another.";

/** What the model is told with a typed answer in part two. */
export const TYPED_ANSWER =
  "The visitor typed an answer to the open question of the failure plan. Match their words to the closest of its answers, and call answer_question with the question's id, that choice, and their own words in note. If no answer fits, ask the question once more in other words, and call nothing. The open question and its answers:";
