// The words of part two of the talk, the failure plan. From direction/20,
// fix A: in part two, code writes the chat's words, not the model. The
// question is the server's, from its catalog, filled with the visitor's
// own nouns. The count is the server's. "Complete" is said only at N of N.
//
// A tap, and "Use the recommended answer for the rest", never call the
// model. The model is called in part two only when the visitor types, to
// match their words to an answer. That keeps the recorded preview honest
// on every path a visitor can tap, and a live talk's part two cheap.

/** What the chat says as part two starts, with the server's count. */
export const planOpening = (total: number): string =>
  `Now let's plan for what can go wrong. There are ${String(total)} ${total === 1 ? "question" : "questions"}. Each takes a tap.`;

/** What the chat says after an answer, before the next question. */
export const GOT_IT = "Got it.";

/** What the chat says once every question has its answer. Only at N of N. */
export const PLAN_COMPLETE =
  "Your failure plan is complete. Every trouble is under Break it, and each one plays.";

/** What the recorded preview says to a typed answer. The question stays up. */
export const TYPED_IN_RECORDED =
  "This preview can't read a typed answer. Tap one, or use the recommended answer.";

/** What the chat says when the server won't take a tapped answer. */
export const TAP_NOT_TAKEN =
  "That answer didn't go through. Tap it again, or pick another.";

/** What the model is told with a typed answer in part two. */
export const TYPED_ANSWER =
  "The visitor typed an answer to the open question of the failure plan. Match their words to the closest of its answers, and call answer_question with the question's id, that choice, and their own words in note. If no answer fits, ask the question once more in other words, and call nothing. The open question and its answers:";
