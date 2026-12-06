// The sheet "Your failure plan" on /create (direction/20, fix C, and
// direction/21). One list for the plan and for Break it, in two parts, as
// the server sends it with the plan line.
//
// "Your calls": each row has the trouble, the answer chosen, Play, and
// Change. A call with no answer yet says "Not planned yet" and shows its
// answers to tap, so the visitor can plan in any order.
//
// "Built in": the troubles with one safe answer, grouped by where they
// happen. Each row has the trouble, what happens, and Play. Change opens it
// to "Something else", for a visitor who wants to differ in their own words.
//
// The plan line over the box opens it, and so does Break it on the stage.
// It opens at the top, with its heading in view. On a phone it is a full
// sheet. A tap sends that question's answer, the same way the taps under
// the reply do, and shuts the sheet so the stage can be seen.

import type { Answer, PlanRow, PlanSheet, Question } from "../lib/create-chat";

export interface PlanSheetDeps {
  /** Sends a tapped answer, as the taps under the reply do. */
  tap: (question: Question, answer: Answer) => void;
  /** Plays a trouble on the stage, by its id in the script. */
  play: (trouble: string) => void;
  /** Puts the visitor in the box, to answer this question in their own words. */
  differ: (question: Question) => void;
}

/** The trouble a plan's answer adds to the script, by the server's id. */
export const troubleId = (row: PlanRow) => `fp-${row.id}`;

export function planSheet(dialog: HTMLDialogElement, deps: PlanSheetDeps) {
  const list = dialog.querySelector<HTMLElement>("[data-plan-groups]");
  const closer = dialog.querySelector<HTMLButtonElement>("[data-close-plan]");
  let sheet: PlanSheet = { calls: [], builtIn: [] };
  // Troubles the script holds outside the plan: ones the visitor told the
  // chat about. They have no answer to change, so they only play.
  let own: { id: string; label: string }[] = [];
  let opener: HTMLElement | null = null;
  let off = false;

  const element = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text = "",
  ) => {
    const one = document.createElement(tag);
    one.className = className;
    one.textContent = text;
    return one;
  };

  /** A row's answers as taps: the chosen one pressed, the recommended marked. */
  const tapsFor = (row: PlanRow) => {
    const box = element("div", "row-taps");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", `Answers for ${row.trouble}`);
    box.id = `plan-row-${row.id}`;
    for (const answer of row.question.answers) {
      const button = element(
        "button",
        answer.recommended === true ? "tap recommended" : "tap",
      );
      button.type = "button";
      button.disabled = off;
      button.append(element("span", "tap-label", answer.label));
      if (answer.recommended === true) {
        button.append(" ", element("span", "tap-mark", "Recommended"));
      }
      button.setAttribute(
        "aria-pressed",
        String(row.chosen?.choice === answer.id),
      );
      button.addEventListener("click", () => {
        dialog.close();
        deps.tap(row.question, answer);
      });
      box.append(button);
    }
    return box;
  };

  /** Play: shuts the sheet, so the stage can be seen, and plays the trouble. */
  const playButton = (trouble: string) => {
    const play = element("button", "row-button", "Play");
    play.type = "button";
    play.addEventListener("click", () => {
      dialog.close();
      deps.play(trouble);
    });
    return play;
  };

  const rowOf = (row: PlanRow) => {
    const item = element("li", "plan-row");
    item.dataset.row = row.id;
    const trouble = element("p", "row-trouble", row.trouble);
    trouble.dataset.rowTrouble = "";
    item.append(trouble);
    const taps = tapsFor(row);
    if (row.chosen === undefined) {
      item.append(element("p", "row-answer not-yet", "Not planned yet"), taps);
      return item;
    }
    item.append(element("p", "row-answer", row.chosen.label));
    const actions = element("div", "row-actions");
    const play = playButton(troubleId(row));
    const change = element("button", "row-button", "Change");
    change.type = "button";
    change.setAttribute("aria-expanded", "false");
    change.setAttribute("aria-controls", taps.id);
    taps.hidden = true;
    change.addEventListener("click", () => {
      taps.hidden = !taps.hidden;
      change.setAttribute("aria-expanded", String(!taps.hidden));
    });
    actions.append(play, change);
    item.append(actions, taps);
    return item;
  };

  /** A built-in row: the trouble, what happens, Play, and a way to differ. */
  const builtInRow = (row: PlanRow) => {
    const item = element("li", "plan-row");
    item.dataset.row = row.id;
    const trouble = element("p", "row-trouble", row.trouble);
    trouble.dataset.rowTrouble = "";
    item.append(trouble, element("p", "row-answer", row.chosen?.label ?? ""));
    const actions = element("div", "row-actions");
    const change = element("button", "row-button", "Change");
    change.type = "button";
    const other = element("div", "row-taps");
    other.id = `plan-row-${row.id}`;
    other.hidden = true;
    const differ = element("button", "tap", "Something else");
    differ.type = "button";
    differ.addEventListener("click", () => {
      // The focus goes to the box, not back to what opened the sheet.
      opener = null;
      dialog.close();
      deps.differ(row.question);
    });
    other.append(differ);
    change.setAttribute("aria-expanded", "false");
    change.setAttribute("aria-controls", other.id);
    change.addEventListener("click", () => {
      other.hidden = !other.hidden;
      change.setAttribute("aria-expanded", String(!other.hidden));
    });
    actions.append(playButton(troubleId(row)), change);
    item.append(actions, other);
    return item;
  };

  /** A list of rows under a heading, at a level. */
  const listed = (
    tag: "h3" | "h4",
    heading: string,
    rows: HTMLElement[],
    kind: "section" | "div" = "div",
  ) => {
    const one = element(kind, "plan-group");
    const list = element("ul", "plan-rows");
    list.append(...rows);
    const title = element(tag, "plan-heading", heading);
    one.append(title, list);
    return { one, title };
  };

  /** A part of the sheet: a region, named by its heading. */
  const part = (id: string, heading: string, inside: HTMLElement[]) => {
    const one = element("section", "plan-part");
    const title = element("h3", "plan-heading", heading);
    title.id = id;
    one.setAttribute("aria-labelledby", id);
    one.append(title, ...inside);
    return one;
  };

  const ownRow = (trouble: { id: string; label: string }) => {
    const item = element("li", "plan-row");
    const name = element("p", "row-trouble", trouble.label);
    name.dataset.rowTrouble = "";
    const actions = element("div", "row-actions");
    actions.append(playButton(trouble.id));
    item.append(name, actions);
    return item;
  };

  const render = () => {
    const parts: HTMLElement[] = [];
    if (sheet.calls.length > 0) {
      const rows = element("ul", "plan-rows");
      rows.append(...sheet.calls.map(rowOf));
      parts.push(part("plan-part-calls", "Your calls", [rows]));
    }
    if (sheet.builtIn.length > 0) {
      parts.push(
        part(
          "plan-part-built",
          "Built in",
          sheet.builtIn.map(
            (group) =>
              listed("h4", group.heading, group.rows.map(builtInRow)).one,
          ),
        ),
      );
    }
    if (own.length > 0) {
      parts.push(listed("h3", "From the talk", own.map(ownRow), "section").one);
    }
    list?.replaceChildren(...parts);
  };

  closer?.addEventListener("click", () => {
    dialog.close();
  });
  dialog.addEventListener("close", () => {
    opener?.focus();
    opener = null;
  });

  return {
    /** The plan's sheet, from the latest plan line that holds it. */
    show(next: PlanSheet) {
      sheet = next;
      render();
    },
    /** The script's own troubles, outside the plan, from each script drawn. */
    troubles(script: Record<string, unknown>) {
      const all: unknown = script.troubles;
      own = (Array.isArray(all) ? all : []).flatMap((one: unknown) => {
        if (typeof one !== "object" || one === null) return [];
        const { id, label } = one as Record<string, unknown>;
        return typeof id === "string" &&
          typeof label === "string" &&
          !id.startsWith("fp-")
          ? [{ id, label }]
          : [];
      });
      render();
    },
    /** Opens the sheet at the top, from the button that opened it. */
    open(from: HTMLElement) {
      opener = from;
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      closer?.focus();
    },
    /** Taps wait while a turn streams. */
    setBusy(now: boolean) {
      off = now;
      for (const tap of dialog.querySelectorAll<HTMLButtonElement>(".tap")) {
        tap.disabled = now;
      }
    },
    /** Start over: no plan, and the sheet shut. */
    reset() {
      sheet = { calls: [], builtIn: [] };
      own = [];
      render();
      if (dialog.open) dialog.close();
    },
  };
}
