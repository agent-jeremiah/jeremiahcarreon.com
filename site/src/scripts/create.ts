// The chat on /create. It asks the chat Worker for its mode, sends each
// message with the talk so far and the last script, and reads the reply as
// it streams in: the chat's words, a line on the server's tape for each
// tool call, a script to draw, and replies to offer. One reply at a time.
//
// On a phone the whole talk waits behind "More", as a sheet. The chat's
// latest words sit in a bubble right above the box, and the calls to the
// server wait behind their own button.
//
// In the failure plan, part two of the talk, a question's answers are
// taps between the chat's words and the box, and a progress line over the
// box counts the answers. A tap sends its answer's label as the visitor's
// line, with the tap, so the Worker applies it exactly.
//
// The talk, the last script, and the last answers are kept in memory only. Nothing goes in
// the browser's storage. Every word from the chat is shown as text, never
// as markup. A message shaped like a key is never sent.
//
// The stage's engine, its player, and the kit's drawings load only once
// the first script comes, in create-stage.ts, so the page starts small.
// This file loads from page.ts, the one script the stage pages share,
// which also wires "Copy address".

import { CHIPS } from "../data/create-chips";
import {
  ERROR_TEXT,
  offerable,
  parseEvent,
  planLine,
  prepareSend,
  RULE_CHANGE_RECORDED,
  ruleChangeLine,
  rulesOf,
  LONG_WAIT_MS,
  WAITING,
  waitLine,
  settleTalk,
  tapLine,
  type Answers,
  type ChatEvent,
  type Question,
  type TalkEntry,
  type Tap,
} from "../lib/create-chat";
import { readLines } from "../lib/ndjson";
import { planSheet } from "./create-plan";
import type { DrawWatch } from "./create-stage";

const ENDPOINT = "/api/chat";

/** Said when a link's drawing opens, and when it can't. */
const LINK_OPENED =
  "This is the drawing from your link. Tell me what to change.";
const LINK_BAD = "The drawing in this link can't be played.";

/** How many of a script's troubles the failure plan made. */
const planTroubles = (script: Record<string, unknown>): number =>
  (Array.isArray(script.troubles) ? (script.troubles as unknown[]) : []).filter(
    (one) =>
      typeof one === "object" &&
      one !== null &&
      String((one as { id?: unknown }).id).startsWith("fp-"),
  ).length;

const page = document.querySelector<HTMLElement>("[data-create]");
if (page !== null) startChat(page);

function startChat(page: HTMLElement): void {
  const find = <T extends Element>(selector: string, kind: new () => T) => {
    const found = page.querySelector(selector);
    if (!(found instanceof kind)) throw new Error(`No ${selector}.`);
    return found;
  };
  const log = find("[data-log]", HTMLElement);
  const form = find("[data-box]", HTMLFormElement);
  const message = find("[data-message]", HTMLTextAreaElement);
  const send = find("[data-send]", HTMLButtonElement);
  const closed = find("[data-closed]", HTMLElement);
  const recorded = find("[data-recorded]", HTMLElement);
  const live = find("[data-live]", HTMLElement);
  const suggest = find("[data-suggest]", HTMLElement);
  const mine = find("[data-mine]", HTMLDetailsElement);
  const tape = find("[data-tool-lines]", HTMLElement);
  const roll = find("[data-calls-roll]", HTMLElement);
  const server = find("[data-calls]", HTMLElement);
  const callsButton = find("[data-calls-toggle]", HTMLButtonElement);
  const latest = find("[data-latest]", HTMLElement);
  const more = find("[data-more]", HTMLButtonElement);
  const closeTalk = find("[data-close-talk]", HTMLButtonElement);
  const plan = find("[data-plan]", HTMLElement);
  const planOpen = find("[data-open-plan]", HTMLButtonElement);
  // At N of N, under the closing line: the door to the plan (direction/24).
  const door = find("[data-plan-door]", HTMLButtonElement);
  // On a phone, while the reel plays: it ends the reel at once.
  const skip = find("[data-skip-reel]", HTMLButtonElement);
  const tapsBox = find("[data-taps]", HTMLElement);
  // What is happening while a visitor waits (direction/28).
  const waitingLine = find("[data-waiting]", HTMLElement);
  // After ten seconds with no news, it says it is still working
  // (direction/32). Each new line starts the count again.
  let longWait: number | undefined;
  const showWaiting = (words: string) => {
    window.clearTimeout(longWait);
    waitingLine.textContent = words;
    waitingLine.hidden = words === "";
    if (words !== "") {
      longWait = window.setTimeout(() => {
        if (!waitingLine.hidden) waitingLine.textContent = WAITING.long;
      }, LONG_WAIT_MS);
    }
  };
  const chipsBox = find("[data-chips]", HTMLElement);
  const chips = [...chipsBox.querySelectorAll<HTMLButtonElement>("button")];
  const over = find("[data-start-over]", HTMLButtonElement);
  // The chat's opening line, as the page opened, for Start over.
  const opening = log.firstElementChild?.cloneNode(true);

  let talk: TalkEntry[] = [];
  let script: Record<string, unknown> | null = null;
  let answers: Answers | null = null;
  // The question whose answers are taps now.
  let asked: Question | undefined;
  let busy = false;
  // Whether this talk's reel of built-in troubles has played.
  let reeled = false;
  let shut = false;
  // Scripts are drawn one after another, in the order they come.
  let drawing: Promise<unknown> = Promise.resolve();
  let drew = false;

  // Once a talk has started, Start over takes the chips' place.
  const showStarted = () => {
    const started = talk.length > 0;
    chipsBox.hidden = started;
    over.hidden = !started;
    // On a phone, a talk gives the stage the room (direction/23, fix 1).
    document.documentElement.classList.toggle("talking", started);
  };
  const phone = window.matchMedia("(max-width: 860px)");

  // One line under the box for each mode: the two can't both be true.
  // Which replies the chat answers with, for what Change on a rule does.
  let modeNow = "recorded";
  const showMode = (mode: string) => {
    modeNow = mode;
    recorded.hidden = mode !== "recorded";
    live.hidden = mode === "recorded";
  };

  // Your rules: the ifs in the drawing, each with Play and Change (slice
  // 3a-2). Every word is set as text, never as markup.
  const rulesBox = find("[data-rules]", HTMLElement);
  const rulesList = find("[data-rules-list]", HTMLElement);
  const showRules = (drawn: Record<string, unknown> | null) => {
    const rows = drawn === null ? [] : rulesOf(drawn);
    rulesList.replaceChildren(
      ...rows.map((row) => {
        const item = document.createElement("li");
        const when = document.createElement("p");
        when.className = "when";
        when.textContent = row.when;
        const then = document.createElement("p");
        then.className = "then";
        then.textContent = row.then;
        const play = document.createElement("button");
        play.type = "button";
        play.className = "ghost small";
        play.textContent = "Play";
        play.addEventListener("click", () => {
          page
            .querySelector<HTMLButtonElement>(
              `[data-create-stage] [data-trouble="${CSS.escape(row.trouble)}"]`,
            )
            ?.click();
        });
        const change = document.createElement("button");
        change.type = "button";
        change.className = "ghost small";
        change.textContent = "Change";
        change.addEventListener("click", () => {
          if (modeNow === "recorded") {
            line("note", RULE_CHANGE_RECORDED);
            return;
          }
          message.value = ruleChangeLine(row.when);
          message.focus();
        });
        item.append(when, play, change, then);
        return item;
      }),
    );
    rulesBox.hidden = rows.length === 0;
  };

  // Copy link: the drawing's own address, with the script after the #
  // (direction/30). The code that writes it loads only when it is pressed.
  const stageTools = document.querySelector<HTMLElement>("[data-stage-tools]");
  const copyButton = stageTools?.querySelector("[data-copy-drawing]");
  const copied = stageTools?.querySelector("[data-copied]");
  if (
    !(copyButton instanceof HTMLButtonElement) ||
    !(copied instanceof HTMLElement)
  ) {
    throw new Error("No copy link.");
  }
  const showCopy = (drawn: boolean) => {
    if (stageTools !== null) stageTools.hidden = !drawn;
    copied.textContent = "";
  };
  copyButton.addEventListener("click", () => {
    const drawn = script;
    if (drawn === null) return;
    void import("../lib/scene-link")
      .then(({ linkFor }) =>
        navigator.clipboard.writeText(linkFor(window.location.origin, drawn)),
      )
      .then(
        () => {
          copied.textContent = "Link copied.";
        },
        () => {
          copied.textContent = "The link could not be copied.";
        },
      );
  });
  void fetch(ENDPOINT, { headers: { accept: "application/json" } })
    .then(async (response) =>
      response.ok ? ((await response.json()) as unknown) : undefined,
    )
    .then((body) => {
      if (typeof body === "object" && body !== null && "mode" in body) {
        showMode(String(body.mode));
      }
    })
    .catch(() => undefined);

  /** A line in the talk, as text. The chat's latest words show by the box. */
  const line = (kind: "from-chat" | "from-visitor" | "note", text = "") => {
    const one = document.createElement("p");
    one.className = `msg ${kind}`;
    one.textContent = text;
    log.append(one);
    log.scrollTop = log.scrollHeight;
    if (kind !== "from-visitor") latest.textContent = text;
    return one;
  };

  // When the talk's room changes, its last line stays in view.
  new ResizeObserver(() => {
    log.scrollTop = log.scrollHeight;
  }).observe(log);

  // "More" opens the whole talk as a sheet. Close, or Escape, shuts it.
  const showTalk = (open: boolean) => {
    page.classList.toggle("talk-open", open);
    more.setAttribute("aria-expanded", String(open));
    closeTalk.hidden = !open;
    if (open) {
      log.scrollTop = log.scrollHeight;
      closeTalk.focus();
    } else {
      more.focus();
    }
  };
  more.addEventListener("click", () => {
    showTalk(true);
  });
  closeTalk.addEventListener("click", () => {
    showTalk(false);
  });
  page.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && page.classList.contains("talk-open")) {
      showTalk(false);
    }
  });

  // The calls to the server: always shown on a wide screen. On a phone
  // they wait behind their button.
  callsButton.addEventListener("click", () => {
    const open = !server.classList.contains("open");
    server.classList.toggle("open", open);
    callsButton.setAttribute("aria-expanded", String(open));
    callsButton.textContent = open
      ? "Hide calls to the server"
      : "Show calls to the server";
  });

  const setBusy = (now: boolean) => {
    busy = now;
    log.setAttribute("aria-busy", String(now));
    const off = now || shut;
    message.disabled = off;
    send.disabled = off;
    for (const chip of chips) chip.disabled = off;
    over.disabled = off;
    for (const chip of suggest.querySelectorAll("button")) chip.disabled = off;
    for (const tap of tapsBox.querySelectorAll("button")) tap.disabled = off;
    sheet.setBusy(off);
  };

  // Your failure plan: the plan line and Break it open it (direction/20, C).
  const sheet = planSheet(find("[data-plan-sheet]", HTMLDialogElement), {
    tap: (question, answer) => {
      const one = { question: question.id, choice: answer.id };
      void say(tapLine(question, one), one);
    },
    // A visitor who differs from a built-in answer says so in their own
    // words. Their message goes with that question's id.
    differ: (question) => {
      asked = question;
      message.focus();
    },
    play: (trouble) => {
      page
        .querySelector<HTMLButtonElement>(
          `[data-create-stage] [data-trouble="${CSS.escape(trouble)}"]`,
        )
        ?.click();
    },
  });
  planOpen.addEventListener("click", () => {
    sheet.open(planOpen);
  });
  door.addEventListener("click", () => {
    sheet.open(door);
  });
  skip.addEventListener("click", () => {
    skip.hidden = true;
    void import("./create-stage")
      .then((stage) => {
        stage.skipReel();
      })
      .catch(() => undefined);
  });
  // Break it on the stage opens the sheet, not the stage's own tray. Caught
  // on the way down, so the player never opens the tray.
  page.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const breakIt = target.closest<HTMLElement>(
        '[data-create-stage] [data-action="break"]',
      );
      if (breakIt === null) return;
      event.preventDefault();
      event.stopPropagation();
      sheet.open(breakIt);
    },
    { capture: true },
  );

  /** A button for the taps, with its words as text. */
  const tapButton = (className: string, label: string, act: () => void) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    const words = document.createElement("span");
    words.className = "tap-label";
    words.dataset.label = "";
    words.textContent = label;
    button.append(words);
    button.addEventListener("click", act);
    return button;
  };

  /**
   * A question's answers as taps: each answer, the recommended one marked
   * with its reason, then "Something else", then the rest. No question,
   * no taps.
   */
  const showTaps = (question: Question | undefined) => {
    asked = question;
    if (question === undefined) {
      tapsBox.replaceChildren();
      tapsBox.hidden = true;
      return;
    }
    const tap = (one: Tap) => () => {
      void say(tapLine(question, one), one);
    };
    const buttons = question.answers.map((one) => {
      const recommended = one.recommended === true;
      const button = tapButton(
        recommended ? "tap recommended" : "tap",
        one.label,
        tap({ question: question.id, choice: one.id }),
      );
      if (recommended) {
        const mark = document.createElement("span");
        mark.className = "tap-mark";
        mark.dataset.recommended = "";
        mark.textContent = "Recommended";
        button.append(" ", mark);
        if (one.reason !== undefined) {
          const reason = document.createElement("small");
          reason.className = "tap-reason";
          reason.dataset.reason = "";
          reason.textContent = one.reason;
          button.append(" ", reason);
        }
      }
      return button;
    });
    const other = tapButton("tap", "Something else", () => {
      message.focus();
    });
    const rest = tapButton(
      "tap-rest",
      "Use the recommended answer for the rest",
      tap({ rest: true }),
    );
    tapsBox.replaceChildren(...buttons, other, rest);
    tapsBox.hidden = false;
  };

  const offer = (replies: readonly string[]) => {
    suggest.replaceChildren(
      ...replies.map((reply) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = reply;
        chip.addEventListener("click", () => {
          void say(reply);
        });
        return chip;
      }),
    );
    suggest.hidden = replies.length === 0;
  };

  /** The day's money is spent: the box closes, politely, until tomorrow. */
  const closeForToday = () => {
    shut = true;
    send.hidden = true;
    closed.hidden = false;
    mine.open = true;
    offer([]);
    showTaps(undefined);
  };

  // The server's tape: a line for each tool call as it starts, and its
  // note once it ends.
  const calls = new Map<string, HTMLLIElement>();
  const toolLine = (event: Extract<ChatEvent, { type: "tool" }>) => {
    if (event.phase === "start") {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.className = "tool";
      name.textContent = event.tool;
      item.append(name);
      // The paper tape: the line just printed is lit.
      for (const old of tape.querySelectorAll("li.fresh")) {
        old.classList.remove("fresh");
      }
      item.className = "fresh";
      tape.append(item);
      roll.scrollTop = roll.scrollHeight;
      calls.set(event.call, item);
      return;
    }
    let item = calls.get(event.call);
    if (item === undefined) {
      toolLine({
        type: "tool",
        phase: "start",
        call: event.call,
        tool: event.tool,
      });
      item = calls.get(event.call);
    }
    const note = document.createElement("span");
    note.className = "note";
    note.textContent = event.note;
    item?.append(" ", note);
    item?.classList.toggle("failed", !event.ok);
    calls.delete(event.call);
  };

  /** Draws a script, with the chat's reply as it stands when it came. */
  /** Draws a script, with the change's caption if the chat sent one. An
   * answer just given names the trouble to play. */
  const draw = (
    next: Record<string, unknown>,
    said: string,
    told = "",
    answered?: string,
    watch?: DrawWatch,
  ) => {
    drew = true;
    drawing = drawing
      .then(() => import("./create-stage"))
      .then((stage) => stage.drawScript(next, said, told, answered, watch))
      .catch(() => {
        watch?.ended();
      });
  };

  async function say(text: string, tap?: Tap): Promise<void> {
    if (busy || shut) return;
    const ready = prepareSend(text, talk, script, answers, tap, asked?.id);
    if (!ready.send) {
      if (ready.say !== "") {
        message.value = "";
        line("note", ready.say);
      }
      return;
    }
    // The box gets focus back after the reply only if it had it.
    const typed = document.activeElement === message;
    message.value = "";
    offer([]);
    line("from-visitor", ready.talk.at(-1)?.text ?? "");
    talk = ready.talk;
    showStarted();
    setBusy(true);
    showWaiting(WAITING.sent);

    let reply = "";
    let bubble: HTMLElement | undefined;
    let ended: "done" | "stop" | "error" | undefined;
    // A question this turn asked, and whether it applied an answer. Set as
    // the lines come in, so kept in an object the checker does not narrow.
    const turn: {
      question?: Question;
      answered: boolean;
      folding?: Promise<void>;
      /** As part two opens, the built-in troubles to play in a reel. */
      reel?: { ids: string[]; total: number };
      /** Whether the plan this turn ends on has every call made. */
      complete?: boolean;
      /** The drawing checks this turn has made, for the waiting line. */
      checks: number;
    } = {
      answered: false,
      checks: 0,
    };
    const fail = (words: string) => {
      ended = "error";
      line("note", words);
    };
    const handle = (event: ChatEvent | undefined) => {
      if (event === undefined || ended !== undefined) return;
      const waiting = waitLine(event, turn.checks);
      if (waiting !== undefined) showWaiting(waiting);
      if (
        event.type === "tool" &&
        event.phase === "start" &&
        (event.tool === "check_scene" || event.tool === "change_scene")
      ) {
        turn.checks += 1;
      }
      switch (event.type) {
        case "start":
          showMode(event.mode);
          break;
        case "text":
          bubble ??= line("from-chat");
          // A text node: the words as they are, never markup.
          bubble.append(event.text);
          reply += event.text;
          latest.textContent = reply;
          log.scrollTop = log.scrollHeight;
          break;
        case "tool":
          toolLine(event);
          break;
        case "script":
          script = event.script;
          sheet.troubles(event.script);
          showRules(event.script);
          showCopy(true);
          {
            // A tapped answer's trouble is the server's fp- and the question.
            const answered =
              tap !== undefined && "question" in tap
                ? `fp-${tap.question}`
                : undefined;
            // On a phone the answers fold away while it plays, and the
            // bubble says its caption (direction/23, fix 1).
            let watch: DrawWatch | undefined;
            if (answered !== undefined && phone.matches) {
              turn.folding = new Promise<void>((resolve) => {
                watch = {
                  caption: (text) => {
                    latest.textContent = text;
                  },
                  ended: resolve,
                };
              });
            }
            // After the rest nothing plays. The caption says what was
            // planned for (direction/23, fix 4).
            const planned =
              tap !== undefined && "rest" in tap
                ? `${String(planTroubles(event.script))} troubles planned for.`
                : undefined;
            draw(
              event.script,
              reply,
              planned ?? event.caption,
              answered,
              watch,
            );
          }
          break;
        case "suggest":
          offer(offerable(event.replies, turn.question ?? asked));
          break;
        case "question":
          turn.question = event.question;
          break;
        case "plan":
          planOpen.textContent = planLine(event.answered, event.total);
          plan.hidden = false;
          turn.complete = event.complete;
          if (event.sheet !== undefined) {
            sheet.show(event.sheet);
            // Part two opens: a short reel of the built-in ones, one from
            // each place, three at most (direction/21).
            if (!reeled && event.answered === 0 && tap === undefined) {
              reeled = true;
              turn.reel = {
                ids: event.sheet.builtIn
                  .flatMap((group) => group.rows.slice(0, 1))
                  .slice(0, 3)
                  .map((row) => `fp-${row.id}`),
                total: event.builtIn ?? 0,
              };
            }
          }
          break;
        case "answers":
          answers = event.answers;
          turn.answered = true;
          break;
        case "done":
          ended = "done";
          break;
        case "stop":
          ended = "stop";
          line("note", event.text);
          if (event.reason === "day") closeForToday();
          break;
        case "error":
          fail(event.text);
          break;
      }
    };

    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: ready.body,
      });
      if (!response.ok || response.body === null) {
        fail(ERROR_TEXT);
      } else {
        await readLines(response.body, (one) => {
          handle(parseEvent(one));
        });
        if (ended === undefined) fail(ERROR_TEXT);
      }
    } catch {
      if (ended === undefined) fail(ERROR_TEXT);
    }
    talk = settleTalk(talk, reply, ended ?? "error");
    showStarted();
    if (ended !== "done") offer([]);
    // Old taps go once they are used or a new question comes. A new
    // question's taps show once its turn has ended well.
    const { question } = turn;
    const used = turn.answered || (tap !== undefined && ended === "done");
    if (question !== undefined || used) showTaps(undefined);
    if (question !== undefined && ended === "done") {
      showTaps(question);
      // On a phone the bubble shows the question and nothing else: the
      // count is in the line under it, and the talk keeps the whole reply.
      // A reply that doesn't end with the question, like a note that a
      // typed answer can't be read, stays as it is.
      if (reply.trimEnd().endsWith(question.text)) {
        latest.textContent = question.text;
      }
      // While an answer plays on a phone, its answers wait, the bubble says
      // what plays, and the stage is in view. Then the next question.
      const { folding } = turn;
      if (folding !== undefined) {
        tapsBox.hidden = true;
        latest.textContent =
          page.querySelector("[data-create-stage] [data-caption]")
            ?.textContent ?? latest.textContent;
        window.scrollTo({ top: 0 });
        void folding.then(() => {
          if (asked !== question) return;
          tapsBox.hidden = false;
          latest.textContent = question.text;
        });
      }
    }
    // At N of N the closing line gets its door to the plan.
    if (turn.complete !== undefined && ended === "done") {
      door.hidden = !turn.complete;
    }
    // However the turn ended, nobody is waiting now.
    showWaiting("");
    setBusy(false);
    // The reel plays once the script is drawn. On a wide screen it plays
    // while the first call is up. On a phone it plays first, with the
    // answers folded away and Skip, and then the first call comes up
    // (direction/24, fix 1).
    const { reel } = turn;
    if (reel !== undefined && ended === "done") {
      let back: () => void = () => undefined;
      if (phone.matches && question !== undefined) {
        tapsBox.hidden = true;
        skip.hidden = false;
        // The bubble says what was found, in one line, while the reel
        // shows it. The talk keeps the whole reply.
        const found = /^I found [^.]*\./.exec(reply)?.[0];
        if (found !== undefined) latest.textContent = found;
        window.scrollTo({ top: 0 });
        back = () => {
          skip.hidden = true;
          if (asked !== question) return;
          tapsBox.hidden = false;
          latest.textContent = question.text;
        };
      }
      drawing = drawing
        .then(() => import("./create-stage"))
        .then((stage) => {
          stage.playReel(reel.ids, reel.total, back);
        })
        .catch(() => {
          back();
        });
    }
    // The rest plays nothing. Its plan opens instead (direction/20, fix B).
    if (tap !== undefined && "rest" in tap && ended === "done") {
      sheet.open(planOpen);
      return;
    }
    if (typed && !message.disabled) message.focus();
  }

  // Start over: the talk, the stage, the tape, and the failure plan as the
  // page opened.
  over.addEventListener("click", () => {
    if (busy) return;
    talk = [];
    script = null;
    answers = null;
    showRules(null);
    showCopy(false);
    reeled = false;
    showTaps(undefined);
    skip.hidden = true;
    door.hidden = true;
    plan.hidden = true;
    planOpen.textContent = "";
    sheet.reset();
    log.replaceChildren(
      ...(opening === undefined ? [] : [opening.cloneNode(true)]),
    );
    latest.textContent = opening?.textContent ?? "";
    offer([]);
    tape.replaceChildren();
    calls.clear();
    if (drew) {
      drew = false;
      drawing = drawing
        .then(() => import("./create-stage"))
        .then((stage) => {
          stage.resetStage();
        })
        .catch(() => undefined);
    }
    showStarted();
    message.focus();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void say(message.value);
  });
  // Enter sends. Shift and Enter make a new line.
  message.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    form.requestSubmit();
  });
  for (const chip of chips) {
    chip.addEventListener("click", () => {
      const chosen = CHIPS.find((one) => one.id === chip.dataset.chip);
      if (chosen !== undefined) void say(chosen.text);
    });
  }

  // A link with a script in it, /create#scene=, opens that drawing. The
  // MCP server hands these out after each check. The reader loads only
  // then, and the stage draws only a script that passes the server's check.
  // The chat goes on from it: the next message carries the script.
  if (window.location.hash.startsWith("#scene=")) {
    void import("../lib/scene-link")
      .then(({ scriptFromHash }) => {
        const linked = scriptFromHash(window.location.hash);
        if (linked === null) {
          line("note", LINK_BAD);
          return;
        }
        script = linked;
        line("note", LINK_OPENED);
        draw(linked, LINK_OPENED);
        showRules(linked);
        showCopy(true);
      })
      .catch(() => {
        line("note", LINK_BAD);
      });
  }
}
