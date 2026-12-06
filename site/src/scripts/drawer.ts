// The drawer's script. The folders are links, so the drawer works with no
// script. With one, the arrow keys move along the row, a pick lifts the
// folder toward the monitor before its page opens, and on a phone the tab
// in the middle of the row is lifted. "Play the first one" on the title
// card lifts folder 01 out onto the screen.

const reduce = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function start(drawer: HTMLElement): void {
  const row = drawer.querySelector<HTMLElement>("[data-row]");
  const folders = [
    ...drawer.querySelectorAll<HTMLAnchorElement>("[data-folder]"),
  ];

  /** Lifts a folder up and out, toward the monitor. */
  const liftOut = (folder: HTMLElement): Animation | undefined => {
    if (reduce()) return undefined;
    return folder.animate(
      [
        { transform: "translateY(-12px)", opacity: 1 },
        { transform: "translateY(-160px) scale(0.9)", opacity: 0 },
      ],
      { duration: 350, easing: "cubic-bezier(0.5, 0, 0.75, 0)" },
    );
  };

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

  // On a phone, the tab nearest the middle of the row is lifted.
  const centre = () => {
    if (row === null) return;
    const middle = row.getBoundingClientRect().left + row.clientWidth / 2;
    let nearest: HTMLElement | undefined;
    let best = Infinity;
    for (const folder of folders) {
      const box = folder.getBoundingClientRect();
      const away = Math.abs(box.left + box.width / 2 - middle);
      if (away < best) {
        best = away;
        nearest = folder;
      }
    }
    const narrow = window.matchMedia("(max-width: 860px)").matches;
    for (const folder of folders) {
      folder.classList.toggle("centred", narrow && folder === nearest);
    }
  };
  row?.addEventListener("scroll", centre, { passive: true });
  window.addEventListener("resize", centre);
  // The picked folder starts in the middle of the row.
  const picked = folders.find((one) => one.dataset.state === "on-screen");
  if (picked !== undefined && row !== null) {
    row.scrollLeft +=
      picked.getBoundingClientRect().left -
      row.getBoundingClientRect().left -
      (row.clientWidth - picked.offsetWidth) / 2;
  }
  centre();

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
