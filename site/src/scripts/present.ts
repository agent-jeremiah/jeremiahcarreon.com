// Present mode, from direction/06, extra 2: he can run the site live on a
// call. "Present" fills the screen with the monitor and hides the rest of
// the page. While it is on, the page's keys drive the stage: space plays
// and pauses, the arrows step, B opens "Break it", C switches between
// Watch and Code, and Escape leaves. The "?" lists the keys.
//
// The keys work by pressing the stage's own buttons, so present mode adds
// no second way to play. It catches its keys before anything else on the
// page, so a key never also presses the button that has focus.

export {};

const KEYS = new Set([" ", "ArrowLeft", "ArrowRight", "b", "B", "c", "C", "?"]);

function presentOn(root: HTMLElement): void {
  const tools = root.querySelector<HTMLElement>("[data-present-tools]");
  const present = root.querySelector<HTMLButtonElement>(
    '[data-action="present"]',
  );
  const keysButton = root.querySelector<HTMLButtonElement>(
    '[data-action="keys"]',
  );
  const keys = root.querySelector<HTMLElement>("[data-keys]");
  if (tools === null || present === null) return;
  tools.hidden = false;

  const press = (selector: string) => {
    root.querySelector<HTMLElement>(selector)?.click();
  };
  const presenting = () => root.classList.contains("presenting");

  const showKeys = (show: boolean) => {
    if (keys === null || keysButton === null) return;
    keys.hidden = !show;
    keysButton.setAttribute("aria-expanded", String(show));
  };
  keysButton?.addEventListener("click", () => {
    showKeys(keys !== null && keys.hidden === true);
  });

  const enter = () => {
    root.classList.add("presenting");
    document.documentElement.classList.add("presenting-page");
    present.setAttribute("aria-pressed", "true");
    // Full screen where the browser allows it. Where it does not, the
    // monitor still fills the window.
    document.documentElement.requestFullscreen().catch(() => undefined);
  };
  const leave = () => {
    root.classList.remove("presenting");
    document.documentElement.classList.remove("presenting-page");
    present.setAttribute("aria-pressed", "false");
    showKeys(false);
    if (document.fullscreenElement !== null) {
      document.exitFullscreen().catch(() => undefined);
    }
  };
  present.addEventListener("click", () => {
    if (presenting()) leave();
    else enter();
  });
  // Leaving full screen the browser's own way leaves present mode too.
  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement === null && presenting()) leave();
  });

  const openSheet = () =>
    [...root.querySelectorAll<HTMLElement>(".sheet")].find(
      (one) => !one.hidden,
    );

  window.addEventListener(
    "keydown",
    (event) => {
      if (!presenting()) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        const sheet = openSheet();
        if (sheet !== undefined) {
          sheet
            .querySelector<HTMLElement>('[data-action="close-sheet"]')
            ?.click();
        } else if (keys !== null && !keys.hidden) {
          showKeys(false);
        } else {
          leave();
        }
        return;
      }
      if (!KEYS.has(event.key) || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      event.stopPropagation();
      switch (event.key) {
        case " ":
          if (root.classList.contains("started")) {
            press('[data-player-bar] [data-action="play"]');
          } else {
            press('[data-action="start"]');
          }
          break;
        case "ArrowRight":
          press('[data-player-bar] [data-action="next"]');
          break;
        case "ArrowLeft":
          press('[data-player-bar] [data-action="back"]');
          break;
        case "b":
        case "B":
          press('[data-player-bar] [data-action="break"]');
          break;
        case "c":
        case "C": {
          const code = root.querySelector<HTMLElement>('[data-view="code"]');
          if (code === null) break;
          if (code.getAttribute("aria-selected") === "true") {
            press('[data-view="watch"]');
          } else {
            code.click();
          }
          break;
        }
        default:
          showKeys(keys !== null && keys.hidden === true);
      }
    },
    { capture: true },
  );
}

for (const root of document.querySelectorAll<HTMLElement>(
  "[data-stage][data-stage-job]",
)) {
  presentOn(root);
}
