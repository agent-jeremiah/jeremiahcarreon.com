// The sheet "Your failure plan" on /create (direction/20, fix C). One list
// for the plan and for Break it. It is grouped by where each trouble
// happens, as the server sends it with the plan line. Each row has the
// trouble, the answer chosen, Play, and Change. A row with no answer yet
// says "Not planned yet" and shows its answers to tap, so the visitor can
// plan in any order.
//
// The plan line over the box opens it, and so does Break it on the stage.
// It opens at the top, with its heading in view. On a phone it is a full
// sheet. A tap sends that question's answer, the same way the taps under
// the reply do, and shuts the sheet so the stage can be seen.

import type { Answer, PlanGroup, PlanRow, Question } from "../lib/create-chat";

export interface PlanSheetDeps {
  /** Sends a tapped answer, as the taps under the reply do. */
  tap: (question: Question, answer: Answer) => void;
  /** Plays a trouble on the stage, by its id in the script. */
  play: (trouble: string) => void;
}

/** The trouble a plan's answer adds to the script, by the server's id. */
export const troubleId = (row: PlanRow) => `fp-${row.id}`;

export function planSheet(dialog: HTMLDialogElement, deps: PlanSheetDeps) {
  const list = dialog.querySelector<HTMLElement>("[data-plan-groups]");
  const closer = dialog.querySelector<HTMLButtonElement>("[data-close-plan]");
  let groups: PlanGroup[] = [];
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
    item.append(
      element("p", "row-answer", row.chosen.note ?? row.chosen.label),
    );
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

  const section = (heading: string, rows: HTMLElement[]) => {
    const one = element("section", "plan-group");
    const list = element("ul", "plan-rows");
    list.append(...rows);
    one.append(element("h3", "plan-heading", heading), list);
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
    list?.replaceChildren(
      ...groups.map((group) => section(group.heading, group.rows.map(rowOf))),
      ...(own.length === 0 ? [] : [section("From the talk", own.map(ownRow))]),
    );
  };

  closer?.addEventListener("click", () => {
    dialog.close();
  });
  dialog.addEventListener("close", () => {
    opener?.focus();
    opener = null;
  });

  return {
    /** The plan's rows, from the latest plan line that holds them. */
    show(next: PlanGroup[]) {
      groups = next;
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
      groups = [];
      own = [];
      render();
      if (dialog.open) dialog.close();
    },
  };
}
