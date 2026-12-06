// The drawer's script. The folders are links, so the drawer works with no
// script. With one, the arrow keys move along the folders, a pick lifts
// the folder up toward the monitor for about a quarter of a second before
// its page opens, and on a phone the tab in the middle of each drawer's
// row is lifted. "Play the first one" on the title card lifts folder 01
// out onto the screen.

const reduce = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How long a picked folder flies before its page opens. */
const LIFT = 250;

/**
 * Lifts a copy of the folder up toward the monitor, over everything, and
 * leaves the folder's own place empty. A copy, because on a phone the
 * folder sits in a row that scrolls, and the row would clip it.
 */
function liftOut(folder: HTMLElement): Animation | undefined {
  if (reduce()) return undefined;
  const box = folder.getBoundingClientRect();
  const monitor = document
    .querySelector("[data-monitor]")
    ?.getBoundingClientRect();
  // Up until the folder's middle reaches the monitor's lower edge, or at
  // least a little way when the monitor is far above.
  const rise = Math.max(
    monitor === undefined ? 0 : box.top + box.height / 2 - monitor.bottom,
    120,
  );
  const flight = folder.cloneNode(true);
  if (!(flight instanceof HTMLElement)) return undefined;
  flight.classList.add("flight");
  flight.classList.remove("centred");
  flight.removeAttribute("href");
  flight.setAttribute("aria-hidden", "true");
  flight.dataset.flight = "";
  document.body.append(flight);
  const at = (y: number, scale: number) =>
    `translate(${String(box.left)}px, ${String(y)}px) scale(${String(scale)})`;
  const size = { width: `${String(box.width)}px` };
  folder.animate([{ opacity: 0 }, { opacity: 0 }], {
    duration: LIFT,
    fill: "forwards",
  });
  return flight.animate(
    [
      { ...size, transform: at(box.top, 1) },
      { ...size, transform: at(box.top - rise, 1.08), offset: 0.85 },
      { ...size, transform: at(box.top - rise - 8, 1.08), opacity: 0.9 },
    ],
    {
      duration: LIFT,
      easing: "cubic-bezier(0.3, 0, 0.2, 1)",
      fill: "forwards",
    },
  );
}

function start(drawer: HTMLElement): void {
  const rows = [...drawer.querySelectorAll<HTMLElement>("[data-row]")];
  const folders = [
    ...drawer.querySelectorAll<HTMLAnchorElement>("[data-folder]"),
  ];

  folders.forEach((folder, index) => {
    folder.addEventListener("keydown", (event) => {
      const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
      if (!Object.hasOwn(moves, event.key)) return;
      event.preventDefault();
      folders.at(Math.max(index + (moves[event.key] ?? 0), 0))?.focus();
    });
    // A job folder lifts out, then its page opens. The tenth folder is an
    // email, so it opens as it is.
    if (folder.dataset.state === "yours") return;
    folder.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      const lift = liftOut(folder);
      const go = () => {
        window.location.assign(folder.href);
      };
      if (lift === undefined) go();
      else lift.finished.then(go, go);
    });
  });

  // On a phone, the tab nearest the middle of each row is lifted.
  const centre = (row: HTMLElement) => {
    const middle = row.getBoundingClientRect().left + row.clientWidth / 2;
    const mine = [...row.querySelectorAll<HTMLElement>("[data-folder]")];
    let nearest: HTMLElement | undefined;
    let best = Infinity;
    for (const folder of mine) {
      const box = folder.getBoundingClientRect();
      const away = Math.abs(box.left + box.width / 2 - middle);
      if (away < best) {
        best = away;
        nearest = folder;
      }
    }
    const narrow = window.matchMedia("(max-width: 860px)").matches;
    for (const folder of mine) {
      folder.classList.toggle("centred", narrow && folder === nearest);
    }
  };
  for (const row of rows) {
    row.addEventListener(
      "scroll",
      () => {
        centre(row);
      },
      { passive: true },
    );
    // The picked folder starts in the middle of its row.
    const picked = [...row.querySelectorAll<HTMLElement>("[data-folder]")].find(
      (one) => one.dataset.state === "on-screen",
    );
    if (picked !== undefined) {
      row.scrollLeft +=
        picked.getBoundingClientRect().left -
        row.getBoundingClientRect().left -
        (row.clientWidth - picked.offsetWidth) / 2;
    }
    centre(row);
  }
  window.addEventListener("resize", () => {
    for (const row of rows) centre(row);
  });

  // Back to this page from the job's own page: the folder is in its place
  // again, and its flying copy is gone.
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    for (const flight of document.querySelectorAll("[data-flight]")) {
      flight.remove();
    }
    for (const folder of folders) {
      for (const one of folder.getAnimations()) one.cancel();
    }
  });

  // "Play the first one" lifts folder 01 out onto the screen.
  for (const opener of document.querySelectorAll('[data-action="start"]')) {
    opener.addEventListener("click", () => {
      const first = folders.at(0);
      if (first === undefined || first.dataset.state === "on-screen") return;
      first.dataset.state = "on-screen";
      first.setAttribute("aria-current", "page");
      document.querySelector("[data-stage]")?.classList.add("picked");
    });
  }
}

for (const drawer of document.querySelectorAll<HTMLElement>("[data-jobs]")) {
  start(drawer);
}
